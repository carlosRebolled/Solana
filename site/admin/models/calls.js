// Modelo de las llamadas con estudiantes y del horario en que se atienden.
import { request, id, query } from './api.js';
import { environment } from '../../js/environment.js';

const PATH = '/api/admin/calls';
export const Calls = {
    list: ({ view, q, page }) => request('GET', `${PATH}${query({ view, q, page })}`),
    counts: async () => (await request('GET', `${PATH}?only=counts`)).counts,
    find: (callId) => request('GET', `${PATH}${query({ id: callId })}`),
    // La que tiene pendiente quien habla en esa conversación, o null.
    ofChat: async (chat) => { const { calls, team } = await request('GET', `${PATH}${query({ chat })}`); return { call: calls[0] ?? null, team }; },
    propose: (data) => request('POST', PATH, data),
    // `action`: confirm, propose, cancel, done o missed. Lleva la fecha con que se dibujó: si alguien la cambió, se avisa.
    change: (call, action, data = {}) => request('PUT', `${PATH}/${id(call.id)}`, { ...data, action, updated_at: call.updatedAt }),
    hours: () => request('GET', `${PATH}/hours`),
    saveHours: (hours, updatedAt) => request('PUT', `${PATH}/hours`, { hours, updated_at: updatedAt }),
    // En la demostración, el campus abierto en otra pestaña pide llamadas en este mismo navegador. Se carga solo ahí.
    onOtherTab: (listener) => { if (!environment.backend) import('../../js/demo-calls.js').then(({ onDemoCalls }) => onDemoCalls(listener), () => { /* se verá al recargar */ }); }
};
