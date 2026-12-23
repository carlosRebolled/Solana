// Modelo de las notificaciones que el equipo envía a la bandeja del campus.
import { request, id, query, paged } from './api.js';

const path = (noticeId, rest = '') => `/api/admin/notifications/${id(noticeId)}${rest}`;

export const Notices = {
    // `origin`: mine, others, automatic o all. `status`: active o withdrawn.
    list: ({ origin = 'all', q = '', audience = '', status = '', page = 1 } = {}) => paged((number) => request('GET', `/api/admin/notifications${query({ origin, q, audience, status, page: number })}`), page),
    // Con el permiso de personas trae también quién la recibió, por páginas.
    find: (noticeId, page = 1) => request('GET', path(noticeId, query({ page }))),
    // A cuántas personas les llegaría: todas o las de un curso.
    audience: async ({ audience, course = '', kind }) => (await request('GET', `/api/admin/notifications/audience${query({ audience, course, kind })}`)).people,
    // `ask({ people })`: la pregunta antes de enviarla a un grupo. Devuelve { id, people }.
    send: (data, ask) => request('POST', '/api/admin/notifications', data, { ask }),
    withdraw: (noticeId) => request('DELETE', path(noticeId))
};
