// Modelo del chat con los estudiantes y de las respuestas guardadas.
import { request, id, query } from './api.js';
import { environment } from '../../js/environment.js';
import { onDemoChat } from '../../js/demo-chat.js';

const path = (chatId, rest = '') => `/api/admin/chats/${id(chatId)}${rest}`;

export const Chats = {
    list: ({ state, q, page }) => request('GET', `/api/admin/chats${query({ state, q, page })}`),
    // `before`: los mensajes anteriores a ese.
    find: (chatId, before) => request('GET', path(chatId, before ? query({ before }) : '')),
    send: (chatId, { body, clientId }) => request('POST', path(chatId, '/messages'), { body, clientId }),
    // El archivo va en el cuerpo; el mensaje es su nombre.
    sendFile: (chatId, file, clientId) => request('POST', path(chatId, `/files${query({ filename: file.name, clientId, ...(environment.backend ? {} : { size: file.size }) })}`), undefined, { raw: file, headers: { 'Content-Type': 'application/octet-stream' } }),
    sync: (chatId, { after, read, typing }) => request('POST', path(chatId, '/sync'), { after, read, typing }),
    change: (chatId, data) => request('PUT', path(chatId), data),
    // Abre la conversación con una persona, o encuentra la que ya tiene (permiso «users»).
    open: (user) => request('POST', '/api/admin/chats', { user }),
    presence: (available) => request('POST', '/api/admin/chats/presence', { available }),
    // Responde un mensaje del formulario dentro del chat de quien lo escribió. Devuelve { chat, message }.
    replyFeedback: (feedbackId, { body, done, clientId }) => request('POST', `/api/admin/feedback/${id(feedbackId)}/replies`, { body, done, clientId }),
    // En la demostración, el campus abierto en otra pestaña escribe en este mismo navegador: avisa al momento.
    onOtherTab: (listener) => { if (!environment.backend) onDemoChat(listener); }
};

export const Templates = {
    all: async () => (await request('GET', '/api/admin/reply-templates')).templates,
    create: (data) => request('POST', '/api/admin/reply-templates', data),
    // `before`: lo que mostraba la ventana al abrirse.
    update: (templateId, data, before) => request('PUT', `/api/admin/reply-templates/${id(templateId)}`, { ...data, before }),
    remove: (templateId) => request('DELETE', `/api/admin/reply-templates/${id(templateId)}`)
};
