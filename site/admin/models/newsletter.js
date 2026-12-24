// Modelo del boletín del blog y de los programas pedidos (sección «Interesados»).
import { request, id } from './api.js';

export const Newsletter = {
    // { subscribers, syllabus }: los 5 000 más recientes de cada lista.
    list: () => request('GET', '/api/admin/subscribers'),
    setStatus: (subscriberId, status) => request('PUT', `/api/admin/subscribers/${id(subscriberId)}`, { status }),
    remove: (subscriberId) => request('DELETE', `/api/admin/subscribers/${id(subscriberId)}`),
    removeSyllabus: (requestId) => request('DELETE', `/api/admin/syllabus/${id(requestId)}`)
};
