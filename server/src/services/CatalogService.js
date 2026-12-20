// Catálogo público: convierte los datos de la base al formato que usa el sitio (site/js/data.js).
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { LessonFile } from '../models/LessonFile.js';
import { School } from '../models/School.js';
import { LearningPath } from '../models/LearningPath.js';
import { Setting, previewCount } from '../models/Setting.js';
import { saleOf } from '../lib/courseSale.js';

const dollars = (cents) => (cents === null || cents === undefined ? null : cents / 100);

// Solo cursos publicados y próximamente: los borradores y archivados no se muestran.
export async function publicCatalog(env) {
    const [courses, byCourse, schools, paths, settings] = await Promise.all([
        Course.visible(env.DB), Lesson.forVisibleCourses(env.DB), School.all(env.DB), LearningPath.all(env.DB), Setting.all(env.DB)
    ]);
    const preview = previewCount(settings);
    await attachFiles(env, [...byCourse.values()].flat());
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
            title: [school.title_es, school.title_en], description: [school.description_es, school.description_en]
        })),
        paths: paths.map((path) => ({
            id: path.id, school: path.school_id, requires: path.requires,
            title: [path.title_es, path.title_en], description: [path.description_es, path.description_en],
            courses: path.course_ids.filter((id) => publicIds.has(id))
        })),
        settings
    };
}

// Cursos archivados que la persona compró: ya no salen en el catálogo, pero los sigue viendo en su campus.
export async function archivedCoursesFor(env, userId) {
    const courses = await Course.archivedForUser(env.DB, userId);
    if (!courses.length) return { courses: [], englishCourses: {} };
    const lessons = await Promise.all(courses.map((course) => Lesson.forCourse(env.DB, course.id)));
    await attachFiles(env, lessons.flat());
    return {
        courses: courses.map((course, index) => ({ ...courseEntry(course, lessons[index], 0), archived: true })),
        englishCourses: Object.fromEntries(courses.map((course, index) => [course.id, englishEntry(course, lessons[index])]))
    };
}

// Pone en cada clase la lista de sus archivos (sin la clave de R2: se descargan por /api/lesson-files/<id>).
async function attachFiles(env, lessons) {
    const files = await LessonFile.forLessons(env.DB, lessons.map((lesson) => lesson.id));
    for (const lesson of lessons) lesson.files = files.get(lesson.id) ?? [];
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
        description: course.description_es,
        audience: course.audience_es || course.audience_en ? [course.audience_es, course.audience_en] : undefined,
        // [título, resumen, guía para practicar (un paso por línea)]
        lessons: own.map((lesson) => [lesson.title_es, lesson.summary_es, lesson.guide_es ?? '']),
        files: own.map((lesson) => (lesson.files ?? []).map(fileEntry)),
        durations: own.map((lesson) => lesson.duration_s ?? null),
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
        launchDate: sale.launch_date ?? undefined,
        sample: state === 'available'
    };
}

const englishEntry = (course, own) => [course.title_en, course.description_en, own.map((lesson) => [lesson.title_en, lesson.summary_en, lesson.guide_en ?? ''])];
