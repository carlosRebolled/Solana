// Modelo del sitio: cifras del inicio, mensajes, ajustes y registro de cambios.
import { request, id, query, paged } from './api.js';
import { used } from '../core/filters.js';
import { environment } from '../../js/environment.js';

export const Stats = {
    get: () => request('GET', '/api/admin/stats')
};

export const Feedback = {
    // Filtros: status (new, read, resolved u open), topic, kind, answered (yes o no), escalated ('1') y q. Trae también `counts`.
    list: ({ page = 1, ...filters } = {}) => paged((number) => request('GET', `/api/admin/feedback${query({ ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), page: number })}`), page),
    counts: async () => (await request('GET', `/api/admin/feedback${query({ status: 'new' })}`)).counts,
    // «Pasar a la administración» o quitarlo de ahí.
    escalate: (feedbackId, escalated) => request('PUT', `/api/admin/feedback/${id(feedbackId)}/escalation`, { escalated }),
    update: (feedbackId, data) => request('PUT', `/api/admin/feedback/${id(feedbackId)}`, data),
    remove: (feedbackId) => request('DELETE', `/api/admin/feedback/${id(feedbackId)}`)
};

// Correos escritos en el panel. `list` trae también el estado del servicio (`status`).
export const Mails = {
    list: ({ page = 1, ...filters } = {}) => paged((number) => request('GET', `/api/admin/mails${query({ ...used(filters), page: number })}`), page),
    status: async () => (await request('GET', '/api/admin/mails?only=status')).status,
    send: (data) => request('POST', '/api/admin/mails', data),
    remove: (mailId) => request('DELETE', `/api/admin/mails/${id(mailId)}`)
};

export const Settings = {
    get: () => request('GET', '/api/admin/settings'),
    // `before`: el valor que mostraba el formulario (los textos no lo mandan: ya parten de lo último guardado).
    save: (key, value, before) => request('PUT', `/api/admin/settings/${id(key)}`, { value, before })
};

export const Audit = {
    page: ({ page = 1, ...filters } = {}) => paged((number) => request('GET', `/api/admin/audit${query({ ...used(filters), page: number })}`), page)
};

// Las exportaciones son enlaces de descarga directa, con los mismos filtros que la lista. En la demostración el archivo se
// arma aquí mismo.
export async function exportUrl(kind, filters = {}) {
    if (environment.backend) return `/api/admin/export/${kind}${Object.keys(used(filters)).length ? query(used(filters)) : ''}`;
    const { demoCsv } = await import('./demo/server.js');
    return demoCsv(kind, used(filters));
}
