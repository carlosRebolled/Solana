// Modelo de interesados («Avísame» de los cursos Próximamente).
import { request, id } from './api.js';

export const Leads = {
    all: async () => (await request('GET', '/api/admin/leads')).leads,
    // Marca (o quita la marca) de que ya se le escribió para avisarle que el curso está disponible.
    setNotified: (leadId, notified) => request('PUT', `/api/admin/leads/${id(leadId)}`, { notified }),
    remove: (leadId) => request('DELETE', `/api/admin/leads/${id(leadId)}`)
};
