// Modelo del trabajo en equipo: tareas, agenda, notas y lo que se pasa a la administración.
import { request, id, query, paged } from './api.js';

export const Desk = {
    // Lo mío para el inicio: { tasks, open, late, returned, week, waiting (solo la administración) }.
    get: () => request('GET', '/api/admin/desk'),
    agenda: ({ from, to }) => request('GET', `/api/admin/agenda${query({ from, to })}`)
};

export const Tasks = {
    // `view`: mine, all o done. Trae también `team` (nombres), `counts` y `today`.
    list: ({ view = 'mine', page = 1 } = {}) => paged((number) => request('GET', `/api/admin/tasks${query({ view, page: number })}`), page),
    save: async (task, data) => (await (task ? request('PUT', `/api/admin/tasks/${id(task.id)}`, { ...data, updated_at: task.updated_at }) : request('POST', '/api/admin/tasks', data))).task,
    finish: async (taskId, done) => (await request('PUT', `/api/admin/tasks/${id(taskId)}/done`, { done })).task,
    remove: (taskId) => request('DELETE', `/api/admin/tasks/${id(taskId)}`)
};

// `type`: feedback, chat, course o post. Las tres devuelven { notes, tasks, handoff } de eso.
export const Notes = {
    of: (type, target) => request('GET', `/api/admin/notes${query({ type, id: target })}`),
    add: (type, target, body) => request('POST', '/api/admin/notes', { type, id: target, body }),
    remove: (noteId) => request('DELETE', `/api/admin/notes/${id(noteId)}`)
};

const HANDOFF = { feedback: (target) => `/api/admin/feedback/${id(target)}/escalation`, chat: (target) => `/api/admin/chats/${id(target)}/escalation` };
export const Handoffs = {
    // Pasarlo a la administración con su motivo, y retomarlo o devolverlo (`done`: además, dejar el mensaje resuelto).
    pass: (type, target, { reason, note }) => request('PUT', HANDOFF[type](target), { escalated: true, reason, note }),
    settle: (type, target, { answer = '', done = false } = {}) => request('PUT', HANDOFF[type](target), { escalated: false, answer, done }),
    seen: (handoffId) => request('PUT', `/api/admin/handoffs/${id(handoffId)}/seen`)
};
