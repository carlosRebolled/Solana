// Validación del trabajo en equipo: tareas, agenda, notas y lo que se pasa a la administración.
import { badRequest } from '../lib/http.js';
import { bool, isoDate, oneOf, optionalText, text } from '../lib/validate.js';
import { LINK_TYPES, TASK_VIEWS } from '../models/TeamTask.js';
import { NOTE_TYPES } from '../models/TeamNote.js';
import { HANDOFF_REASONS } from '../models/TeamHandoff.js';

const lines = (value) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : value);
const day = (value, field) => isoDate(value, { field })?.slice(0, 10) ?? null;

export const taskViewRequest = (url) => (TASK_VIEWS.includes(url.searchParams.get('view')) ? url.searchParams.get('view') : 'mine');

// `link`: { type, id } o nada. `assigned_to` vacío: cualquiera del equipo.
export function taskRequest(body) {
    const linked = body.link?.type || body.link?.id;
    return {
        title: text(body.title, { field: 'title', min: 2, max: 160, required: true }).replace(/\s+/g, ' '),
        detail: text(lines(body.detail), { field: 'detail', max: 2000 }),
        due_on: day(body.due_on, 'due_on'),
        assigned_to: optionalText(body.assigned_to, { field: 'assigned_to', max: 60 }) || null,
        link_type: linked ? oneOf(body.link.type, LINK_TYPES, { field: 'link' }) : null,
        link_id: linked ? text(body.link.id, { field: 'link', max: 80, required: true }) : null
    };
}
export const taskDoneRequest = (body) => bool(body.done);

// Días de la agenda: hasta 100 seguidos.
export function agendaRequest(url) {
    const [from, to] = ['from', 'to'].map((field) => day(text(url.searchParams.get(field), { field, required: true, max: 10 }), field));
    if (to < from || Date.parse(to) - Date.parse(from) > 100 * 864e5) throw badRequest('La agenda muestra hasta 100 días seguidos.', { field: 'to' });
    return { from, to };
}

export const noteTargetRequest = (source) => ({ type: oneOf(source.type, NOTE_TYPES, { field: 'type' }), id: text(source.id, { field: 'id', max: 80, required: true }) });
export function noteBody(value) {
    const note = lines(value);
    if (typeof note !== 'string' || !note.trim()) throw badRequest('Escribe la nota.', { field: 'note' });
    return text(note, { field: 'note', max: 1000, required: true });
}
export const noteRequest = (body) => { const note = noteBody(body.body); return { ...noteTargetRequest(body), body: note }; };

// Pasar a la administración ({ escalated: true, reason, note }) o dejar de esperarla ({ escalated: false, answer, done }).
export const handoffRequest = (body) => ({
    escalated: bool(body.escalated),
    reason: oneOf(body.reason, HANDOFF_REASONS, { field: 'reason', fallback: 'other' }),
    note: text(lines(body.note), { field: 'note', max: 300 }),
    answer: text(lines(body.answer), { field: 'answer', max: 300 }),
    done: bool(body.done)
});
