// Qué le falta a un curso para estar completo. Una sola regla: la usan el inicio y cualquier lista que quiera filtrarlo.
import { courseState } from './format.js';
import { schoolToday } from '../../js/course-sale.js';

// «Revisar inglés» y no «Falta»: un título puede ser igual en los dos idiomas.
export const MISSING = { clases: 'Sin clases', video: 'Falta video', ingles: 'Revisar inglés', portada: 'Foto repetida', precio: 'Sin precio', fecha: 'Fecha vencida' };

// Cuántos cursos sin archivar usan cada portada.
export const coverCounts = (courses) => courses.filter((course) => course.status !== 'archived').reduce((covers, { image }) => covers.set(image, (covers.get(image) ?? 0) + 1), new Map());

// `covers`: ver coverCounts. `lessons_no_english` puede faltar: entonces solo se revisa el inglés del curso.
export function missingOf(course, covers) {
    const missing = [];
    if (!course.lesson_count) missing.push('clases');
    if (course.video_count < course.lesson_count) missing.push('video');
    if (course.title_en === course.title_es || (course.description_es && !course.description_en) || course.lessons_no_english) missing.push('ingles');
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
    const ownEnglish = course.title_en === course.title_es || (course.description_es && !course.description_en);
    const lessons = course.lessons_no_english;
    const TEXTS = {
        clases: ['Todavía no tiene clases.', 'clases', 'Clases'],
        video: [`Falta el video de ${withoutVideo === 1 ? '1 clase' : `${withoutVideo} clases`}.`, 'clases', 'Clases'],
        ingles: ownEnglish ? ['Revisa el inglés: el título es igual al español o falta la descripción.', 'textos', 'Textos']
            : [`Revisa el inglés de ${lessons === 1 ? '1 clase' : `${lessons} clases`}: el título es igual al español o falta la descripción.`, 'clases', 'Clases'],
        portada: ['Otro curso usa la misma foto de portada.', 'portada', 'Portada y catálogo'],
        precio: ['No tiene precio: así nadie lo puede comprar.', 'publicacion', 'Publicación y precio'],
        fecha: ['La fecha estimada ya pasó.', 'publicacion', 'Publicación y precio']
    };
    return pendingOf(course, covers, canPrice).map((key) => ({ key, text: TEXTS[key][0], part: TEXTS[key][1], name: TEXTS[key][2] }));
}
