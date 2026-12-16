// Validación del formulario de artículos del blog.
import { badRequest } from '../lib/http.js';
import { text, oneOf, slug } from '../lib/validate.js';
import { Course } from '../models/Course.js';
import { POST_STATUSES, POST_TOPICS } from '../models/Post.js';

export async function postRequest(db, body) {
    const title_es = text(body.title_es, { field: 'title_es', min: 3, max: 160, required: true });
    const course_id = body.course_id ? String(body.course_id) : null;
    if (course_id && !(await Course.exists(db, course_id))) throw badRequest('El curso relacionado no existe.', { field: 'course_id' });
    const status = oneOf(body.status, POST_STATUSES, { field: 'status', fallback: 'draft' });
    const body_es = text(body.body_es, { field: 'body_es', max: 20000 });
    if (status === 'published' && body_es.length < 20) throw badRequest('Para publicar, escribe el texto del artículo (al menos 20 caracteres).', { field: 'body_es' });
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
        body_en: text(body.body_en, { field: 'body_en', max: 20000 })
    };
}
