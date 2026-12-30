// Catálogo público: convierte los datos de la base al formato que usa el sitio (site/js/data.js).
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { LessonFile } from '../models/LessonFile.js';
import { LessonCaption } from '../models/LessonCaption.js';
import { LessonQuestion } from '../models/LessonQuestion.js';
import { School } from '../models/School.js';
import { LearningPath } from '../models/LearningPath.js';
import { Setting, previewCount } from '../models/Setting.js';
import { lessonsOpen, saleOf, schoolToday } from '../lib/courseSale.js';
import { isStaff } from '../policies/StaffPolicy.js';

// Un texto escrito en un solo idioma vale en los dos: es mejor que dejar vacía la página y lo que leen los buscadores.
const either = (text, other) => text || other || '';
const pair = (es, en) => [either(es, en), either(en, es)];
const dollars = (cents) => (cents === null || cents === undefined ? null : cents / 100);

// Solo cursos publicados y próximamente: los borradores y archivados no se muestran.
export async function publicCatalog(env) {
    const [courses, byCourse, schools, paths, settings] = await Promise.all([
        Course.visible(env.DB), Lesson.forVisibleCourses(env.DB), School.all(env.DB), LearningPath.all(env.DB), Setting.all(env.DB)
    ]);
    const preview = previewCount(settings);
    await attachExtras(env, [...byCourse.values()].flat());
    // La guía para practicar y el ejercicio de cuaderno son parte de la clase: aquí van solo los de las clases de muestra. Las demás llegan con la
    // cuenta de quien tiene el curso (ownCourses).
    for (const course of courses) {
        for (const [position, lesson] of (byCourse.get(course.id) ?? []).entries()) {
            if (!lessonsOpen(course) || !(lesson.is_preview || position < preview)) Object.assign(lesson, { guide_es: '', guide_en: '', exercise_es: '', exercise_en: '' });
        }
    }
    const publicIds = new Set(courses.map((course) => course.id));
    let numbered = 0;
    const list = courses.map((course) => courseEntry(course, byCourse.get(course.id) ?? [], preview, course.wave ? (numbered += 1) : undefined));
    const english = Object.fromEntries(courses.map((course) => [course.id, englishEntry(course, byCourse.get(course.id) ?? [])]));
    return {
        courses: list,
        englishCourses: english,
        schools: schools.map((school) => ({
            id: school.id, topic: school.topic, image: school.image, color: school.color, shape: school.shape,
            // Logo propio de la escuela (si su ícono es un logo subido).
            logo: school.shape?.startsWith('logo:') ? `./media/logos/${school.shape.slice(5)}` : undefined,
            title: [school.title_es, school.title_en], description: pair(school.description_es, school.description_en)
        })),
        paths: paths.map((path) => ({
            id: path.id, school: path.school_id, requires: path.requires,
            title: [path.title_es, path.title_en], description: pair(path.description_es, path.description_en),
            courses: path.course_ids.filter((id) => publicIds.has(id))
        })),
        settings
    };
}

// Cursos archivados que la persona compró: ya no salen en el catálogo, pero los sigue viendo en su campus.
export async function archivedCoursesFor(env, userId) {
    const courses = await Course.archivedForUser(env.DB, userId);
    if (!courses.length) return { courses: [], englishCourses: {} };
    const lessons = await Promise.all(courses.map((course) => Lesson.forCourse(env.DB, course.id, { open: true })));
    await attachExtras(env, lessons.flat());
    return {
        courses: courses.map((course, index) => ({ ...courseEntry(course, lessons[index], 0), archived: true })),
        englishCourses: Object.fromEntries(courses.map((course, index) => [course.id, englishEntry(course, lessons[index])]))
    };
}

// La ficha de un curso como quedaría al publicarlo, con lo que tiene hoy: solo para el equipo. Un borrador con fecha de lanzamiento se ve
// como Próximamente o Early Bird; sin ella, como disponible (y si todavía no tiene precio, `price` va vacío).
export async function coursePreview(env, id) {
    const course = await Course.find(env.DB, id);
    if (!course) return null;
    const lessons = await Lesson.forCourse(env.DB, id, { open: true });
    await attachExtras(env, lessons);
    const status = ['draft', 'archived'].includes(course.status) ? (course.launch_date ? 'coming_soon' : 'published') : course.status;
    const entry = courseEntry({ ...course, status }, lessons, previewCount(await Setting.all(env.DB)));
    return { course: { ...entry, previews: entry.previews.map((open, index) => open && Boolean(lessons[index].video_key)), preview: course.status }, english: englishEntry(course, lessons) };
}

// Lo que falta en el catálogo público y sí le toca a esta persona: las guías de sus cursos abiertos, el título de los
// suyos que volvieron a borrador (el contenido no se envía: el equipo lo está cambiando) y con qué orden van sus clases,
// para que una página que sigue abierta note si cambió.
export async function ownCourses(env, user) {
    const courses = await Course.forUser(env.DB, user.id);
    return {
        guides: await Lesson.guidesFor(env.DB, courses.filter((course) => isStaff(user) || lessonsOpen(course)).map((course) => course.id)),
        skills: Object.fromEntries(courses.filter((course) => course.skills_es || course.skills_en).map((course) => [course.id, pair(course.skills_es, course.skills_en)])),
        unavailable: courses.filter((course) => course.status === 'draft').map((course) => ({ id: course.id, title: [course.title_es, course.title_en] })),
        lessonVersions: Object.fromEntries(courses.map((course) => [course.id, course.lessons_version]))
    };
}

// Pone en cada clase la lista de sus archivos (sin la clave de R2: se descargan por /api/lesson-files/<id>), en qué idiomas
// tiene subtítulos y cuántas preguntas de práctica. El contenido se pide aparte, con el permiso de la clase.
async function attachExtras(env, lessons) {
    const ids = lessons.map((lesson) => lesson.id);
    const [files, captions, questions] = await Promise.all([LessonFile.forLessons(env.DB, ids), LessonCaption.forLessons(env.DB, ids), LessonQuestion.countsFor(env.DB, ids)]);
    for (const lesson of lessons) Object.assign(lesson, { files: files.get(lesson.id) ?? [], captions: captions.get(lesson.id) ?? [], questions: questions.get(lesson.id) ?? 0 });
}

const fileEntry = (file) => ({ id: file.id, name: file.name, size: file.size });

function courseEntry(course, own, preview, number) {
    return {
        id: course.id,
        // Solo los cursos de una «ola» llevan número.
        number,
        wave: course.wave ?? undefined,
        topic: course.topic,
        level: course.level,
        // Estado comercial (soon, presale o available) y precio de hoy. En Próximamente no se publica
        // el precio; en Early Bird, `price` es el anticipado y `regularPrice` el que tendrá después.
        ...saleFields(course),
        image: course.image,
        title: course.title_es,
        description: either(course.description_es, course.description_en),
        audience: course.audience_es || course.audience_en ? pair(course.audience_es, course.audience_en) : undefined,
        // [título, resumen, guía para practicar (un paso por línea), ejercicio de cuaderno]
        lessons: own.map((lesson) => [lesson.title_es, either(lesson.summary_es, lesson.summary_en), either(lesson.guide_es, lesson.guide_en), either(lesson.exercise_es, lesson.exercise_en)]),
        // Cambia cuando una clase cambia de número (ver Lesson.arrange).
        lessonsVersion: course.lessons_version,
        files: own.map((lesson) => (lesson.files ?? []).map(fileEntry)),
        durations: own.map((lesson) => lesson.duration_s ?? null),
        // Idioma del video (o null), si es uno de los de muestra que vinieron con el sitio, subtítulos y práctica de cada clase.
        videoLanguages: own.map((lesson) => lesson.video_language ?? null),
        sampleVideos: own.map((lesson) => Boolean(lesson.video_key?.startsWith('static:'))),
        captions: own.map((lesson) => (lesson.captions ?? []).map((caption) => caption.language)),
        practice: own.map((lesson) => lesson.questions ?? 0),
        previews: own.map((lesson, position) => Boolean(lesson.is_preview) || position < preview)
    };
}

function saleFields(course) {
    const sale = saleOf(course);
    // Archivado: lo ve solo quien lo compró, como disponible.
    const state = course.status === 'archived' ? 'available' : sale.state;
    return {
        state,
        price: state === 'soon' ? null : dollars(sale.price_cents ?? course.price_cents),
        regularPrice: sale.regular_cents !== null && sale.regular_cents !== sale.price_cents ? dollars(sale.regular_cents) : undefined,
        // La fecha de un Próximamente es solo estimada: si ya pasó, no se muestra (el panel sí avisa).
        launchDate: state === 'soon' && sale.launch_date < schoolToday() ? undefined : sale.launch_date ?? undefined,
        sample: state === 'available'
    };
}

// La guía va como está: si falta en inglés, el sitio usa la española (campus.js y player.js).
const englishEntry = (course, own) => [course.title_en, either(course.description_en, course.description_es), own.map((lesson) => [lesson.title_en, either(lesson.summary_en, lesson.summary_es), lesson.guide_en ?? '', lesson.exercise_en ?? ''])];
