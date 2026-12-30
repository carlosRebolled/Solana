// Validación de los formularios del catálogo (equivalente a los Form Requests). Revisan formato, tipo,
// valores permitidos y que existan los registros a los que se hace referencia. Las reglas que
// dependen del estado (por ejemplo, publicar solo con clases) están en los servicios.
import { badRequest } from '../lib/http.js';
import { text, bilingual, oneOf, integer, bool, slug, priceToCents } from '../lib/validate.js';
import { slugify } from '../../../site/js/slug.js';
import { skillLines } from '../../../site/js/course-quality.js';
import { COURSE_STATUSES, COURSE_LEVELS, COURSE_WAVES, Course } from '../models/Course.js';
import { School, SCHOOL_COLORS, SCHOOL_SHAPES } from '../models/School.js';
import { LearningPath } from '../models/LearningPath.js';
import { Media } from '../models/Media.js';

const position = (value) => integer(value || 0, { field: 'position', min: 0, max: 10000 });
// Los formularios tienen el inglés primero, pero basta con el título en un idioma. Los demás textos se guardan como llegan: el
// sitio en español usa el inglés donde falta (CatalogService) y el panel puede decir qué traducción falta.
const title = (body, min = 3) => bilingual(body, 'title', { min, max: 160, required: true });

// Identificador de un curso, una escuela, una ruta o un artículo nuevo. Si el formulario no trae uno, sale del título en inglés.
export const identifier = (body) => slug(body.id || (typeof body.title_en === 'string' ? slugify(body.title_en).slice(0, 60).replace(/-$/, '') : body.id));

// Día en formato año-mes-día (2026-01-30), o null si viene vacío.
function day(value, field) {
    if (value === undefined || value === null || value === '') return null;
    const result = String(value).trim();
    const date = new Date(`${result}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== result) {
        throw badRequest('Escribe la fecha como año-mes-día, por ejemplo 2027-01-30.', { field });
    }
    return result;
}

// Estado del formulario → columnas. «presale» (Early Bird) se guarda como coming_soon con precio
// anticipado y fecha de lanzamiento (ver server/src/lib/courseSale.js). En Próximamente la fecha es
// solo estimada y no hay precio anticipado; en los demás estados no hay ninguna de las dos.
function saleRequest(body) {
    const chosen = oneOf(body.status, [...COURSE_STATUSES, 'presale'], { field: 'status', fallback: 'draft' });
    const presale = chosen === 'presale';
    return {
        status: presale ? 'coming_soon' : chosen,
        presale,
        early_price_cents: presale ? priceToCents(body.early_price, { field: 'early_price' }) : null,
        launch_date: presale || chosen === 'coming_soon' ? day(body.launch_date, 'launch_date') : null
    };
}

// Una competencia por línea. Lo que falta en un idioma no se copia: la revisión del curso avisa.
function skills(value, field) {
    const lines = skillLines(text(value, { field, max: 2000 }));
    if (lines.length > 12) throw badRequest('Escribe hasta 12 competencias, una por línea.', { field });
    return lines.join('\n');
}

export async function courseRequest(db, body) {
    return {
        ...title(body),
        description_es: text(body.description_es, { field: 'description_es', max: 2000 }),
        description_en: text(body.description_en, { field: 'description_en', max: 2000 }),
        audience_es: text(body.audience_es, { field: 'audience_es', max: 400 }),
        audience_en: text(body.audience_en, { field: 'audience_en', max: 400 }),
        skills_es: skills(body.skills_es, 'skills_es'), skills_en: skills(body.skills_en, 'skills_en'),
        topic: oneOf(body.topic, await School.topics(db), { field: 'topic' }),
        ...saleRequest(body),
        level: body.level ? oneOf(body.level, COURSE_LEVELS, { field: 'level' }) : null,
        price_cents: priceToCents(body.price),
        image: slug(body.image || 'forest', { field: 'image' }),
        wave: body.wave ? oneOf(body.wave, COURSE_WAVES, { field: 'wave' }) : null,
        position: position(body.position)
    };
}

const guide = (value, field) => text(typeof value === 'string' ? value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n') : value, { field, max: 3000 });

export function lessonRequest(body) {
    return {
        ...title(body, 2),
        summary_es: text(body.summary_es, { field: 'summary_es', max: 1000 }),
        summary_en: text(body.summary_en, { field: 'summary_en', max: 1000 }),
        // Guía para practicar: un paso por línea, sin líneas vacías.
        guide_es: guide(body.guide_es, 'guide_es'),
        guide_en: guide(body.guide_en, 'guide_en'),
        // Ejercicio para el cuaderno y si está en borrador; lo que no viene se queda como estaba.
        exercise_es: body.exercise_es === undefined ? undefined : text(body.exercise_es, { field: 'exercise_es', max: 2000 }),
        exercise_en: body.exercise_en === undefined ? undefined : text(body.exercise_en, { field: 'exercise_en', max: 2000 }),
        status: body.status === undefined ? undefined : oneOf(body.status, ['published', 'draft'], { field: 'status' }),
        is_preview: bool(body.is_preview) ? 1 : 0,
        duration_s: integer(body.duration_s, { field: 'duration_s', min: 0, max: 86400, nullable: true }),
        // En qué idioma se habla en el video. Vacío = sin indicar; si no viene, se queda como estaba.
        video_language: body.video_language === undefined ? undefined : oneOf(body.video_language, ['es', 'en'], { field: 'video_language', fallback: null })
    };
}

// Nuevo orden de las clases: debe nombrar exactamente las clases actuales del curso, una vez cada una.
export function lessonOrderRequest(body, currentIds) {
    const current = new Set(currentIds);
    const order = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (order.length !== current.size || new Set(order).size !== order.length || order.some((id) => !current.has(id))) throw badRequest('La lista de clases no coincide con las del curso: alguien la cambió mientras tanto. Ya ves la actual; vuelve a mover la clase.');
    return order;
}

// Ícono de la escuela: una de las formas de siempre o un logo subido en «Logos» (logo:<archivo>).
async function schoolIcon(db, value) {
    const icon = String(value ?? '');
    if (!icon.startsWith('logo:')) return oneOf(icon || 'compass', SCHOOL_SHAPES, { field: 'shape', fallback: 'compass' });
    const file = icon.slice(5);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpg|webp)$/.test(file) || !(await Media.find(db, `logos/${file}`))) throw badRequest('Ese logo no existe. Súbelo en «Logos» o elige otro.', { field: 'shape' });
    return icon;
}

export async function schoolRequest(db, body) {
    return {
        topic: slug(body.topic, { field: 'topic' }),
        ...title(body),
        description_es: text(body.description_es, { field: 'description_es', max: 1000 }),
        description_en: text(body.description_en, { field: 'description_en', max: 1000 }),
        image: slug(body.image || 'forest', { field: 'image' }),
        color: oneOf(body.color, SCHOOL_COLORS, { field: 'color', fallback: 'lime' }),
        shape: await schoolIcon(db, body.shape),
        position: position(body.position)
    };
}

// `selfId` es la ruta que se edita: no puede requerirse a sí misma.
export async function pathRequest(db, body, selfId) {
    const names = title(body);
    const [courseIds, pathIds, schoolIds] = await Promise.all([Course.ids(db), LearningPath.ids(db), School.ids(db)]);
    const list = (value) => (Array.isArray(value) ? [...new Set(value.map(String))] : []);
    const course_ids = list(body.course_ids);
    const requires = list(body.requires);
    if (course_ids.some((id) => !courseIds.includes(id))) throw badRequest('La ruta incluye un curso que no existe.', { field: 'course_ids' });
    if (requires.some((id) => !pathIds.includes(id) || id === selfId)) throw badRequest('La ruta requiere otra ruta que no existe.', { field: 'requires' });
    const school_id = body.school_id ? String(body.school_id) : null;
    if (school_id && !schoolIds.includes(school_id)) throw badRequest('La escuela no existe.', { field: 'school_id' });
    const final_assignment_id = body.final_assignment_id ? String(body.final_assignment_id) : null;
    if (final_assignment_id && !(await LearningPath.finals(db)).some((item) => item.id === final_assignment_id && course_ids.includes(item.course_id))) throw badRequest('La evaluación final debe ser una tarea con nota de uno de los cursos de la ruta.', { field: 'final_assignment_id' });
    return {
        school_id, ...names, final_assignment_id,
        description_es: text(body.description_es, { field: 'description_es', max: 1000 }),
        description_en: text(body.description_en, { field: 'description_en', max: 1000 }),
        requires: JSON.stringify(requires), course_ids: JSON.stringify(course_ids),
        position: position(body.position)
    };
}
