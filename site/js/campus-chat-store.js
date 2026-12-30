// Conversación del chat del campus: qué se ha dicho, qué falta por enviar y cada cuánto se pregunta si hay algo nuevo.
// No dibuja nada (eso lo hace campus-chat.js). Con servidor usa /api/me/chat; en la demostración, demo-chat.js.
import { backend, account } from './data.js';
import { api, refreshAccount, setChatUnread, setUnread, tellOtherTabs, CHAT_DRAFT as DRAFT } from './backend.js';
import { readDemoChat, changeDemoChat, addDemoMessage, onDemoChat, visitDemoChat } from './demo-chat.js';
import { directs } from './campus-space.js';

export const LIMIT = 2000; // letras por mensaje
const ONLINE = 75_000;
const TYPING = 6_000;

export const chat = {
    phase: 'idle', // idle, loading, ready, failed
    problem: '', // por qué no se pudo cargar o por qué dejó de actualizarse
    staff: false, status: null, online: false, typing: false, teamReadId: 0,
    messages: [], more: false, loadingOlder: false,
    pending: [], // lo que se está enviando o no se pudo enviar: { clientId, body, context, at, state, error }
    advisor: null, // qué asesor le toca a quien dirige una organización (chat-host.js); null para estudiantes
    draft: '', context: null // lo que está escrito sin enviar y de qué trata
};

let paint = () => {};
let presence = () => ({ open: false, reading: false });
// `draw`: se llama cuando algo cambia. `where`: si la conversación está a la vista y si se está leyendo lo último.
export function connect(draw, where) { paint = draw; presence = where; }

// ── De dónde salen los mensajes ────────────────────────────────────────────────────────────
const contextCode = (context) => context && [context.type, context.id, ...(context.type === 'lesson' ? [context.lesson] : [])].join(':');
const server = {
    load: (before) => api('GET', `/api/me/chat${before ? `?before=${before}` : ''}`, undefined, { timeout: 15_000 }),
    send: ({ body, context, clientId }) => api('POST', '/api/me/chat/messages', { body, context: contextCode(context), clientId }, { timeout: 20_000 }),
    // El archivo va en el cuerpo; el mensaje es su nombre.
    sendFile: ({ clientId, upload }) => api('POST', `/api/me/chat/files?${new URLSearchParams({ filename: upload.name, clientId })}`, undefined, { raw: upload, timeout: 120_000 }),
    sync: (body) => api('POST', '/api/me/chat/sync', body, { timeout: 15_000 })
};
const recent = (at, limit) => Boolean(at) && Date.now() - Date.parse(at) < limit;
const forMe = ({ author, ...message }) => message; // el nombre de quien respondió solo lo ve el equipo
const demoUnread = (saved) => saved.messages.filter((message) => message.fromTeam && message.id > saved.studentReadId).length;
const demoFacts = (saved) => ({ online: recent(saved.teamSeenAt, ONLINE), teamReadId: saved.teamReadId, unread: demoUnread(saved) });
const demo = {
    async load(before = Infinity) {
        const saved = before === Infinity && directs() ? visitDemoChat() : readDemoChat();
        const older = saved.messages.filter((message) => message.id < before);
        return { chat: saved.messages.length ? { status: saved.status } : null, messages: older.slice(-30).map(forMe), more: older.length > 30, advisor: saved.advisor, ...demoFacts(saved) };
    },
    async send({ body, context, clientId }) {
        const message = addDemoMessage({ fromTeam: false, body, context, clientId });
        // Sin almacenamiento (o lleno) no quedó guardado: no se dice que se envió.
        if (!readDemoChat().messages.some((saved) => saved.clientId === clientId)) throw Object.assign(new Error(''), { status: 0 });
        changeDemoChat((saved) => { saved.studentTypingAt = null; });
        return { message: forMe(message), online: demoFacts(readDemoChat()).online };
    },
    // Aquí no se guarda el archivo: queda su nombre en la conversación.
    async sendFile({ body, clientId, upload }) {
        const sent = await demo.send({ body, context: null, clientId });
        changeDemoChat((saved) => { const row = saved.messages.find((message) => message.clientId === clientId); if (row) row.file = { id: null, name: upload.name, size: upload.size }; });
        return { ...sent, message: { ...sent.message, file: { id: null, name: upload.name, size: upload.size } } };
    },
    async sync({ after, read, typing }) {
        const before = readDemoChat();
        const last = before.messages.at(-1)?.id ?? 0;
        // Cada cambio le avisa a la otra pestaña: solo se escribe si hay algo que decir.
        const saved = typing || (read && last > before.studentReadId) || !recent(before.studentSeenAt, 20_000) ? changeDemoChat((now) => {
            now.studentSeenAt = new Date().toISOString();
            if (now.visitedAt) now.visitedAt = now.studentSeenAt;
            if (typing) now.studentTypingAt = now.studentSeenAt;
            if (read) now.studentReadId = Math.max(now.studentReadId, last);
        }) : before;
        return { messages: saved.messages.filter((message) => message.id > after).map(forMe), status: saved.status, teamTyping: recent(saved.teamTypingAt, TYPING), ...demoFacts(saved) };
    }
};
const source = backend ? server : demo;

// ── Lo escrito sin enviar ──────────────────────────────────────────────────────────────────
// Se guarda en esta pestaña: cerrar el chat, cambiar de sección o volver a cargar no lo pierde. Es de una sola cuenta.
const owner = () => account.user?.id ?? 'demo';
export function saveDraft() {
    if (backend && !account.user) return; // con la sesión cerrada, un envío que termina tarde no vuelve a dejar el texto
    const empty = !chat.draft && !chat.context && !chat.pending.some((item) => !item.upload);
    try {
        if (empty) sessionStorage.removeItem(DRAFT);
        else sessionStorage.setItem(DRAFT, JSON.stringify({ owner: owner(), draft: chat.draft, context: chat.context, pending: chat.pending.filter((item) => !item.upload) }));
    } catch { /* sin almacenamiento: dura lo que la página */ }
}
export function restoreDraft() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(DRAFT));
        if (saved?.owner !== owner()) { sessionStorage.removeItem(DRAFT); return; }
        chat.draft = saved.draft ?? '';
        chat.context = saved.context ?? null;
        // Lo que se estaba enviando al cerrar quizá llegó: al cargar la conversación se quita si ya está ahí.
        chat.pending = (saved.pending ?? []).map((item) => ({ ...item, state: 'failed', error: '' }));
    } catch { /* sin nada guardado */ }
}

// ── Mensajes ───────────────────────────────────────────────────────────────────────────────
let cursor = 0; // último mensaje que se recibió preguntando: los propios que se adelantan no lo mueven
function add(messages) {
    const known = new Map(chat.messages.map((message) => [message.id, message]));
    const fresh = messages.filter((message) => !known.has(message.id));
    for (const message of messages) known.set(message.id, message);
    chat.messages = [...known.values()].sort((a, b) => a.id - b.id);
    const arrived = new Set(messages.map((message) => message.clientId).filter(Boolean));
    if (arrived.size && chat.pending.some((item) => arrived.has(item.clientId))) {
        chat.pending = chat.pending.filter((item) => !arrived.has(item.clientId));
        saveDraft();
    }
    return fresh;
}

// Un número que baja a cero se cuenta también en las otras pestañas y en la campana.
function unread(result) {
    const before = account.chatUnread;
    setChatUnread(result.unread);
    setUnread(result.notifications?.unread);
    if (backend && before > 0 && result.unread === 0) {
        tellOtherTabs();
        if (!result.notifications) refreshAccount().catch(() => { /* se pone al día al volver */ });
    }
}

let loading = null;
export function load() {
    loading ??= (async () => {
        chat.phase = 'loading';
        chat.problem = '';
        paint();
        try {
            const result = await source.load();
            chat.staff = Boolean(result.staff);
            if (!chat.staff) {
                chat.messages = [];
                add(result.messages);
                cursor = chat.messages.at(-1)?.id ?? 0;
                Object.assign(chat, { status: result.chat?.status ?? null, more: result.more, online: result.online, teamReadId: result.teamReadId ?? 0, advisor: result.advisor ?? null });
                unread(result);
            }
            chat.phase = 'ready';
        } catch (error) {
            chat.phase = 'failed';
            chat.problem = error.message;
        }
        loading = null;
        paint({ first: true });
        plan(0);
    })();
    return loading;
}

export async function loadOlder() {
    if (!chat.more || chat.loadingOlder || chat.phase !== 'ready') return;
    chat.loadingOlder = true;
    paint();
    try {
        const result = await source.load(chat.messages[0].id);
        add(result.messages);
        chat.more = result.more;
    } catch { /* sigue el botón para volver a pedirlos */ }
    chat.loadingOlder = false;
    paint({ older: true });
}

// ── En vivo ────────────────────────────────────────────────────────────────────────────────
// Se pregunta cada 3 s con actividad en los últimos 2 minutos, cada 10 s después y cada 30 s tras 5 minutos quietos.
// Nunca con la pestaña oculta ni con la conversación cerrada.
let timer = 0;
let due = 0;
let busy = false;
let failures = 0;
let activeAt = Date.now();
let typedAt = 0;
let typingSentAt = 0;
let typingTimer = 0;
const watching = () => presence().open && !document.hidden && chat.phase === 'ready' && !chat.staff;
function pace() {
    if (failures > 1) return failures > 4 ? 30_000 : 10_000;
    const still = Date.now() - activeAt;
    if (still > 300_000) return 30_000;
    if (still > 120_000) return 10_000;
    // Mientras se escribe se avisa cada 4 s, para que «escribiendo…» no parpadee del otro lado.
    return Date.now() - typedAt < 4000 ? Math.min(3000, Math.max(800, typingSentAt + 4000 - Date.now())) : 3000;
}
export function plan(delay = pace()) {
    clearTimeout(timer);
    if (!watching()) return;
    due = Date.now() + delay;
    timer = setTimeout(sync, delay);
}
async function sync() {
    if (busy || !watching()) return;
    busy = true;
    const now = Date.now();
    const typing = chat.draft.trim() !== '' && now - typedAt < 4000 && now - typingSentAt >= 4000;
    if (typing) typingSentAt = now;
    let again;
    try {
        const { reading } = presence();
        const result = await source.sync({ after: cursor, read: reading, typing });
        if (result.staff) { chat.staff = true; paint(); return; }
        const fresh = add(result.messages);
        cursor = Math.max(cursor, ...result.messages.map((message) => message.id));
        const arrived = fresh.filter((message) => message.fromTeam).length;
        if (arrived || result.teamTyping) activeAt = Date.now();
        Object.assign(chat, { status: result.status ?? chat.status, online: result.online, teamReadId: result.teamReadId ?? chat.teamReadId, typing: Boolean(result.teamTyping), problem: '' });
        failures = 0;
        clearTimeout(typingTimer);
        if (chat.typing) typingTimer = setTimeout(() => { chat.typing = false; paint(); }, TYPING);
        paint({ arrived });
        unread(result);
        // Llegaron muchos (se piden los que faltan) o se acaban de ver (se marcan ya).
        if (result.messages.length >= 100 || (arrived && !reading && presence().reading)) again = 0;
    } catch (error) {
        failures += 1;
        chat.typing = false;
        // Una falla suelta se vuelve a intentar sin decir nada.
        if (failures > 1 || error.status === 401) { chat.problem = error.message; paint(); }
        if (error.status === 401) failures = 5;
    } finally {
        busy = false;
    }
    plan(again);
}
// Hay alguien usando la página: si se estaba preguntando despacio, se vuelve al ritmo normal.
export function active() {
    activeAt = Date.now();
    if (timer && due - Date.now() > 3000 && failures < 2) plan(1000);
}
export function typed() { typedAt = Date.now(); active(); }
for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) document.addEventListener(type, active, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else { activeAt = Date.now(); plan(0); } });
addEventListener('online', () => { failures = 0; if (chat.phase === 'failed' && presence().open) load(); else plan(0); });

// ── Enviar ─────────────────────────────────────────────────────────────────────────────────
const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
let queue = Promise.resolve(); // de uno en uno, para que lleguen en el orden en que se escribieron
export function send(body, context) {
    const item = { clientId: newId(), body, context, at: new Date().toISOString(), state: 'sending', error: '' };
    chat.pending.push(item);
    dispatch(item);
}
export function sendFile(file) {
    const item = { clientId: newId(), body: file.name, context: null, at: new Date().toISOString(), state: 'sending', error: '', upload: file };
    chat.pending.push(item);
    dispatch(item);
}
export function retry(clientId) {
    const item = chat.pending.find((entry) => entry.clientId === clientId);
    if (item?.state === 'failed') dispatch(item);
}
export function discard(clientId) {
    chat.pending = chat.pending.filter((item) => item.clientId !== clientId || item.state === 'sending');
    saveDraft();
    paint();
}
function dispatch(item) {
    Object.assign(item, { state: 'sending', error: '' });
    saveDraft();
    paint({ mine: true });
    queue = queue.then(() => deliver(item));
}
async function deliver(item) {
    try {
        const result = await (item.upload ? source.sendFile(item) : source.send(item));
        add([{ ...result.message, clientId: item.clientId }]);
        // El servidor devolvió el mismo mensaje sin su clave: igual ya no está pendiente.
        chat.pending = chat.pending.filter((entry) => entry !== item);
        chat.status = 'open';
        chat.online = result.online;
        failures = 0;
        awaitReply();
    } catch (error) {
        // Preguntar por algo que ya no existe no debe impedir la pregunta: se envía sin el «Sobre».
        if (error.details?.field === 'context' && item.context) { item.context = null; saveDraft(); return deliver(item); }
        item.state = 'failed';
        item.error = error.status === 0 ? '' : error.message;
    }
    saveDraft();
    paint({ mine: true });
    plan();
}

// Con el chat cerrado basta el número de la cuenta. Si se espera una respuesta se consulta cada minuto, media hora como
// mucho; el resto del tiempo se pone al día al volver a la pestaña, como todo lo demás.
let waiting = 0;
function awaitReply() {
    if (!backend) return;
    clearInterval(waiting);
    const since = Date.now();
    waiting = setInterval(() => {
        if (Date.now() - since > 1_800_000 || chat.messages.at(-1)?.fromTeam) { clearInterval(waiting); return; }
        if (!presence().open && !document.hidden) refreshAccount().catch(() => { /* se intenta en un minuto */ });
    }, 60_000);
}

// Demostración: lo que escribe el panel en otra pestaña del mismo navegador llega al momento.
export function watchDemo() {
    if (backend) return;
    const count = () => setChatUnread(demoUnread(readDemoChat()));
    count();
    onDemoChat((saved) => {
        // Se vació la conversación (se borraron los datos de la demostración): se empieza de nuevo.
        if ((saved.messages.at(-1)?.id ?? 0) < cursor) { chat.phase = 'idle'; if (presence().open) load(); }
        if (watching()) plan(0); else count();
    });
}
