// Modelo del sitio: cifras del inicio, mensajes, ajustes y registro de cambios.
import { request, id, query, paged } from './api.js';
import { used } from '../core/filters.js';
import { environment } from '../../js/environment.js';
import { lang } from '../core/language.js';

export const Stats = {
    // `days`: 7, 30 o 90. Las cifras de ese periodo traen también las del anterior.
    get: (days = 30) => request('GET', `/api/admin/stats${query({ days })}`)
};

export const Feedback = {
    // Filtros: status (new, read, resolved u open), topic, kind, answered (yes o no), escalated ('1') y q. Trae también `counts`.
    list: ({ page = 1, ...filters } = {}) => paged((number) => request('GET', `/api/admin/feedback${query({ ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), page: number })}`), page),
    counts: async () => (await request('GET', `/api/admin/feedback${query({ status: 'new' })}`)).counts,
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

// Lo mismo que el CSV, en columnas con su tipo y filas, para armar el Excel en el navegador (ver core/download.js).
export const exportTable = (kind, filters = {}) => request('GET', `/api/admin/export/${id(kind)}${query({ ...used(filters), lang: lang(), format: 'rows' })}`);

// Las exportaciones son enlaces de descarga directa, con los mismos filtros que la lista y en el idioma del panel (`lang`). En
// la demostración el archivo se arma aquí mismo, en ese mismo idioma.
export async function exportUrl(kind, filters = {}) {
    if (environment.backend) return `/api/admin/export/${kind}${query({ ...used(filters), lang: lang() })}`;
    const { demoCsv } = await import('./demo/server.js');
    return demoCsv(kind, used(filters));
}
