// Modelo del boletín del blog y de los programas pedidos (sección «Interesados»).
import { request, id } from './api.js';

export const Newsletter = {
    // { subscribers, syllabus }: los 5 000 más recientes de cada lista.
    list: () => request('GET', '/api/admin/subscribers'),
    // { issues, auto, ready, remaining }: lo enviado, si los artículos nuevos se avisan solos y si este servidor puede enviar.
    overview: () => request('GET', '/api/admin/newsletter'),
    // `key`: la misma en cada intento, para que un doble clic no lo envíe dos veces. Pregunta antes de enviar.
    send: (values) => request('POST', '/api/admin/newsletter', values),
    cancel: (issueId) => request('DELETE', `/api/admin/newsletter/${id(issueId)}`),
    setAuto: (enabled) => request('PUT', '/api/admin/newsletter/auto', { enabled }),
    setStatus: (subscriberId, status) => request('PUT', `/api/admin/subscribers/${id(subscriberId)}`, { status }),
    remove: (subscriberId) => request('DELETE', `/api/admin/subscribers/${id(subscriberId)}`),
    removeSyllabus: (requestId) => request('DELETE', `/api/admin/syllabus/${id(requestId)}`)
};
