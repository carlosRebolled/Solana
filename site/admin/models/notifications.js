// Modelo de las notificaciones que el equipo envía a la bandeja del campus.
import { request, id, query, paged } from './api.js';

const path = (noticeId, rest = '') => `/api/admin/notifications/${id(noticeId)}${rest}`;

export const Notices = {
    // `origin`: mine, others, automatic o all. `status`: active o withdrawn.
    list: ({ origin = 'all', q = '', audience = '', status = '', page = 1 } = {}) => paged((number) => request('GET', `/api/admin/notifications${query({ origin, q, audience, status, page: number })}`), page),
    // Con el permiso de personas trae también quién la recibió, por páginas.
    find: (noticeId, page = 1) => request('GET', path(noticeId, query({ page }))),
    // A cuántas personas les llegaría: todas, las de un curso o una parte de él. `skipped`: a las que ya se les recordó esta semana.
    audience: ({ audience, course = '', kind, segment = '', days = '' }) => request('GET', `/api/admin/notifications/audience${query({ audience, course, kind, segment, days })}`),
    // `ask({ people })`: la pregunta antes de enviarla a un grupo. Devuelve { id, people } y, si espera su fecha, `send_at`.
    send: (data, ask) => request('POST', '/api/admin/notifications', data, { ask }),
    withdraw: (noticeId) => request('DELETE', path(noticeId)),
    // Las que esperan su fecha.
    scheduled: async () => (await request('GET', '/api/admin/notifications/scheduled')).scheduled,
    reschedule: (noticeId, date) => request('PUT', `/api/admin/notifications/scheduled/${id(noticeId)}`, date),
    cancel: (noticeId) => request('DELETE', `/api/admin/notifications/scheduled/${id(noticeId)}`)
};
