// Filtros de las listas del panel, leídos de la dirección. Un valor que no existe se ignora, no da error: una dirección
// vieja o escrita a mano muestra la lista sin ese filtro.
import { ORDER_STATUSES } from '../models/Order.js';
import { USER_ROLES, USER_STATUSES } from '../models/User.js';
import { unusedSince } from '../../../site/js/access-period.js';
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, PRIVACY_TOPIC, ORGANIZATIONS_TOPIC } from '../models/Feedback.js';
import { POST_TOPICS } from '../models/Post.js';
import { REVIEW_VIEWS } from '../models/CourseReview.js';
import { badRequest } from '../lib/http.js';

const DAY = 864e5;
const read = (url, name, max = 120) => (url.searchParams.get(name) ?? '').trim().slice(0, max);
const choice = (url, name, values, fallback = null) => (values.includes(read(url, name)) ? read(url, name) : fallback);
const code = (url, name) => (/^[A-Za-z0-9_-]{1,80}$/.test(read(url, name)) ? read(url, name) : null);
const flag = (url, name) => read(url, name) === '1';

// El día debe existir: el 31 de febrero se ignora, no se corre a marzo.
function date(url, name) {
    const value = read(url, name);
    const start = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T06:00:00Z`) : null;
    return start && !Number.isNaN(start.getTime()) && start.toISOString().slice(0, 10) === value ? value : null;
}

// Días de Costa Rica (UTC−6 todo el año). «Hasta» incluye ese día. Si vienen al revés, se cambian.
export function dayRange(url) {
    let [from, to] = [date(url, 'from'), date(url, 'to')];
    if (from && to && from > to) [from, to] = [to, from];
    return { from, to, fromIso: from && `${from}T06:00:00.000Z`, beforeIso: to && new Date(Date.parse(`${to}T06:00:00Z`) + DAY).toISOString() };
}

// Periodo de las cifras del Resumen: 7, 30 o 90 días. Cualquier otra cosa vale 30, como antes.
export const PERIODS = [7, 30, 90];
export const periodRequest = (url) => PERIODS.find((days) => String(days) === read(url, 'days')) ?? 30;

const daysAgo = (days, now) => new Date(now.getTime() - days * DAY).toISOString();

// Estados que no están guardados como tales: PayPal todavía revisa el cobro, devolución de una parte y pago sin terminar.
export const ORDER_FILTERS = [...ORDER_STATUSES, 'review', 'partial', 'unfinished'];
export const ORDER_PROVIDERS = ['paypal', 'manual', 'free', 'demo'];

export const orderListRequest = (url) => ({
    q: read(url, 'q'), status: choice(url, 'status', ORDER_FILTERS), provider: choice(url, 'provider', ORDER_PROVIDERS), course: code(url, 'course'), coupon: code(url, 'coupon')?.toUpperCase() ?? null,
    note: flag(url, 'note'), date: choice(url, 'date', ['created', 'paid', 'refunded'], 'created'), ...dayRange(url), sort: choice(url, 'sort', ['recent', 'oldest', 'total'], 'recent')
});

// `team`: quienes trabajan en el panel. `course`: su identificador, o «none» para quien no tiene ninguno. `access`: días
// sin entrar, o «never».
export function userListRequest(url, now = new Date()) {
    const access = choice(url, 'access', ['never', 'unused', '30', '90']);
    return {
        q: read(url, 'q'), role: choice(url, 'role', [...USER_ROLES, 'team']), status: choice(url, 'status', USER_STATUSES), course: code(url, 'course'), access,
        seenBefore: access === 'unused' ? unusedSince(now) : access && access !== 'never' ? daysAgo(Number(access), now) : null, country: /^[A-Z]{2}$/.test(read(url, 'country')) ? read(url, 'country') : null,
        marketing: flag(url, 'marketing'), ...dayRange(url), sort: choice(url, 'sort', ['recent', 'name', 'seen', 'spent', 'courses'], 'recent')
    };
}

export const leadListRequest = (url) => ({
    q: read(url, 'q'), course: code(url, 'course'), status: choice(url, 'status', ['pending', 'notified', 'enrolled']), language: choice(url, 'language', ['es', 'en']), marketing: flag(url, 'marketing')
});

// Opiniones de cursos: por revisar, publicadas, retiradas o sin permiso para publicarse.
export const reviewListRequest = (url) => ({ q: read(url, 'q'), view: choice(url, 'view', REVIEW_VIEWS), course: code(url, 'course') });

export const mailListRequest = (url) => ({ q: read(url, 'q'), type: choice(url, 'type', ['reply', 'other']), sender: code(url, 'sender'), ...dayRange(url) });

// `area`: con qué empieza la acción, una o varias separadas por comas («course,lesson»).
export function auditListRequest(url) {
    const area = read(url, 'area');
    return { q: read(url, 'q'), areas: /^[a-z]+(,[a-z]+){0,9}$/.test(area) ? area.split(',') : [], user: code(url, 'user'), ...dayRange(url) };
}

// `open`: nuevos y leídos («Por atender»). `escalated`: los que esperan a la administración.
export const feedbackListRequest = (url) => ({
    q: read(url, 'q'), status: choice(url, 'status', [...FEEDBACK_STATUSES, 'open']), topic: choice(url, 'topic', [PRIVACY_TOPIC, ORGANIZATIONS_TOPIC]), kind: choice(url, 'kind', FEEDBACK_KINDS), answered: choice(url, 'answered', ['yes', 'no']), escalated: flag(url, 'escalated'), id: code(url, 'id')
});

export const STUDENT_STATES = ['not_started', 'active', 'stalled', 'finished'];
// `since`: desde cuándo cuenta como «avanzando»; quien no completa una clase desde antes, está detenido.
export function studentListRequest(url, now = new Date()) {
    const days = Number(choice(url, 'days', ['7', '14', '30'], '14'));
    return { course: code(url, 'course'), q: read(url, 'q'), state: choice(url, 'state', STUDENT_STATES), days, since: daysAgo(days, now), sort: choice(url, 'sort', ['recent', 'name', 'progress', 'last'], 'recent') };
}

// Becas de un convenio, para su descarga.
export const scholarshipListRequest = (url) => ({ agreement: code(url, 'agreement') });

// Boletín y programas pedidos, para su descarga.
export const subscriberListRequest = (url) => ({ q: read(url, 'q'), status: choice(url, 'status', ['active', 'left']), interest: choice(url, 'interest', POST_TOPICS) });
export const syllabusListRequest = (url) => ({ q: read(url, 'q'), course: code(url, 'course') });

// Marcar a varios interesados a la vez: de 1 a 200 números distintos.
export function leadsUpdateRequest(body) {
    const { ids, notified } = body;
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((id) => Number.isInteger(id) && id > 0)) throw badRequest('Marca de 1 a 200 personas de la lista.', { field: 'ids' });
    if (typeof notified !== 'boolean') throw badRequest('Indica si ya se avisó a estas personas.', { field: 'notified' });
    return { ids: [...new Set(ids)], notified };
}

// Lo que se anota en el registro al descargar: solo los filtros que se usaron.
const COMPUTED = ['fromIso', 'beforeIso', 'seenBefore', 'since'];
const DEFAULTS = { sort: 'recent', date: 'created' };
export const usedFilters = (filters) => Object.fromEntries(Object.entries(filters).filter(([key, value]) => value && value !== DEFAULTS[key] && !COMPUTED.includes(key) && !(Array.isArray(value) && !value.length)));
