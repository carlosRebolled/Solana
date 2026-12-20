// Reglas del catálogo: cursos, clases, escuelas y rutas.
import { badRequest, conflict, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { School } from '../models/School.js';
import { LearningPath } from '../models/LearningPath.js';
import { Setting } from '../models/Setting.js';
import { deleteObjects } from './MediaService.js';
import { LessonFile } from '../models/LessonFile.js';
import { schoolToday } from '../lib/courseSale.js';

// Campos que cambiaron, para el registro de cambios.
const changes = (before, after) => Object.fromEntries(Object.entries(after).filter(([key, value]) => before[key] !== value));

// ---------- Cursos ----------

// Early Bird (preventa): precio regular, precio anticipado menor, fecha de lanzamiento que no haya
// pasado y al menos una clase, porque el curso se abre solo ese día. `lessons`: clases que ya tiene.
function checkPresale(data, before, lessons) {
    const { presale } = data;
    delete data.presale;
    if (!presale) return;
    if (data.price_cents === null) throw badRequest('Pon el precio regular: es el que tendrá el curso después del lanzamiento.', { field: 'price' });
    if (data.early_price_cents === null) throw badRequest('Falta el precio Early Bird. Solo el administrador puede ponerlo.', { field: 'early_price' });
    if (data.early_price_cents >= data.price_cents) throw badRequest('El precio Early Bird debe ser menor que el precio regular.', { field: 'early_price' });
    if (!data.launch_date) throw badRequest('Elige la fecha de lanzamiento: hasta ese día vale el precio Early Bird.', { field: 'launch_date' });
    if (data.launch_date !== before?.launch_date && data.launch_date < schoolToday()) throw badRequest('La fecha de lanzamiento ya pasó. Si el curso ya está listo, ponlo como Disponible.', { field: 'launch_date' });
    if (!lessons) throw badRequest('Agrega al menos una clase antes de abrir la preventa: el curso se abre solo el día del lanzamiento.', { field: 'status' });
}

export async function createCourse(env, id, data) {
    if (await Course.exists(env.DB, id)) throw conflict('Ya existe un curso con ese identificador.');
    checkPresale(data, null, 0);
    await Course.create(env.DB, id, data);
}

// Un curso solo se publica (o se pone en preventa) si tiene al menos una clase.
export async function updateCourse(env, id, data) {
    const before = await Course.find(env.DB, id);
    if (!before) throw notFound('Curso no encontrado.');
    const lessons = await Lesson.countForCourse(env.DB, id);
    checkPresale(data, before, lessons);
    if (data.status === 'published' && !lessons) throw badRequest('Agrega al menos una clase antes de publicar el curso.', { field: 'status' });
    await Course.update(env.DB, id, data);
    return changes(before, data);
}

// Los cursos con ventas o estudiantes no se borran: se archivan.
export async function deleteCourse(env, id) {
    if (await Course.salesCount(env.DB, id)) throw conflict('Este curso tiene ventas o estudiantes. Archívalo en lugar de borrarlo.');
    const videos = await Lesson.videoKeysForCourse(env.DB, id);
    const files = await LessonFile.keysForCourse(env.DB, id);
    if (!(await Course.delete(env.DB, id))) throw notFound('Curso no encontrado.');
    await deleteObjects(env, videos);
    if (files.length) await env.FILES.delete(files);
}

// ---------- Clases ----------

export async function createLesson(env, courseId, data) {
    if (!(await Course.exists(env.DB, courseId))) throw notFound('Curso no encontrado.');
    const id = newId();
    const position = (await Lesson.lastPosition(env.DB, courseId)) + 1;
    await Lesson.create(env.DB, id, courseId, position, data);
    return { id, position };
}

export async function updateLesson(env, id, data) {
    if (!(await Lesson.update(env.DB, id, data))) throw notFound('Clase no encontrada.');
}

// Al borrar una clase, las demás se renumeran sin huecos. Un curso publicado no puede quedar vacío.
export async function deleteLesson(env, id) {
    const lesson = await Lesson.find(env.DB, id);
    if (!lesson) throw notFound('Clase no encontrada.');
    const course = await Course.find(env.DB, lesson.course_id);
    const rest = await Lesson.idsForCourse(env.DB, lesson.course_id, { except: id });
    if (course.status === 'published' && !rest.length) throw conflict('Un curso publicado necesita al menos una clase.');
    const files = await LessonFile.keysForLesson(env.DB, id);
    await Lesson.delete(env.DB, id);
    await Lesson.renumber(env.DB, lesson.course_id, rest);
    await deleteObjects(env, [lesson.video_key]);
    if (files.length) await env.FILES.delete(files);
    return lesson;
}

export const reorderLessons = (env, courseId, orderedIds) => Lesson.renumber(env.DB, courseId, orderedIds);

// ---------- Escuelas ----------

export async function createSchool(env, id, data) {
    if (await School.exists(env.DB, id) || await School.topicTaken(env.DB, data.topic)) throw conflict('Ya existe una escuela con ese identificador o tema.');
    await School.create(env.DB, id, data);
}

// Si cambia el tema, los cursos de la escuela se mueven con ella (en el mismo lote).
export async function updateSchool(env, id, data) {
    const before = await School.find(env.DB, id);
    if (!before) throw notFound('Escuela no encontrada.');
    if (await School.topicTaken(env.DB, data.topic, { except: id })) throw conflict('Otra escuela ya usa ese tema.');
    await env.DB.batch([School.updateStatement(env.DB, id, data), Course.moveTopicStatement(env.DB, before.topic, data.topic)]);
}

export async function deleteSchool(env, id) {
    const school = await School.find(env.DB, id);
    if (!school) throw notFound('Escuela no encontrada.');
    if (await Course.countByTopic(env.DB, school.topic)) throw conflict('La escuela tiene cursos. Muévelos a otra escuela antes de borrarla.');
    await env.DB.batch([School.deleteStatement(env.DB, id), LearningPath.detachSchoolStatement(env.DB, id)]);
}

// ---------- Rutas ----------

export async function createPath(env, id, data) {
    if (await LearningPath.exists(env.DB, id)) throw conflict('Ya existe una ruta con ese identificador.');
    await LearningPath.create(env.DB, id, data);
}

export async function updatePath(env, id, data) {
    if (!(await LearningPath.update(env.DB, id, data))) throw notFound('Ruta no encontrada.');
}

// La ruta de la portada no se borra. Las demás rutas dejan de requerirla (en el mismo lote).
export async function deletePath(env, id) {
    const settings = await Setting.all(env.DB);
    if (settings.salesPage?.path === id) throw conflict('Esta ruta se muestra en la portada. Elige otra en Ajustes antes de borrarla.');
    const statements = [LearningPath.deleteStatement(env.DB, id)];
    for (const path of await LearningPath.all(env.DB)) {
        if (path.id !== id && path.requires.includes(id)) statements.push(LearningPath.setRequiresStatement(env.DB, path.id, path.requires.filter((entry) => entry !== id)));
    }
    const [result] = await env.DB.batch(statements);
    if (!result.meta.changes) throw notFound('Ruta no encontrada.');
}
