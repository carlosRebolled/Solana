// Modelo del sitio: cifras del inicio, mensajes, ajustes y registro de cambios.
import { request, id, query } from './api.js';
import { environment } from '../../js/environment.js';

export const Stats = {
    get: () => request('GET', '/api/admin/stats')
};

export const Feedback = {
    // status vacío = todos.
    list: ({ status = '', page = 1 } = {}) => request('GET', `/api/admin/feedback${query({ status, page })}`),
    countNew: async () => (await request('GET', `/api/admin/feedback${query({ status: 'new' })}`)).total,
    update: (feedbackId, data) => request('PUT', `/api/admin/feedback/${id(feedbackId)}`, data),
    remove: (feedbackId) => request('DELETE', `/api/admin/feedback/${id(feedbackId)}`)
};

export const Settings = {
    get: () => request('GET', '/api/admin/settings'),
    save: (key, value) => request('PUT', `/api/admin/settings/${id(key)}`, { value })
};

export const Audit = {
    page: (page) => request('GET', `/api/admin/audit${query({ page })}`)
};

// Las exportaciones son enlaces de descarga directa. En la demostración el archivo se arma aquí mismo.
export async function exportUrl(kind) {
    if (environment.backend) return `/api/admin/export/${kind}`;
    const { demoCsv } = await import('./demo/server.js');
    return demoCsv(kind);
}
