// Modelo del sitio: cifras del inicio, mensajes, ajustes y registro de cambios.
import { request, id, query, paged } from './api.js';
import { environment } from '../../js/environment.js';

export const Stats = {
    get: () => request('GET', '/api/admin/stats')
};

export const Feedback = {
    // Sin status ni topic, todos.
    list: ({ status = '', topic = '', page = 1 } = {}) => paged((number) => request('GET', `/api/admin/feedback${query({ status, topic, page: number })}`), page),
    countNew: async () => (await request('GET', `/api/admin/feedback${query({ status: 'new' })}`)).total,
    update: (feedbackId, data) => request('PUT', `/api/admin/feedback/${id(feedbackId)}`, data),
    remove: (feedbackId) => request('DELETE', `/api/admin/feedback/${id(feedbackId)}`)
};

// Correos escritos en el panel. `list` trae también el estado del servicio (`status`).
export const Mails = {
    list: ({ q = '', page = 1 } = {}) => paged((number) => request('GET', `/api/admin/mails${query({ q, page: number })}`), page),
    send: (data) => request('POST', '/api/admin/mails', data),
    remove: (mailId) => request('DELETE', `/api/admin/mails/${id(mailId)}`)
};

export const Settings = {
    get: () => request('GET', '/api/admin/settings'),
    save: (key, value) => request('PUT', `/api/admin/settings/${id(key)}`, { value })
};

export const Audit = {
    page: ({ page = 1, q = '', area = '' } = {}) => request('GET', `/api/admin/audit${query({ page, q, area })}`)
};

// Las exportaciones son enlaces de descarga directa. En la demostración el archivo se arma aquí mismo.
export async function exportUrl(kind) {
    if (environment.backend) return `/api/admin/export/${kind}`;
    const { demoCsv } = await import('./demo/server.js');
    return demoCsv(kind);
}
