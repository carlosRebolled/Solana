// Modelo de la sesión del panel y de las personas.
import { request, id, query, paged } from './api.js';
import { used } from '../core/filters.js';

export const Auth = {
    // Solo en la versión de demostración: entrar con una de las cuentas de ejemplo (admin o editor).
    async demo(role) {
        const { startSession } = await import('./demo/server.js');
        startSession(role);
    },
    me: () => request('GET', '/api/admin/me', undefined, { anyone: true }),
    login: (data) => request('POST', '/api/auth/login', data),
    logout: () => request('POST', '/api/auth/logout')
};

// Estudiantes de un curso. Sin el permiso de personas solo llegan los totales.
export const Students = {
    list: (courseId, { page, ...filters }) => paged((number) => request('GET', `/api/admin/courses/${id(courseId)}/students${query({ ...used(filters), page: number })}`), page)
};

export const Users = {
    // Los filtros están en userListRequest (server/src/requests/lists.js).
    search: ({ page, ...filters }) => paged((number) => request('GET', `/api/admin/users${query({ ...used(filters), page: number })}`), page),
    find: (userId) => request('GET', `/api/admin/users/${id(userId)}`),
    create: (data) => request('POST', '/api/admin/users', data),
    update: (userId, data) => request('PUT', `/api/admin/users/${id(userId)}`, data),
    remove: (userId) => request('DELETE', `/api/admin/users/${id(userId)}`),
    grant: (userId, data) => request('POST', `/api/admin/users/${id(userId)}/enrollments`, data),
    revoke: (userId, courseId) => request('DELETE', `/api/admin/users/${id(userId)}/enrollments/${id(courseId)}`),
    revokeSessions: (userId) => request('POST', `/api/admin/users/${id(userId)}/sessions/revoke`),
    resetLink: (userId) => request('POST', `/api/admin/users/${id(userId)}/reset-link`),
    setPassword: (userId, password) => request('PUT', `/api/admin/users/${id(userId)}/password`, { password }),
    addNote: (userId, body) => request('POST', `/api/admin/users/${id(userId)}/notes`, { body }),
    removeNote: (userId, note) => request('DELETE', `/api/admin/users/${id(userId)}/notes/${id(note)}`),
    adjustCredits: (userId, data) => request('POST', `/api/admin/users/${id(userId)}/credits`, data)
};
