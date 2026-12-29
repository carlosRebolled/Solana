// Modelo de organizaciones (campamentos): su plan, su equipo y la invitación a quien la dirige.
import { request, id } from './api.js';

export const Organizations = {
    all: async () => (await request('GET', '/api/admin/organizations')).organizations,
    find: (organizationId) => request('GET', `/api/admin/organizations/${id(organizationId)}`),
    // `before`: lo que mostraba el formulario. Si otra persona lo cambió mientras tanto, el servidor avisa y no guarda encima.
    save: (organization, data) => (organization ? request('PUT', `/api/admin/organizations/${id(organization.id)}`, { ...data, before: organization }) : request('POST', '/api/admin/organizations', data)),
    inviteDirector: (organizationId, email) => request('POST', `/api/admin/organizations/${id(organizationId)}/directors`, { email }),
    remove: (organizationId) => request('DELETE', `/api/admin/organizations/${id(organizationId)}`)
};
