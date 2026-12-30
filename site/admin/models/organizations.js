// Modelo de organizaciones (campamentos): su plan, su equipo y la invitación a quien la dirige.
import { request, id } from './api.js';

// Instituciones interesadas: { prospects, waiting (mensajes sin seguimiento), team }.
export const Prospects = {
    all: () => request('GET', '/api/admin/prospects'),
    save: (prospect, data) => (prospect?.id ? request('PUT', `/api/admin/prospects/${id(prospect.id)}`, { ...data, updated_at: prospect.updated_at }) : request('POST', '/api/admin/prospects', data)),
    remove: (prospectId) => request('DELETE', `/api/admin/prospects/${id(prospectId)}`)
};

export const Organizations = {
    all: async () => (await request('GET', '/api/admin/organizations')).organizations,
    find: (organizationId) => request('GET', `/api/admin/organizations/${id(organizationId)}`),
    // `before`: lo que mostraba el formulario. Si otra persona lo cambió mientras tanto, el servidor avisa y no guarda encima.
    save: (organization, data) => (organization ? request('PUT', `/api/admin/organizations/${id(organization.id)}`, { ...data, before: organization }) : request('POST', '/api/admin/organizations', data)),
    inviteDirector: (organizationId, email) => request('POST', `/api/admin/organizations/${id(organizationId)}/directors`, { email }),
    advice: (organizationId) => request('GET', `/api/admin/organizations/${id(organizationId)}/cases`),
    reply: (organizationId, caseId, data) => request('POST', `/api/admin/organizations/${id(organizationId)}/cases/${id(caseId)}/messages`, data),
    setSupport: (organizationId, minutes) => request('PUT', `/api/admin/organizations/${id(organizationId)}/support`, { minutes }),
    consents: async (organizationId) => (await request('GET', `/api/admin/organizations/${id(organizationId)}/consents`)).consents,
    reviewConsent: (organizationId, consentId, data) => request('PUT', `/api/admin/organizations/${id(organizationId)}/consents/${id(consentId)}`, data),
    sendConsent: (organizationId, consentId) => request('POST', `/api/admin/organizations/${id(organizationId)}/consents/${id(consentId)}/send`, {}),
    business: () => request('GET', '/api/admin/organizations/business'),
    follow: async (organizationId) => (await request('GET', `/api/admin/organizations/${id(organizationId)}/pilot`)).pilot,
    markStep: (organizationId, step, done) => request('PUT', `/api/admin/organizations/${id(organizationId)}/pilot`, { step, done }),
    recordPayment: (organizationId, data) => request('POST', `/api/admin/organizations/${id(organizationId)}/payments`, data),
    voidPayment: (organizationId, payment) => request('DELETE', `/api/admin/organizations/${id(organizationId)}/payments/${id(payment)}`),
    remove: (organizationId) => request('DELETE', `/api/admin/organizations/${id(organizationId)}`)
};
