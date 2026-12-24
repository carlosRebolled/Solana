// Validación de las notificaciones: la bandeja de cada persona y los envíos del equipo.
import { badRequest } from '../lib/http.js';
import { text, bilingual, optionalText, email, oneOf, bool, isoDate, slug } from '../lib/validate.js';
import { schoolToday } from '../lib/courseSale.js';
import { AUDIENCES, FILTERS, TEAM_KINDS } from '../models/Notification.js';
import { IDLE_DAYS, NOTICE_AHEAD, SEGMENTS, scheduleMoment, usesDays } from '../../../site/js/schedule-rules.js';
import { schoolDay } from '../../../site/js/call-rules.js';
import { scheduled } from './blog.js';

export const INBOX_SIZE = 20;
const ID = /^[a-z0-9]{6,12}-[\w-]{6,40}$/;
const KEY = /^[0-9a-f-]{36}$/;

const id = (value) => (ID.test(value ?? '') ? value : null);

export function inboxRequest(url) {
    const filter = url.searchParams.get('filter');
    return { filter: FILTERS.includes(filter) ? filter : null, dates: filter === 'dates', before: id(url.searchParams.get('before')) };
}

// { read } la marca como leída o sin leer; { hidden: false, read } deshace un borrado y la deja como estaba.
export function changeRequest(body) {
    if (typeof body.read !== 'boolean') throw badRequest('Indica si la notificación ya se leyó.', { field: 'read' });
    return { read: body.read, restore: body.hidden === false };
}

export function readAllRequest(body) {
    const until = id(body.until);
    if (!until) throw badRequest('Falta saber hasta qué notificación marcar.', { field: 'until' });
    return until;
}

// Adónde lleva la notificación. Se elige de una lista: nadie escribe una dirección, así que nunca sale del sitio.
const LINKS = {
    none: () => null,
    courses: () => './campus.html#cursos',
    course: (course) => `./campus.html#catalogo/${course}`,
    catalog: () => './campus.html#catalogo',
    certificates: () => './campus.html#certificados',
    credits: () => './campus.html#creditos',
    profile: () => './campus.html#perfil',
    blog: () => './blog.html'
};
export const LINK_KEYS = Object.keys(LINKS);

const lines = (value, options) => text(String(value ?? '').replace(/\r\n?/g, '\n'), options);

// Día y hora de Costa Rica de lo que se anuncia (una sesión en vivo, una entrega): sale en el calendario del campus.
function eventRequest(body) {
    const event_on = isoDate(body.event_on, { field: 'event_on' })?.slice(0, 10) ?? null;
    const event_time = text(body.event_time, { field: 'event_time', max: 5 }) || null;
    if (event_on && event_on < schoolToday()) throw badRequest('Esa fecha ya pasó.', { field: 'event_on' });
    if (event_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event_time)) throw badRequest('Escribe la hora como 18:30.', { field: 'event_time' });
    if (event_time && !event_on) throw badRequest('Elige también el día.', { field: 'event_on' });
    return { event_on, event_time };
}

// A qué parte del curso va: null = a todos sus estudiantes. Los días solo cuentan para «avanzando» y «se detuvo».
function segmentRequest(audience, read) {
    const segment = audience === 'course' && read('segment') ? oneOf(read('segment'), SEGMENTS, { field: 'segment' }) : null;
    return { segment, idle_days: segment && usesDays(segment) ? Number(oneOf(String(read('days') || 14), IDLE_DAYS.map(String), { field: 'days' })) : null };
}

// Cuándo sale: null = ahora. La respuesta a un mensaje nunca se programa.
export function sendAtRequest(body, data) {
    if (body.when !== 'later' || data.feedback) return null;
    const moment = dateRequest(body);
    if (data.event_on && data.event_on < schoolDay(moment)) throw badRequest('El aviso saldría después de la fecha que anuncia. Elige un día antes.', { field: 'publish_on' });
    return moment;
}
const dateRequest = (body) => scheduled(() => scheduleMoment(body.publish_on, body.publish_time, { ahead: NOTICE_AHEAD }));

// `key`: la pone el formulario al abrirse, para que un doble clic no la envíe dos veces. Con `feedback`, la persona la
// pone el servidor (ver NotificationService).
export function noticeRequest(body) {
    const feedback = optionalText(body.feedback, { field: 'feedback', max: 60 });
    const audience = feedback ? 'user' : oneOf(body.audience, AUDIENCES, { field: 'audience' });
    const course = audience === 'course' || body.link === 'course' ? slug(body.course, { field: 'course' }) : null;
    if (!KEY.test(body.key ?? '')) throw badRequest('Vuelve a abrir el formulario e inténtalo de nuevo.', { field: 'key' });
    // Basta con un idioma: quien tiene el sitio en el otro recibe ese mismo texto.
    const title = bilingual(body, 'title', { min: 3, max: 120, required: true, read: (value, options) => text(value, options).replace(/\s+/g, ' ') });
    const message = bilingual(body, 'body', { min: 3, max: 1000, required: true, read: lines });
    return {
        key: body.key, feedback, audience, course, ...segmentRequest(audience, (name) => body[name]),
        kind: feedback ? 'answer' : oneOf(body.kind, TEAM_KINDS.filter((kind) => kind !== 'answer'), { field: 'kind', fallback: 'notice' }),
        email: audience === 'user' && !feedback ? email(body.email) : null,
        ...title, ...message,
        ...eventRequest(body),
        link: LINKS[oneOf(body.link, LINK_KEYS, { field: 'link', fallback: 'none' })](course),
        done: bool(body.done)
    };
}

// `origin`: mine (las que envié), others (las del resto del equipo), automatic (avisos del sitio) o all. Sin él, las del equipo.
export function historyRequest(url, user) {
    const get = (name) => url.searchParams.get(name);
    return {
        q: (get('q') ?? '').trim().slice(0, 120),
        team: get('origin') === 'all' ? null : get('origin') !== 'automatic',
        author: get('origin') === 'mine' ? user.id : null,
        notAuthor: get('origin') === 'others' ? user.id : null,
        audience: AUDIENCES.includes(get('audience')) ? get('audience') : null,
        withdrawn: { active: false, withdrawn: true }[get('status')] ?? null
    };
}

export const audienceRequest = (url) => ({
    audience: oneOf(url.searchParams.get('audience'), ['all', 'course'], { field: 'audience' }),
    ...segmentRequest(url.searchParams.get('audience'), (name) => url.searchParams.get(name)),
    course: url.searchParams.get('audience') === 'course' ? slug(url.searchParams.get('course'), { field: 'course' }) : null,
    kind: url.searchParams.get('kind') === 'news' ? 'news' : 'notice'
});
