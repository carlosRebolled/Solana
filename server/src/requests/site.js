// Validación de mensajes «Escríbenos», ajustes del sitio, estado del campus y paginación.
import { badRequest } from '../lib/http.js';
import { text, optionalText, email, oneOf, integer, numeric, bool } from '../lib/validate.js';
import { FEEDBACK_KINDS, FEEDBACK_STATUSES } from '../models/Feedback.js';
import { SIGNATURES } from '../models/CourseReview.js';
import { MAX_QUESTIONS, MAX_TESTIMONIALS } from '../../../site/js/home-content.js';

// Video público de la portada: solo letras y guiones (las clases de pago llevan número).
export const INTRO_VIDEO = /^\.\/media\/[a-z]+(?:-[a-z]+)*\.mp4$/;
export const PAGE_SIZE = 50;

export function pageRequest(url) {
    const page = Math.min(10000, Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1));
    return { page, pageSize: PAGE_SIZE, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
}

// El correo es obligatorio: sin él no hay a dónde responder. Con sesión, el mensaje queda en la cuenta y el nombre y el
// correo que falten salen de ella. Un `email: null` viene de una página vieja con «Enviar sin correo»: se rechaza en vez de decir de quién es.
export function feedbackRequest(body, user) {
    const message = text(body.message, { field: 'message', min: 5, max: 4000, required: true });
    if (body.email === null || !(body.email || user?.email)) throw badRequest('Escribe tu correo para que podamos responderte.', { field: 'email' });
    return {
        kind: oneOf(body.kind, FEEDBACK_KINDS, { field: 'kind', fallback: 'pregunta' }),
        topic: optionalText(body.topic, { field: 'topic', max: 80 }),
        reference: optionalText(body.reference, { field: 'reference', max: 120 }),
        message,
        name: optionalText(body.name, { field: 'name', max: 100 }) ?? user?.full_name ?? null,
        email: email(body.email || user.email),
        page: optionalText(body.page, { field: 'page', max: 300 }),
        language: oneOf(body.language, ['es', 'en'], { field: 'language', fallback: 'en' }),
        user_id: user?.id ?? null
    };
}

// Opinión de un curso terminado, desde el campus. `publish`: permiso para publicarla en la portada, con esa firma.
export const reviewRequest = (body) => ({
    course: text(body.course, { field: 'course', max: 80, required: true }),
    rating: integer(body.rating, { field: 'rating', min: 1, max: 5 }),
    text: text(body.text, { field: 'text', min: 10, max: 1000, required: true }),
    publish: bool(body.publish),
    signature: oneOf(body.signature, SIGNATURES, { field: 'signature', fallback: 'none' }),
    ...(['es', 'en'].includes(body.language) ? { language: body.language } : {})
});

// Publicarla en la portada o retirarla. `updated_at`: la fecha de la opinión que se leyó, para no publicar otra versión sin verla.
export const reviewDecisionRequest = (body) => ({
    status: oneOf(body.status, ['published', 'hidden'], { field: 'status' }),
    updated_at: text(body.updated_at, { field: 'updated_at', max: 40, required: true })
});

// «Avísame» de un curso Próximamente. No pide cuenta; con sesión, los datos que falten salen de ella.
// El permiso para contactar es obligatorio.
export function leadRequest(body, user) {
    if (!bool(body.consent)) throw badRequest('Marca la casilla para que podamos avisarte.', { field: 'consent' });
    const name = text(body.name || user?.full_name || '', { field: 'name', max: 100 });
    if (name.length < 2) throw badRequest('Escribe tu nombre.', { field: 'name' });
    const phone = text(body.phone, { field: 'phone', max: 40 });
    if (phone && !/^\+?[0-9 ()-]{7,40}$/.test(phone)) throw badRequest('El teléfono solo puede tener números, espacios, guiones, paréntesis y «+».', { field: 'phone' });
    return {
        name,
        email: email(body.email || user?.email),
        phone,
        language: oneOf(body.language, ['es', 'en'], { field: 'language', fallback: 'en' })
    };
}

export function leadUpdateRequest(body) {
    if (typeof body.notified !== 'boolean') throw badRequest('Indica si ya se avisó a esta persona.', { field: 'notified' });
    return { notified: body.notified };
}

// Correo escrito en el panel. Con `feedback` o `lead` el destinatario lo pone el servidor (ver MailService). `done` =
// dejar el mensaje resuelto o al interesado avisado.
export function mailRequest(body) {
    const feedback = optionalText(body.feedback, { field: 'feedback', max: 60 });
    const lead = feedback ? null : integer(body.lead, { field: 'lead', min: 1, nullable: true });
    return {
        feedback, lead,
        to: feedback || lead ? null : email(body.to, { field: 'to' }),
        name: optionalText(body.name, { field: 'name', max: 160 }),
        language: oneOf(body.language, ['es', 'en'], { field: 'language', fallback: 'en' }),
        subject: text(body.subject, { field: 'subject', min: 2, max: 160, required: true }).replace(/\s+/g, ' '),
        body: text(String(body.body ?? '').replace(/\r\n?/g, '\n'), { field: 'body', min: 2, max: 10000, required: true }),
        done: bool(body.done),
        // Aviso a varios interesados: solo si falta avisarle y el curso ya se puede comprar.
        once: Boolean(lead) && bool(body.once)
    };
}

// Solo lo que viene: quien resuelve un mensaje no reescribe la nota que otra persona acaba de dejar, ni al revés.
export function feedbackUpdateRequest(body) {
    const data = {};
    if (body.admin_note !== undefined) data.admin_note = optionalText(body.admin_note, { field: 'admin_note', max: 2000 }) || null;
    if (body.status !== undefined || !('admin_note' in data)) data.status = oneOf(body.status, FEEDBACK_STATUSES, { field: 'status' });
    return data;
}

// Claves del campus que se guardan en el servidor (las mismas que usa el navegador).
export const STATE_KEYS = new Set([
    'solara-demo-progress', 'solara-demo-notes', 'solara-demo-last', 'solara-demo-activity', 'solara-demo-goal',
    'solara-demo-positions', 'solara-demo-marks', 'solara-demo-saved', 'solara-demo-prefs', 'solara-demo-log',
    'solara-demo-badges', 'solara-demo-profile', 'solara-demo-favorites', 'solara-demo-practice',
    'solara-demo-calendar', 'solara-demo-outings', 'solara-demo-notebooks'
]);
export const MAX_STATE_BYTES = 300 * 1024; // la foto de perfil recortada ocupa unos 40 KB
export const MAX_STATE_BODY = 1024 * 1024; // el valor y su base, escritos como texto JSON

export function stateKey(key) {
    if (!STATE_KEYS.has(key)) throw badRequest('Clave no permitida.');
    return key;
}

// null borra la clave; cualquier otro valor debe ser texto JSON.
export function stateValueRequest(body) {
    if (body.value === null) return null;
    if (typeof body.value !== 'string') throw badRequest('El valor debe ser texto JSON.');
    if (body.value.length > MAX_STATE_BYTES) throw badRequest('El valor es demasiado grande.');
    try { JSON.parse(body.value); } catch { throw badRequest('El valor no es JSON.'); }
    return body.value;
}

// `base` (opcional): el valor del que partió ese dispositivo, null si no había. Solo sirve para comparar. `lessons`
// (opcional): con qué orden de clases se marcó el avance, { curso: lessonsVersion } según el catálogo de esa página.
export function stateRequest(body) {
    const { base, lessons } = body;
    if (base !== undefined && base !== null && (typeof base !== 'string' || base.length > MAX_STATE_BYTES)) throw badRequest('El valor debe ser texto JSON.');
    return { value: stateValueRequest(body), base, lessons: lessons && typeof lessons === 'object' ? lessons : null };
}

// [español, inglés] del pie. Sin el español se usa el inglés.
function pair(value, field, max = 160) {
    const [es, en] = [0, 1].map((index) => text(value?.[index], { field, max }));
    return [es || en, en];
}
const nullableText = (value, field, max) => optionalText(value, { field, max });
// Red social del pie: vacía o la dirección completa (https) en el sitio de esa red, para que el ícono
// nunca lleve a otro lugar.
const socialUrl = (value, field, name, host) => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    let url = null;
    try { url = new URL(raw); } catch { /* no es una dirección */ }
    if (!url || url.protocol !== 'https:' || url.hostname.replace(/^(www|m)\./, '') !== host || url.pathname.length < 2 || raw.length > 200) {
        throw badRequest(`Escribe la dirección completa de ${name}, por ejemplo https://www.${host}/solarafieldschool, o déjala vacía.`, { field });
    }
    return url.href;
};

// Nota de 0 a 5 con un decimal.
function rating(value) {
    const number = numeric(value);
    if (!Number.isFinite(number)) throw badRequest('Escribe la calificación (puede ser 0).', { field: 'rating' });
    return Math.min(5, Math.max(0, Math.round(number * 10) / 10));
}

// Forma de cada ajuste. Que la ruta de la portada exista se revisa en AdminService.saveSetting.
const REWARD_AMOUNTS = ['profile', 'lesson', 'course', 'streak', 'review', 'referrer', 'referred'];

const MAX_TEXTS = 400;
// Un texto en los dos idiomas ({ es, en }). Basta con escribir uno: el que falte copia al otro.
function bothTexts(value, field, { min = 0, max, required = true }) {
    const [en, es] = ['en', 'es'].map((language) => text(value?.[language], { field: `${field}_${language}`, min, max }));
    if (!en && !es) return required ? text('', { field: `${field}_en`, required: true }) : null;
    return { es: es || en, en: en || es };
}
// Una lista de la portada, o null para volver a la original.
function homeList(value, { field, max, tooMany }, item) {
    if (value === null || value === undefined) return null;
    if (!Array.isArray(value)) throw badRequest('La lista no es válida.', { field });
    if (value.length > max) throw badRequest(tooMany, { field });
    return value.map(item);
}
export const settingRequests = {
    texts: (value) => {
        const entries = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : null;
        if (!entries || entries.length > MAX_TEXTS || entries.some(([key]) => !key || key.length > 1000)) throw badRequest('Los textos del sitio no son válidos.', { field: 'texts' });
        return Object.fromEntries(entries.map(([key, item]) => {
            // Basta con un idioma: el que falte copia al otro.
            const [en, es] = ['en', 'es'].map((field) => text(item?.[field], { field, max: 1000 }));
            if (!en && !es) throw badRequest('Falta el campo «en».', { field: 'en' });
            return [key, { es: es || en, en: en || es }];
        }));
    },
    faq: (value) => {
        const list = homeList(value, { field: 'faq', max: MAX_QUESTIONS, tooMany: 'Ya hay demasiadas preguntas. Quita una antes de agregar otra.' }, (item) => ({
            q: bothTexts(item?.q, 'q', { min: 5, max: 200 }), a: bothTexts(item?.a, 'a', { min: 5, max: 1000 }), soon: bothTexts(item?.soon, 'soon', { max: 1000, required: false })
        }));
        if (list && !list.length) throw badRequest('Deja al menos una pregunta: el menú y el buscador del sitio llevan ahí.', { field: 'faq' });
        return list;
    },
    // `example`: solo se quita si quien lo guarda dice que es de una persona real que dio permiso.
    testimonials: (value) => homeList(value, { field: 'testimonials', max: MAX_TESTIMONIALS, tooMany: 'Ya hay demasiados testimonios. Quita uno antes de agregar otro.' }, (item) => ({
        quote: bothTexts(item?.quote, 'quote', { min: 10, max: 400 }), who: bothTexts(item?.who, 'who', { min: 2, max: 80 }), context: bothTexts(item?.context, 'context', { max: 80, required: false }) ?? { es: '', en: '' }, example: item?.example !== false
    })),
    rewards: (value) => ({
        enabled: bool(value?.enabled),
        creditCents: integer(value?.creditCents, { field: 'creditCents', min: 1, max: 100 }),
        maxPercent: integer(value?.maxPercent, { field: 'maxPercent', min: 0, max: 100 }),
        ...Object.fromEntries(REWARD_AMOUNTS.map((field) => [field, integer(value?.[field], { field, min: 0, max: 100000 })])),
        purchasePercent: integer(value?.purchasePercent, { field: 'purchasePercent', min: 0, max: 50 })
    }),
    access: (value) => ({ freePreviewLessons: integer(value?.freePreviewLessons, { field: 'freePreviewLessons', min: 0, max: 50 }) }),
    discountContactEmail: (value) => (value ? email(value, { field: 'discountContactEmail' }) : ''),
    contactInfo: (value) => ({
        email: value?.email ? email(value.email, { field: 'contactEmail' }) : null,
        phone: nullableText(value?.phone, 'phone', 40),
        whatsapp: nullableText(value?.whatsapp, 'whatsapp', 40),
        location: pair(value?.location, 'location', 80),
        hours: value?.hours && (value.hours[0] || value.hours[1]) ? pair(value.hours, 'hours', 120) : null,
        instagram: socialUrl(value?.instagram, 'instagram', 'Instagram', 'instagram.com'),
        facebook: socialUrl(value?.facebook, 'facebook', 'Facebook', 'facebook.com'),
        tiktok: socialUrl(value?.tiktok, 'tiktok', 'TikTok', 'tiktok.com'),
        linkedin: socialUrl(value?.linkedin, 'linkedin', 'LinkedIn', 'linkedin.com')
    }),
    salesPage: (value) => {
        // Video de presentación (público): vacío o ./media/<nombre>.mp4 con solo letras y guiones, para que
        // nunca coincida con una clase de pago (<curso>-<número>.mp4).
        const video = String(value?.introVideo ?? '').trim();
        if (video && !INTRO_VIDEO.test(video)) throw badRequest('El video de presentación debe ser ./media/ y un nombre con solo letras y guiones, por ejemplo ./media/presentacion-solara.mp4. Déjalo vacío si todavía no está.', { field: 'introVideo' });
        return {
            path: String(value?.path ?? ''),
            introVideo: video,
            students: { value: integer(value?.students?.value ?? 0, { field: 'students', min: 0, max: 10000000 }), demo: bool(value?.students?.demo) },
            rating: {
                value: rating(value?.rating?.value ?? 0),
                reviews: integer(value?.rating?.reviews ?? 0, { field: 'reviews', min: 0, max: 10000000 }),
                demo: bool(value?.rating?.demo)
            },
            guarantee: { days: integer(value?.guarantee?.days ?? 0, { field: 'guarantee', min: 0, max: 365 }), demo: bool(value?.guarantee?.demo) }
        };
    }
};
