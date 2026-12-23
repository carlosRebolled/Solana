// Modelo de interesados («Avísame» de los cursos Próximamente).
import { request, id } from './api.js';

export const Leads = {
    // { leads, total }: la lista trae los 5 000 más recientes.
    list: () => request('GET', '/api/admin/leads'),
    // Varios a la vez, de 200 en 200 (el máximo que recibe el servidor). Devuelve cuántos cambiaron.
    async setManyNotified(ids, notified) {
        let changed = 0;
        for (let from = 0; from < ids.length; from += 200) changed += (await request('PUT', '/api/admin/leads', { ids: ids.slice(from, from + 200), notified })).changed;
        return changed;
    },
    // Marca (o quita la marca) de que ya se le escribió para avisarle que el curso está disponible.
    setNotified: (leadId, notified) => request('PUT', `/api/admin/leads/${id(leadId)}`, { notified }),
    remove: (leadId) => request('DELETE', `/api/admin/leads/${id(leadId)}`)
};
