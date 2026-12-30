import { SESSION_GAP_MS, advisorFor } from './chat-host.js';

// Chat de la versión de demostración: una sola conversación, guardada en este navegador. El campus y el panel de demostración
// leen y escriben la misma, así que con los dos abiertos en pestañas distintas se ve en vivo. Nadie más la recibe.
export const DEMO_CHAT_KEY = 'solara-demo-chat';
const EMPTY = {
    status: 'open', assignedTo: null, // { id, name } de quien la atiende
    messages: [], // { id, fromTeam, author, body, context, at, clientId }, de la más vieja a la más nueva
    studentReadId: 0, teamReadId: 0, // último mensaje que vio cada lado
    studentSeenAt: null, studentTypingAt: null, teamSeenAt: null, teamTypingAt: null,
    visits: 0, visitedAt: null, advisor: null // sesiones de quien dirige y a qué asesor le toca
};

export function readDemoChat() {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(DEMO_CHAT_KEY)) }; } catch { return { ...EMPTY }; }
}

// Cambia la conversación con `change(chat)`. Siempre parte de lo último que se guardó: la otra pestaña pudo escribir hace un momento.
export function changeDemoChat(change) {
    const chat = readDemoChat();
    change(chat);
    try { localStorage.setItem(DEMO_CHAT_KEY, JSON.stringify(chat)); } catch { /* sin almacenamiento: dura lo que la página */ }
    return chat;
}

// Agrega un mensaje; repetir un envío (el mismo `clientId`) no lo duplica. Al escribir, la conversación se vuelve a abrir.
export const addDemoMessage = ({ fromTeam, author = null, body, context = null, clientId }) => changeDemoChat((chat) => {
    if (chat.messages.some((message) => message.clientId === clientId)) return;
    chat.messages.push({ id: (chat.messages.at(-1)?.id ?? 0) + 1, fromTeam, author, body, context, at: new Date().toISOString(), clientId, ...(fromTeam && chat.advisor ? { advisor: chat.advisor } : {}) });
    if (!fromTeam) chat.status = 'open';
}).messages.find((message) => message.clientId === clientId);

// Abre el chat quien dirige: cuenta la sesión, igual que el servidor (Chat.visit).
export const visitDemoChat = () => changeDemoChat((chat) => {
    if (!chat.visitedAt || Date.now() - Date.parse(chat.visitedAt) > SESSION_GAP_MS) chat.visits += 1;
    chat.visitedAt = new Date().toISOString();
    chat.advisor = advisorFor(chat.visits);
});

// Avisa cuando la otra pestaña cambia la conversación.
export const onDemoChat = (listener) => addEventListener('storage', (event) => { if (event.key === DEMO_CHAT_KEY) listener(readDemoChat()); });
