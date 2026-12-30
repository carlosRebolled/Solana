// Validación del formulario de artículos del blog.
import { badRequest } from '../lib/http.js';
import { text, bilingual, integer, oneOf, slug } from '../lib/validate.js';
import { ORIGINS, checksInput } from '../../../site/js/source-rules.js';
import { isMonth, thisMonth } from '../../../site/js/months.js';
import { Course } from '../models/Course.js';
import { POST_AHEAD, ScheduleProblem, scheduleMoment } from '../../../site/js/schedule-rules.js';
import { editorialInput } from '../../../site/js/editorial-rules.js';
import { POST_STATUSES, POST_TOPICS } from '../models/Post.js';

// Reglas de fechas compartidas con el panel: su problema se responde como un dato que hay que corregir.
export function scheduled(work) {
    try { return work(); } catch (error) {
        if (error instanceof ScheduleProblem) throw badRequest(error.message, { field: error.field });
        throw error;
    }
}

// Lo que se eligió en «Estado»: `state` (draft, published o scheduled) y, si se programó, `moment`: cuándo sale.
export function publishingRequest(body) {
    const state = oneOf(body.status, [...POST_STATUSES, 'scheduled'], { field: 'status', fallback: 'draft' });
    return { state, moment: state === 'scheduled' ? scheduled(() => scheduleMoment(body.publish_on, body.publish_time, { ahead: POST_AHEAD })) : null };
}

// Los campos del artículo. Uno programado se guarda como publicado, con su fecha por delante (publishingRequest).
// El título y el texto pueden venir solo en un idioma. Sin título en español se usa el inglés; sin título en inglés se guarda
// vacío, porque el sitio y los buscadores ya usan el español donde falta (site/js/editorial.js y views/pageHead.js). Un texto solo
// en inglés se guarda así y Post.published lo muestra también en español.
export async function postRequest(db, body) {
    const { title_es } = bilingual(body, 'title', { min: 3, max: 160, required: true });
    const course_id = text(body.course_id, { field: 'course_id', max: 80 }) || null;
    if (course_id && !(await Course.exists(db, course_id))) throw badRequest('El curso relacionado no existe.', { field: 'course_id' });
    const status = publishingRequest(body).state === 'draft' ? 'draft' : 'published';
    const body_es = text(body.body_es, { field: 'body_es', max: 20000 });
    const body_en = text(body.body_en, { field: 'body_en', max: 20000 });
    if (status === 'published' && Math.max(body_en.length, body_es.length) < 20) throw badRequest('Para publicar, escribe el texto del artículo (al menos 20 caracteres).', { field: 'body_en' });
    return {
        status,
        topic: oneOf(body.topic, POST_TOPICS, { field: 'topic', fallback: 'educacion' }),
        image: slug(body.image || 'field', { field: 'image' }),
        course_id,
        title_es,
        title_en: text(body.title_en, { field: 'title_en', max: 160 }),
        excerpt_es: text(body.excerpt_es, { field: 'excerpt_es', max: 400 }),
        excerpt_en: text(body.excerpt_en, { field: 'excerpt_en', max: 400 }),
        body_es,
        body_en,
        // Opcionales. Título y descripción para buscadores; texto que describe la imagen; fuentes, una por línea.
        seo_title_es: text(body.seo_title_es, { field: 'seo_title_es', max: 70 }),
        seo_title_en: text(body.seo_title_en, { field: 'seo_title_en', max: 70 }),
        seo_description_es: text(body.seo_description_es, { field: 'seo_description_es', max: 170 }),
        seo_description_en: text(body.seo_description_en, { field: 'seo_description_en', max: 170 }),
        image_alt_es: text(body.image_alt_es, { field: 'image_alt_es', max: 200 }),
        image_alt_en: text(body.image_alt_en, { field: 'image_alt_en', max: 200 }),
        sources: text(body.sources, { field: 'sources', max: 4000 }),
        ...editorialInput(body, (value, field, max) => text(value, { field, max }), (value, keys, field) => oneOf(value, keys, { field, fallback: '' }))
    };
}

// Una fuente de la biblioteca. Los criterios que falten se pueden marcar después; mientras tanto no se ofrece al escribir.
export function sourceRequest(body) {
    const url = text(body.url, { field: 'url', max: 500 });
    if (url && !/^https:\/\/[^\s]+\.[^\s]+$/.test(url)) throw badRequest('Escribe la dirección completa, con https://.', { field: 'url' });
    return {
        title: text(body.title, { field: 'title', min: 3, max: 300, required: true }).replace(/\s+/g, ' '),
        author: text(body.author, { field: 'author', max: 200 }).replace(/\s+/g, ' '),
        year: integer(body.year, { field: 'year', min: 1800, max: new Date().getFullYear() + 1, nullable: true }),
        url,
        origin: oneOf(body.origin, ORIGINS.map(([key]) => key), { field: 'origin', fallback: '' }),
        topic: oneOf(body.topic, POST_TOPICS, { field: 'topic', fallback: '' }),
        supports: text(body.supports, { field: 'supports', max: 1000 }),
        checks: checksInput(body)
    };
}

// El archivo de Search Console y el mes al que corresponde.
export function performanceRequest(body) {
    if (!isMonth(body.month) || body.month > thisMonth()) throw badRequest('Elige un mes que ya empezó.', { field: 'month' });
    return { month: body.month, file: text(body.file, { field: 'file', max: 900000, required: true }) };
}
