// Validación del chat del campus: mensajes, la pregunta de cada pocos segundos (sync), la lista del panel y las respuestas
// guardadas.
import { badRequest } from '../lib/http.js';
import { text, oneOf, bool } from '../lib/validate.js';
import { workFileRequest } from './coursework.js';
import { CHAT_STATES } from '../models/Chat.js';

export const MAX_MESSAGE = 2000;
export const HISTORY_SIZE = 30;
export const SYNC_SIZE = 100;
const CLIENT_ID = /^[\w-]{8,64}$/;
// De qué se pregunta, como se guarda: «course:id», «lesson:id:2», «order:id» o «feedback:id».
const CONTEXT = /^(?:(course|order|feedback):([\w-]{1,80})|(lesson):([\w-]{1,80}):([1-9]\d{0,3}))$/;

// Número de un mensaje, o el valor de respaldo.
const messageId = (value, fallback) => (Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback);
export const beforeRequest = (url) => messageId(url.searchParams.get('before'), null);

export function parseContext(value) {
    const found = CONTEXT.exec(value ?? '');
    if (!found) return null;
    return found[3] ? { type: 'lesson', id: found[4], lesson: Number(found[5]) } : { type: found[1], id: found[2], lesson: null };
}

// Llega como texto o como { type, id, lesson }. Queda en texto ('' = sin tema).
function contextRequest(value) {
    if (value === undefined || value === null || value === '') return '';
    const code = typeof value === 'object' ? [value.type, value.id, ...(value.type === 'lesson' ? [value.lesson] : [])].join(':') : String(value);
    if (!parseContext(code)) throw badRequest('No reconocemos de qué curso, clase o pedido preguntas. Quítalo e inténtalo de nuevo.', { field: 'context' });
    return code;
}

export function bodyRequest(value) {
    const body = (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').trim();
    if (!body) throw badRequest('Escribe tu mensaje.', { field: 'body' });
    if (body.length > MAX_MESSAGE) throw badRequest('El mensaje puede tener hasta 2000 letras. Divídelo en dos.', { field: 'body' });
    return text(body, { field: 'body', max: MAX_MESSAGE, required: true });
}

// `clientId` lo pone el navegador: repetir un envío no repite el mensaje.
export function messageRequest(body) {
    if (typeof body.clientId !== 'string' || !CLIENT_ID.test(body.clientId)) throw badRequest('Vuelve a cargar la página e inténtalo de nuevo.', { field: 'clientId' });
    return { body: bodyRequest(body.body), clientId: body.clientId, context: contextRequest(body.context) };
}

// Un archivo en el cuerpo de la petición, con ?filename= y ?clientId=. El mensaje es el nombre del archivo.
export async function fileMessageRequest(request) {
    const params = new URL(request.url).searchParams;
    const file = await workFileRequest(request);
    return { ...messageRequest({ body: file.name, clientId: params.get('clientId'), context: null }), file };
}

export const syncRequest = (body) => ({ after: messageId(body.after, 0), read: bool(body.read), typing: bool(body.typing) });

export function listRequest(url) {
    const state = url.searchParams.get('state');
    return { state: CHAT_STATES.includes(state) ? state : 'waiting', q: (url.searchParams.get('q') ?? '').trim().slice(0, 120) };
}

// Cerrar o reabrir, y atender (`me`) o soltar (null). Lo que no viene no cambia.
export function changeRequest(body) {
    const status = body.status === undefined ? undefined : oneOf(body.status, ['open', 'closed'], { field: 'status' });
    if (body.assigned !== undefined && body.assigned !== null && body.assigned !== 'me') throw badRequest('Solo puedes atender tú la conversación o soltarla.', { field: 'assigned' });
    if (status === undefined && body.assigned === undefined) throw badRequest('Indica qué cambiar en la conversación.');
    return { status, assigned: body.assigned };
}

export const openRequest = (body) => text(body.user, { field: 'user', max: 60, required: true });

// Respuesta a un mensaje del formulario. Sin `clientId` no hay cómo notar un doble clic: lo pone el servidor.
export const feedbackReplyRequest = (body) => ({ ...messageRequest({ ...body, context: null, clientId: body.clientId ?? crypto.randomUUID() }), done: bool(body.done) });

export const templateRequest = (body) => ({
    title: text(body.title, { field: 'title', min: 2, max: 80, required: true }).replace(/\s+/g, ' '),
    language: oneOf(body.language, ['es', 'en'], { field: 'language', fallback: 'en' }),
    body: text(String(body.body ?? '').replace(/\r\n?/g, '\n'), { field: 'body', min: 2, max: MAX_MESSAGE, required: true })
});
