// Qué le falta a un curso para estar completo. Una sola regla: la usan el inicio y cualquier lista que quiera filtrarlo.
import { courseState } from './format.js';
import { tr } from './language.js';
import { schoolToday } from '../../js/course-sale.js';

// «Revisar traducción» y no «Falta»: un título puede ser igual en los dos idiomas. La clave sigue siendo «ingles» porque está
// en las direcciones (?missing=translation).
export const MISSING = {
    clases: tr('Sin clases', 'No lessons'), video: tr('Falta video', 'Video missing'), ingles: tr('Revisar traducción', 'Check translation'),
    portada: tr('Foto repetida', 'Repeated photo'), precio: tr('Sin precio', 'No price'), fecha: tr('Fecha vencida', 'Date has passed')
};

// Hay que revisar la traducción: el título falta en un idioma o es igual en los dos (al guardar, el que falta copia al otro).
// `text`: otro campo que debe estar en los dos o en ninguno (la descripción del curso, la de la clase). Vale para cursos,
// clases, escuelas y rutas.
export const needsTranslation = (row, text = '') => !row.title_es || !row.title_en || row.title_es === row.title_en
    || Boolean(text && !row[`${text}_es`] !== !row[`${text}_en`]);

// Cuántos cursos sin archivar usan cada portada.
export const coverCounts = (courses) => courses.filter((course) => course.status !== 'archived').reduce((covers, { image }) => covers.set(image, (covers.get(image) ?? 0) + 1), new Map());

// `covers`: ver coverCounts. `lessons_no_english` (clases con la traducción por revisar) puede faltar: entonces solo se revisa
// la del curso.
export function missingOf(course, covers) {
    const missing = [];
    if (!course.lesson_count) missing.push('clases');
    if (course.video_count < course.lesson_count) missing.push('video');
    if (needsTranslation(course, 'description') || course.lessons_no_english) missing.push('ingles');
    if (covers.get(course.image) > 1) missing.push('portada');
    if ((course.price ?? null) === null && course.status !== 'coming_soon') missing.push('precio');
    if (courseState(course) === 'coming_soon' && course.launch_date && course.launch_date < schoolToday()) missing.push('fecha');
    return missing;
}

// Lo que falta para quien lo mira: un curso archivado ya no pide nada y el precio solo se le pide a quien lo pone.
export const pendingOf = (course, covers, canPrice = true) => (course.status === 'archived' ? [] : missingOf(course, covers).filter((key) => key !== 'precio' || canPrice));

// Lo mismo, explicado y con la parte de la ficha donde se resuelve: { key, text, part, name }.
export function pendingDetail(course, covers, canPrice = true) {
    const withoutVideo = course.lesson_count - course.video_count;
    const lessons = course.lessons_no_english;
    const PARTS = { textos: tr('Textos', 'Texts'), publicacion: tr('Publicación y precio', 'Publishing and price'), portada: tr('Portada y catálogo', 'Cover and catalog'), clases: tr('Clases', 'Lessons') };
    const TEXTS = {
        clases: [tr('Todavía no tiene clases.', 'It has no lessons yet.'), 'clases'],
        video: [tr(`Falta el video de ${withoutVideo === 1 ? '1 clase' : `${withoutVideo} clases`}.`, `${withoutVideo === 1 ? '1 lesson has' : `${withoutVideo} lessons have`} no video.`), 'clases'],
        ingles: needsTranslation(course, 'description')
            ? [tr('Revisa la traducción: el título es igual en los dos idiomas, o falta el título o la descripción en uno.', 'Check the translation: the title is the same in both languages, or the title or description is missing in one.'), 'textos']
            : [tr(`Revisa la traducción de ${lessons === 1 ? '1 clase' : `${lessons} clases`}: el título es igual en los dos idiomas, o falta el título o la descripción en uno.`, `Check the translation of ${lessons === 1 ? '1 lesson' : `${lessons} lessons`}: the title is the same in both languages, or the title or description is missing in one.`), 'clases'],
        portada: [tr('Otro curso usa la misma foto de portada.', 'Another course uses the same cover photo.'), 'portada'],
        precio: [tr('No tiene precio: así nadie lo puede comprar.', 'It has no price, so nobody can buy it.'), 'publicacion'],
        fecha: [tr('La fecha estimada ya pasó.', 'The estimated date has passed.'), 'publicacion']
    };
    return pendingOf(course, covers, canPrice).map((key) => ({ key, text: TEXTS[key][0], part: TEXTS[key][1], name: PARTS[TEXTS[key][1]] }));
}
