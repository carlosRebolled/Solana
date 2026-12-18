// Modelo de interesados («Avísame» de los cursos Próximamente).
import { request, id } from './api.js';

export const Leads = {
    all: async () => (await request('GET', '/api/admin/leads')).leads,
    remove: (leadId) => request('DELETE', `/api/admin/leads/${id(leadId)}`)
};
