// Modelo de la sesión del panel y de las personas.
import { request, id, query, paged } from './api.js';

export const Auth = {
    // Solo en la versión de demostración: entrar con una de las cuentas de ejemplo (admin o editor).
    async demo(role) {
        const { startSession } = await import('./demo/server.js');
        startSession(role);
    },
    me: () => request('GET', '/api/admin/me'),
    login: (data) => request('POST', '/api/auth/login', data),
    logout: () => request('POST', '/api/auth/logout')
};

export const Users = {
    search: ({ q, role, page }) => paged((number) => request('GET', `/api/admin/users${query({ q, role, page: number })}`), page),
    find: (userId) => request('GET', `/api/admin/users/${id(userId)}`),
    create: (data) => request('POST', '/api/admin/users', data),
    update: (userId, data) => request('PUT', `/api/admin/users/${id(userId)}`, data),
    remove: (userId) => request('DELETE', `/api/admin/users/${id(userId)}`),
    grant: (userId, data) => request('POST', `/api/admin/users/${id(userId)}/enrollments`, data),
    revoke: (userId, courseId) => request('DELETE', `/api/admin/users/${id(userId)}/enrollments/${id(courseId)}`),
    revokeSessions: (userId) => request('POST', `/api/admin/users/${id(userId)}/sessions/revoke`),
    resetLink: (userId) => request('POST', `/api/admin/users/${id(userId)}/reset-link`),
    adjustCredits: (userId, data) => request('POST', `/api/admin/users/${id(userId)}/credits`, data)
};
