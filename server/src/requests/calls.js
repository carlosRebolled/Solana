// Validación de las llamadas con el equipo. Las reglas están en site/js/call-rules.js, que también usan las pantallas y la
// demostración; aquí se vuelven errores de la API.
import { HttpError, badRequest } from '../lib/http.js';
import { oneOf, optionalText, text, version } from '../lib/validate.js';
import { CallProblem, PROBLEMS, CHANNELS, TOPICS, cleanHours, cleanMessage, cleanOptions, cleanReason, cleanRequest } from '../../../site/js/call-rules.js';
import { CALL_VIEWS } from '../models/Call.js';

// Corre una regla y convierte lo que no se puede hacer en su error: { field, reason }.
export function rule(run) {
    try { return run(); } catch (error) {
        if (!(error instanceof CallProblem)) throw error;
        const [message, , field, status = 400] = PROBLEMS[error.code];
        throw new HttpError(status, status === 409 ? 'conflict' : 'bad_request', message, { ...(field ? { field } : {}), reason: error.code });
    }
}

export const callRequest = (body, hours, now) => rule(() => cleanRequest(body, hours, now));

// De quien estudia: aceptar una de las fechas propuestas ({ action: 'accept', start }) o cambiar la llamada.
export const ownChangeRequest = (body) => ({ action: oneOf(body.action, ['accept', 'change'], { field: 'action' }), version: version(body.updated_at) });

export function viewRequest(url) {
    const view = url.searchParams.get('view');
    return { view: CALL_VIEWS.includes(view) ? view : 'requests', q: (url.searchParams.get('q') ?? '').trim().slice(0, 120), only: url.searchParams.get('only') === 'counts', id: url.searchParams.get('id')?.slice(0, 60) || null, chat: url.searchParams.get('chat')?.slice(0, 60) || null };
}

const ACTIONS = ['confirm', 'propose', 'cancel', 'done', 'missed'];
// Del equipo. Los datos de cada acción los revisa su regla (confirmed, proposed…).
export function teamChangeRequest(body) {
    const action = oneOf(body.action, ACTIONS, { field: 'action' });
    if (!version(body.updated_at)) throw badRequest('Vuelve a cargar la página e inténtalo de nuevo.', { field: 'updated_at' });
    return {
        action, version: version(body.updated_at), start: body.start || null, options: body.options, link: body.link, message: body.message,
        reason: action === 'cancel' ? rule(() => cleanReason(body.reason)) : '',
        assigned_to: body.assigned_to === undefined ? undefined : optionalText(body.assigned_to, { field: 'assigned_to', max: 60 })
    };
}

// Proponerle una llamada a quien escribió en el chat.
export function proposalRequest(body, now) {
    return rule(() => ({
        chat: text(body.chat, { field: 'chat', max: 60, required: true }), topic: oneOf(body.topic, Object.keys(TOPICS), { field: 'topic', fallback: 'other' }), channel: oneOf(body.channel, CHANNELS, { field: 'channel', fallback: 'video' }),
        options: cleanOptions(body.options, now), message: cleanMessage(body.message), link: body.link, assigned_to: optionalText(body.assigned_to, { field: 'assigned_to', max: 60 })
    }));
}

export const hoursRequest = (body) => ({ hours: rule(() => cleanHours(body.hours)), version: version(body.updated_at) });
