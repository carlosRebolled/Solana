// Reglas del catálogo: cursos, clases, escuelas y rutas.
import { badRequest, conflict, forbidden, needsConfirmation, notFound, stale } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { alreadySaved, ensureUnchanged } from '../lib/validate.js';
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { School } from '../models/School.js';
import { LearningPath } from '../models/LearningPath.js';
import { Setting } from '../models/Setting.js';
import { deleteObjects } from './MediaService.js';
import { LessonQuestion } from '../models/LessonQuestion.js';
import { Assignment } from '../models/Assignment.js';
import { copyId, copyTitles } from '../../../site/js/copy-rules.js';
import { LessonFile } from '../models/LessonFile.js';
import { CourseLead } from '../models/CourseLead.js';
import { Enrollment } from '../models/Enrollment.js';
import { LessonProgress } from '../models/Account.js';
import { Submission } from '../models/Submission.js';
import { ScheduledNotice } from '../models/ScheduledNotice.js';
import { abilities } from '../policies/StaffPolicy.js';
import { lessonsOpen, saleOf, schoolToday } from '../lib/courseSale.js';
import { courseChanged } from './NotificationService.js';
import { sweepFiles } from './CourseWorkService.js';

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

// Un curso solo se publica (o se pone en preventa) si tiene al menos una clase.
function checkLessons(data, lessons) {
    if (data.status === 'published' && !lessons) throw badRequest('Agrega al menos una clase antes de publicar el curso.', { field: 'status' });
}

// Quedar «Disponible» sin precio se puede, pero nadie lo podría comprar: se avisa la primera vez, no en cada cambio.
// Quien no puede poner precios no puede publicar sin uno.
export function ensurePriced(data, before = null) {
    if (data.status === 'published' && (data.price_cents ?? null) === null && before?.status !== 'published') throw forbidden('Este curso todavía no tiene precio. La administración tiene que ponerlo antes de publicarlo.');
}
function checkPrice(data, before) {
    const unpriced = (course) => course.status === 'published' && (course.price_cents ?? null) === null;
    if (unpriced(data) && !unpriced(before)) throw needsConfirmation('Este curso no tiene precio. En el sitio saldrá «Por confirmar» y nadie podrá comprarlo hasta que la administración lo ponga. ¿Publicarlo de todas formas?');
}

const people = (total) => (total === 1 ? '1 persona' : `${total} personas`);

// Qué ve en su campus quien ya tiene el curso: 2 = sus clases, 1 = que abre pronto (Early Bird), 0 = nada.
const accessLevel = (course) => (lessonsOpen(course) ? 2 : Number(saleOf(course).state === 'presale'));

// Un curso nuevo todavía no tiene clases.
export async function createCourse(env, id, data) {
    if (await Course.exists(env.DB, id)) throw conflict('Ya existe un curso con ese identificador.', { field: 'id' });
    checkPresale(data, null, 0);
    checkLessons(data, 0);
    await Course.create(env.DB, id, data);
}

// Copia de un curso, siempre en borrador, todo o nada: sus textos, su portada, sus clases con guía y preguntas de práctica, y sus
// tareas en borrador. Nunca pasan los videos, los subtítulos, los archivos, los estudiantes, las ventas ni las notas del equipo.
// `pricing`: quien copia puede poner precios; si no, la copia queda sin precio y sin clases gratis.
export async function duplicateCourse(env, id, { user, pricing }) {
    const course = await Course.find(env.DB, id);
    if (!course) throw notFound('Curso no encontrado.');
    let turn = 1;
    while (await Course.exists(env.DB, copyId(id, turn))) turn += 1;
    const copy = copyId(id, turn);
    const titles = copyTitles(course);
    const lessons = (await Lesson.idsForCourse(env.DB, id)).map((lesson) => [lesson, newId()]);
    await env.DB.batch([
        Course.createStatement(env.DB, copy, { ...course, ...titles, status: 'draft', price_cents: pricing ? course.price_cents : null, early_price_cents: null, launch_date: null }),
        ...lessons.flatMap(([from, to], index) => [Lesson.copyStatement(env.DB, to, { from, courseId: copy, position: index + 1, preview: pricing }), LessonQuestion.copyStatement(env.DB, from, to)]),
        Assignment.copyCourseStatement(env.DB, id, copy, lessons, user.id, new Date().toISOString())
    ]);
    return { id: copy, title: titles.title_es };
}

// `version`: el updated_at que tenía el formulario. `confirmed`: ya se avisó a cuántas personas afecta y si queda sin precio.
export async function updateCourse(env, id, data, { version = null, confirmed = false } = {}) {
    const before = await Course.find(env.DB, id);
    if (!before) throw notFound('Curso no encontrado.');
    const lessons = await Lesson.countForCourse(env.DB, id);
    checkPresale(data, before, lessons);
    checkLessons(data, lessons);
    if (!confirmed) checkPrice(data, before);
    const students = !confirmed && accessLevel(data) < accessLevel(before) ? await Enrollment.countForCourse(env.DB, id) : 0;
    if (students) throw needsConfirmation(`${people(students)} ${students === 1 ? 'tiene' : 'tienen'} este curso y no ${students === 1 ? 'podría' : 'podrían'} ver sus clases hasta que vuelva a abrir. Si solo quieres dejar de venderlo, archívalo. ¿Cambiarlo de todas formas?`, { students });
    const updated_at = await Course.update(env.DB, id, data, version);
    if (!updated_at && !alreadySaved(before, data)) throw stale();
    if (updated_at) await courseChanged(env, id, before, data, updated_at);
    return { changed: changes(before, data), updated_at: updated_at ?? before.updated_at };
}

// Los cursos con ventas o estudiantes no se borran: se archivan. Tampoco los que tienen tareas entregadas, aunque a esas personas
// ya se les haya quitado el acceso: igual que una tarea con entregas. Si hay personas esperando su aviso, solo los borra la
// administración (es quien ve esos datos) y después de confirmarlo.
export async function deleteCourse(env, id, { user = null, confirmed = false } = {}) {
    if (await Course.salesCount(env.DB, id)) throw conflict('Este curso tiene ventas o estudiantes. Archívalo en lugar de borrarlo.');
    if (await Submission.deliveredInCourse(env.DB, id)) throw conflict('Este curso tiene tareas entregadas. Archívalo en lugar de borrarlo.');
    // Con el curso se irían también los avisos que todavía no salen, incluso uno para todos los estudiantes que solo enlaza a él.
    const notices = await ScheduledNotice.waitingForCourse(env.DB, id);
    if (notices) throw conflict(notices === 1 ? 'Este curso tiene 1 aviso programado. Cancélalo en Notificaciones antes de borrarlo.' : `Este curso tiene ${notices} avisos programados. Cancélalos en Notificaciones antes de borrarlo.`);
    const leads = await CourseLead.countForCourse(env.DB, id);
    const waiting = `${people(leads)} ${leads === 1 ? 'espera' : 'esperan'} el aviso de este curso`;
    if (leads && !abilities.leads(user)) throw forbidden(`${waiting}. Solo la administración puede borrarlo; tú puedes archivarlo.`);
    if (leads && !confirmed) throw needsConfirmation(`${waiting}. Si lo borras, también se borran sus datos de contacto y no se pueden recuperar. ¿Borrarlo de todas formas?`, { leads });
    const videos = await Lesson.videoKeysForCourse(env.DB, id);
    const files = await LessonFile.keysForCourse(env.DB, id);
    if (!(await Course.delete(env.DB, id))) throw notFound('Curso no encontrado.');
    await deleteObjects(env, videos);
    if (files.length) await env.FILES.delete(files);
    await sweepFiles(env); // los de sus tareas
}

// ---------- Clases ----------

// Los borradores van al final: si el curso tiene alguno, se vuelve a numerar (el avance sigue a su clase). Devuelve el número de `id`.
async function settleDrafts(env, courseId, id) {
    const lessons = await Lesson.forCourse(env.DB, courseId);
    const first = lessons.findIndex((lesson) => lesson.status === 'draft');
    const mixed = first >= 0 && lessons.slice(first).some((lesson) => lesson.status !== 'draft');
    if (mixed) await Lesson.arrange(env.DB, courseId, lessons.map((lesson) => lesson.id), { mayBeEmpty: true });
    return mixed ? (await Lesson.find(env.DB, id)).position : lessons.find((lesson) => lesson.id === id).position;
}

export async function createLesson(env, courseId, data) {
    if (!(await Course.exists(env.DB, courseId))) throw notFound('Curso no encontrado.');
    const id = newId();
    await Lesson.create(env.DB, id, courseId, data);
    return { id, position: await settleDrafts(env, courseId, id) };
}

// Copia de una clase al final del mismo curso, con su guía y sus preguntas de práctica; sin video, subtítulos ni archivos.
export async function duplicateLesson(env, id, { pricing }) {
    const lesson = await Lesson.find(env.DB, id);
    if (!lesson) throw notFound('Clase no encontrada.');
    const copy = newId();
    const titles = copyTitles(lesson);
    await env.DB.batch([Lesson.copyStatement(env.DB, copy, { from: id, courseId: lesson.course_id, titles, preview: pricing }), LessonQuestion.copyStatement(env.DB, id, copy)]);
    await settleDrafts(env, lesson.course_id, copy);
    return { id: copy, course: lesson.course_id, title: titles.title_es };
}

// Pasar una clase a borrador la esconde: un curso a la venta conserva al menos una publicada, y se avisa si alguien ya la completó.
async function ensureCanHide(env, lesson, confirmed) {
    const course = await Course.find(env.DB, lesson.course_id);
    if (['available', 'presale'].includes(saleOf(course).state) && await Lesson.countForCourse(env.DB, lesson.course_id) < 2) throw conflict('Un curso a la venta necesita al menos una clase publicada.');
    const students = confirmed ? 0 : await LessonProgress.countAt(env.DB, lesson.course_id, lesson.position);
    if (students) throw needsConfirmation(`${people(students)} ya ${students === 1 ? 'completó' : 'completaron'} esta clase. En borrador deja de verse y de contar en su avance hasta que la publiques otra vez. ¿Pasarla a borrador?`, { students });
}

export async function updateLesson(env, id, data, { version = null, confirmed = false } = {}) {
    const before = await Lesson.find(env.DB, id);
    if (before?.status === 'published' && data.status === 'draft') await ensureCanHide(env, before, confirmed);
    const updated_at = await Lesson.update(env.DB, id, data, version);
    if (updated_at) {
        if (data.status && data.status !== before.status) await settleDrafts(env, before.course_id, id);
        return { updated_at };
    }
    const lesson = await Lesson.find(env.DB, id);
    if (!lesson) throw notFound('Clase no encontrada.');
    // Sin duración en el formulario se conserva la que tenía.
    if (!alreadySaved(lesson, { ...data, duration_s: data.duration_s ?? undefined })) throw stale();
    return { updated_at: lesson.updated_at };
}

// Al borrar una clase, las demás se renumeran sin huecos y el avance de cada estudiante sigue a su clase. Un curso a
// la venta (también en Early Bird) no puede quedar vacío.
export async function deleteLesson(env, id, { confirmed = false } = {}) {
    const lesson = await Lesson.find(env.DB, id);
    if (!lesson) throw notFound('Clase no encontrada.');
    const course = await Course.find(env.DB, lesson.course_id);
    const rest = await Lesson.idsForCourse(env.DB, lesson.course_id, { except: id });
    const mayBeEmpty = !['available', 'presale'].includes(saleOf(course).state);
    const last = () => conflict('Un curso a la venta necesita al menos una clase.');
    const open = await Lesson.countForCourse(env.DB, lesson.course_id);
    if (!mayBeEmpty && lesson.status === 'published' && open < 2) throw last();
    const students = confirmed ? 0 : await LessonProgress.countAt(env.DB, lesson.course_id, lesson.position);
    if (students) throw needsConfirmation(`${people(students)} ya ${students === 1 ? 'completó' : 'completaron'} esta clase. Si la borras, se quita de su avance junto con las marcas que hicieron en el video. ¿Borrarla de todas formas?`, { students });
    const files = await LessonFile.keysForLesson(env.DB, id);
    // Mientras tanto otra persona del equipo pudo borrar las demás.
    if (!(await Lesson.arrange(env.DB, lesson.course_id, rest, { removeId: id, mayBeEmpty }))) throw (await Lesson.find(env.DB, id)) ? last() : notFound('Clase no encontrada.');
    await deleteObjects(env, [lesson.video_key]);
    if (files.length) await env.FILES.delete(files);
    return lesson;
}

export const reorderLessons = (env, courseId, orderedIds) => Lesson.arrange(env.DB, courseId, orderedIds);

// ---------- Escuelas ----------

export async function createSchool(env, id, data) {
    const taken = await School.exists(env.DB, id) ? 'id' : await School.topicTaken(env.DB, data.topic) ? 'topic' : null;
    if (taken) throw conflict('Ya existe una escuela con ese identificador o tema.', { field: taken });
    await School.create(env.DB, id, data);
}

// Si cambia el tema, los cursos de la escuela se mueven con ella (en el mismo lote). `shown`: lo que mostraba el formulario.
export async function updateSchool(env, id, data, shown) {
    const before = await School.find(env.DB, id);
    if (!before) throw notFound('Escuela no encontrada.');
    ensureUnchanged(shown, before, data, Object.keys(data));
    if (await School.topicTaken(env.DB, data.topic, { except: id })) throw conflict('Otra escuela ya usa ese tema.', { field: 'topic' });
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
    if (await LearningPath.exists(env.DB, id)) throw conflict('Ya existe una ruta con ese identificador.', { field: 'id' });
    await LearningPath.create(env.DB, id, data);
}

export async function updatePath(env, id, data, shown) {
    const before = (await LearningPath.all(env.DB)).find((path) => path.id === id);
    if (before) ensureUnchanged(shown, before, LearningPath.cast(data), Object.keys(data));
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
