// Controlador del chat con los estudiantes: la lista, la conversación abierta (que se actualiza sola) y las respuestas
// guardadas. Lo que se escribe sin enviar se guarda por conversación: cambiar de una a otra no lo pierde.
import { session, can } from '../core/state.js';
import { tr } from '../core/language.js';
import { sessionEnded } from '../core/events.js';
import { plural } from '../core/format.js';
import { busy, confirmAction, dialog, fail, toast } from '../core/ui.js';
import { Chats, Templates } from '../models/chat.js';
import { Feedback } from '../models/site.js';
import { Handoffs, Notes } from '../models/team.js';
import { deskCount } from '../views/team.js';
import { PROBLEMS, fileProblem } from '../../js/coursework-rules.js';
import { WRITTEN, forgetWritten, isAvailable, setAvailable, setViewing, setWaiting } from './chat-presence.js';
import { handBack, mountDesk, passOn } from './team.js';
import { suggestCall } from './calls.js';
import * as view from '../views/chat.js';

const TYPING_EVERY = 4_000;
const LIST_EVERY = 10_000;

// Cada cuánto se pregunta: seguido mientras se conversa, menos cuando no pasa nada, y poco si nadie toca la página.
export const nextSync = ({ now, activity, touched }) => (now - touched > 5 * 60_000 ? 30_000 : now - activity < 2 * 60_000 ? 3_000 : 10_000);

// Lo que se recuerda entre una conversación y otra. Es de una sola cuenta: si entra otra persona, se empieza de cero.
let memory = null;
let live = null; // la vista que está en pantalla
let touched = Date.now();
let running = false;
let again = false;
let timer = null;

function remember() {
    if (memory?.owner === session.me.id) return memory;
    memory = { owner: session.me.id, state: 'waiting', q: '', list: null, pages: 1, scroll: 0, open: new Map(), written: new Map(), notes: false };
    try {
        const saved = JSON.parse(sessionStorage.getItem(WRITTEN));
        // Lo que se estaba enviando al cerrar quizá llegó: si ya está en la conversación, se quita al cargarla.
        if (saved?.owner === memory.owner) memory.written = new Map(saved.written.map(([id, item]) => [id, { ...item, pending: item.pending.map((one) => ({ ...one, state: 'failed' })) }]));
        else sessionStorage.removeItem(WRITTEN);
    } catch { /* sin nada guardado */ }
    return memory;
}
// { draft, pending } de una conversación.
function writtenIn(id) {
    if (!memory.written.has(id)) memory.written.set(id, { draft: '', pending: [] });
    return memory.written.get(id);
}
function keep() {
    const written = [...memory.written].filter(([, item]) => item.draft || item.pending.length);
    try { if (written.length) sessionStorage.setItem(WRITTEN, JSON.stringify({ owner: memory.owner, written })); else sessionStorage.removeItem(WRITTEN); } catch { /* sin almacenamiento: dura lo que la página */ }
}
// Al cerrar la sesión no queda nada escrito en este navegador.
export function forgetDrafts() {
    memory = null;
    forgetWritten();
}

const $ = (id) => live.el.querySelector(`#${id}`);
const alive = (page) => live === page && page.el.isConnected;

// Cambia el contenido solo si es distinto, y deja el cursor del teclado donde estaba.
function put(node, html) {
    if (!node || node.drawn === html) return false;
    const focused = node.contains(document.activeElement) ? document.activeElement : null;
    const mark = focused?.id ? `#${CSS.escape(focused.id)}` : focused?.dataset.row ? `[data-row="${CSS.escape(focused.dataset.row)}"]` : focused?.dataset.chat ? '[data-chat]' : '';
    node.innerHTML = html;
    node.drawn = html;
    if (mark) node.querySelector(mark)?.focus({ preventScroll: true });
    return true;
}

// ---------- Entrada ----------

export const index = ({ el, query }) => open({ el, query });
export const show = ({ el, query, id }) => open({ el, query, id });

async function open({ el, query, id = null }) {
    const saved = remember();
    const state = view.stateOf(query.get('estado')) ?? (id ? saved.state : 'waiting');
    if (state !== saved.state) Object.assign(saved, { state, list: null, pages: 1, scroll: 0 });
    const page = { el, id, details: false, typing: false, offline: false, typedAt: 0, typingSent: 0, activity: Date.now(), listAt: 0, missed: 0, queue: Promise.resolve() };
    live = page;
    touched = Date.now();
    setViewing(id);
    el.innerHTML = view.chatPage({ id, state, q: saved.q, list: saved.list, available: isAvailable(), byEmail: can('users'), answers: can('mail') });
    $('chat-list').scrollTop = saved.scroll;
    bindPage(page);
    // La que ya se había abierto se ve de inmediato y después se pone al día.
    if (id && saved.open.has(id)) drawConversation(page, saved.open.get(id));
    if (!id && can('feedback')) Feedback.counts().then((counts) => { page.messages = counts.open; if (alive(page)) drawRest(page); }, () => { /* sin la cifra, lo demás sale igual */ });
    await Promise.all([loadList(page), id ? loadConversation(page) : null]);
    if (!alive(page)) return;
    poke(page);
    if (id) setTimeout(() => { if (alive(page) && (document.activeElement === document.body || document.activeElement?.tagName === 'H1')) focusConversation(); });
}

// Con teclado y ratón se empieza a escribir de una vez; en el teléfono no, porque el teclado taparía la conversación.
function focusConversation() {
    (matchMedia('(pointer: fine)').matches && $('chat-text') ? $('chat-text') : $('chat-name'))?.focus({ preventScroll: true });
}

// ---------- Lista ----------

async function loadList(page) {
    const { state, q, pages } = memory;
    const loaded = await Promise.all(Array.from({ length: pages }, (_, number) => Chats.list({ state, q, page: number + 1 })));
    if (!alive(page) || memory.state !== state || memory.q !== q) return;
    const seen = new Set();
    const chats = loaded.flatMap((part) => part.chats).filter((chat) => !seen.has(chat.id) && seen.add(chat.id));
    // La que se está atendiendo no desaparece de la lista al responderla: sale cuando se pasa a otra.
    const before = memory.list?.chats.findIndex((chat) => chat.id === page.id) ?? -1;
    if (page.id && before >= 0 && !q && !seen.has(page.id)) chats.splice(Math.min(before, chats.length), 0, page.data?.chat ?? memory.list.chats[before]);
    memory.list = { chats, total: Math.max(loaded[0].total, chats.length), counts: loaded[0].counts, next: loaded[0].next };
    page.listAt = Date.now();
    setWaiting(loaded[0].waiting);
    drawList(page);
}
function drawList(page) {
    put($('chat-filters'), view.filters({ id: page.id, state: memory.state, counts: memory.list?.counts, answers: can('mail') }));
    put($('chat-list'), view.chatList({ list: memory.list, id: page.id, state: memory.state, q: memory.q, answers: can('mail') }));
    drawRest(page);
}
// Sin ninguna abierta.
function drawRest(page) {
    if (!page.id && memory.list) put($('chat-open'), view.blank({ list: memory.list, messages: page.messages ?? null }));
}
// Lo último que se supo de una conversación, sin esperar a la próxima vez que se pida la lista.
function updateRow(page, chat) {
    page.data.chat = chat;
    const at = memory.list?.chats.findIndex((row) => row.id === chat.id) ?? -1;
    if (at >= 0) { memory.list.chats[at] = chat; drawList(page); }
}

// ---------- Conversación ----------

async function loadConversation(page) {
    let answer;
    try {
        answer = await Chats.find(page.id);
    } catch (error) {
        if (error.status === 401) throw error;
        if (alive(page) && !page.data) problem(page, error);
        return;
    }
    const known = memory.open.get(page.id);
    // Si llegaron más mensajes de los que caben en una página, lo que se tenía ya no empalma con lo nuevo.
    const joins = known && (!answer.more || known.messages.at(-1)?.id >= answer.messages[0]?.id);
    const older = joins ? known.messages.filter((message) => message.id < (answer.messages[0]?.id ?? 0)) : [];
    const data = { ...answer, messages: [...older, ...answer.messages], more: older.length ? known.more : answer.more };
    data.cursor = data.messages.at(-1)?.id ?? 0;
    memory.open.set(page.id, data);
    settle(page.id, data.messages);
    if (alive(page)) drawConversation(page, data);
}

function problem(page, error) {
    put($('chat-open'), view.chatProblem({ missing: error.status === 404, message: error.message, state: memory.state }));
    $('chat-retry')?.addEventListener('click', ({ currentTarget }) => busy(currentTarget, () => loadConversation(page)));
}

function drawConversation(page, data) {
    const first = !page.data;
    page.data = data;
    if (first) {
        const { name } = data.student;
        $('chat-open').innerHTML = view.conversation({ data, name, draft: writtenIn(page.id).draft });
        $('chat-open').setAttribute('aria-label', tr(`Conversación con ${name}`, `Conversation with ${name}`));
        // Los que nadie había leído al abrirla quedan señalados aunque después se marquen como leídos.
        page.unreadFrom = data.messages.filter((message) => !message.fromTeam).slice(-(data.chat.unread || Infinity))[0]?.id ?? 0;
        if (!data.chat.unread) page.unreadFrom = 0;
        bindConversation(page);
        grow();
        const target = { type: 'chat', id: page.id, name };
        page.desk = mountDesk($('chat-desk'), target, data.desk, { onChange: (desk) => { page.data.desk = desk; updateRow(page, { ...page.data.chat, notes: desk.notes.length }); drawHead(page); } });
        showNotes(page, memory.notes);
    }
    drawHead(page);
    drawMessages(page, { to: first ? 'start' : 'stay' });
}

function drawHead(page) {
    const { chat, student } = page.data;
    put($('chat-head'), view.chatHead({ chat, student, typing: page.typing, me: session.me.id, details: page.details, state: memory.state, profile: can('users') ? student.id : null, canCall: can('calls'), desk: deskCount(page.data.desk), notes: !$('chat-desk').hidden, canPass: !can('mail') }));
    put($('chat-handoff'), view.chatHandoff({ chat, desk: page.data.desk, answers: can('mail') }));
    put($('chat-notice'), view.chatNotice({ closed: chat.status === 'closed', offline: page.offline, name: student.name, active: student.active }));
}

// Notas y tareas: al lado de la conversación, o encima si no hay ancho. Quedan como se dejaron al pasar a otra.
function showNotes(page, open) {
    memory.notes = open;
    $('chat-desk').hidden = !open;
    $('chat-open').classList.toggle('has-desk', open);
}
// Otra persona del equipo escribió una nota, o la conversación cambió de manos.
async function freshDesk(page) {
    const desk = await Notes.of('chat', page.id).catch(() => null);
    if (!desk || !alive(page)) return;
    page.data.desk = desk;
    page.desk.draw(desk);
    drawHead(page);
}

const atEnd = () => { const log = $('chat-log'); return log.scrollHeight - log.scrollTop - log.clientHeight < 80; };

// `to`: 'stay' (sigue al final solo si ya estaba ahí), 'end', 'start' (al abrir) o 'hold' (se agregó arriba: no se mueve lo que se lee).
function drawMessages(page, { to = 'stay', freshFrom = Infinity } = {}) {
    const log = $('chat-log');
    const [follow, height, top] = [atEnd(), log.scrollHeight, log.scrollTop];
    const { data } = page;
    put(log, view.chatMessages({
        messages: data.messages, pending: writtenIn(page.id).pending, more: data.more, loadingMore: page.loadingMore, studentReadId: data.studentReadId, unreadFrom: page.unreadFrom, freshFrom,
        typing: page.typing, name: data.student.name, links: { course: can('catalog'), order: can('sales'), feedback: can('feedback') }
    }));
    const mark = to === 'start' ? log.querySelector('.is-new') : null;
    if (mark && log.scrollHeight - mark.offsetTop > log.clientHeight) log.scrollTop = mark.offsetTop - 12;
    else if (to === 'end' || to === 'start' || (to === 'stay' && follow)) log.scrollTop = log.scrollHeight;
    else if (to === 'hold') log.scrollTop = top + log.scrollHeight - height;
    else log.scrollTop = top;
    if (atEnd()) page.missed = 0;
    drawJump(page);
}
function drawJump(page) {
    const button = $('chat-jump');
    if (!button) return;
    button.hidden = atEnd();
    button.querySelector('span').textContent = page.missed ? plural(page.missed, ...tr(['mensaje nuevo', 'mensajes nuevos'], ['new message', 'new messages'])) : tr('Ir al final', 'Go to the latest');
}

// Junta mensajes con los que ya se tenían, sin repetir ninguno. Devuelve los que eran nuevos.
function merge(data, messages) {
    const known = new Set(data.messages.map((message) => message.id));
    const fresh = messages.filter((message) => !known.has(message.id));
    data.messages = [...data.messages, ...fresh].sort((a, b) => a.id - b.id);
    return fresh;
}
// Lo que ya está en la conversación deja de estar pendiente.
function settle(id, messages) {
    const written = writtenIn(id);
    const arrived = new Set(messages.map((message) => message.clientId).filter(Boolean));
    if (!written.pending.some((item) => arrived.has(item.clientId))) return;
    written.pending = written.pending.filter((item) => !arrived.has(item.clientId));
    keep();
}

async function loadEarlier(page) {
    if (page.loadingMore || !page.data?.more) return;
    page.loadingMore = true;
    drawMessages(page, { to: 'hold' });
    try {
        const older = await Chats.find(page.id, page.data.messages[0].id);
        merge(page.data, older.messages);
        page.data.more = older.more;
    } catch (error) { if (alive(page)) fail(error); }
    page.loadingMore = false;
    if (alive(page)) drawMessages(page, { to: 'hold' });
}

// ---------- Actualización ----------

function schedule(page) {
    if (!alive(page)) return;
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(() => update(page), nextSync({ now: Date.now(), activity: page.activity, touched }));
}
// Pregunta ya mismo. Si ya hay una pregunta en camino, se vuelve a preguntar apenas responda.
function poke(page = live) {
    if (!page || !alive(page) || document.hidden) return;
    if (running) again = true; else update(page);
}

async function update(page) {
    if (!alive(page) || document.hidden) return;
    clearTimeout(timer);
    running = true;
    again = false;
    const listDue = Date.now() - page.listAt > (Date.now() - touched > 5 * 60_000 ? 30_000 : LIST_EVERY);
    try {
        const more = await Promise.all([page.data ? sync(page) : null, listDue ? loadList(page) : null]);
        if (more[0]) again = true;
        connection(page, true);
    } catch (error) {
        if (alive(page)) {
            if (error.status === 401) { running = false; sessionEnded(); return; }
            // Se borró la cuenta mientras se conversaba.
            if (error.status === 404) problem(page, error);
            else connection(page, false);
        }
    } finally { running = false; }
    if (again && live) update(live); else schedule(page);
}
function connection(page, ok) {
    if (!alive(page) || page.offline === !ok) return;
    page.offline = !ok;
    if (page.data) drawHead(page);
}

// Trae lo nuevo y dice qué se ha visto y si se está escribiendo. Devuelve true si quedó más por traer.
async function sync(page) {
    const { data } = page;
    const typing = page.typedAt > page.typingSent && Date.now() - page.typingSent >= TYPING_EVERY;
    if (typing) page.typingSent = Date.now();
    const answer = await Chats.sync(page.id, { after: data.cursor, read: atEnd(), typing });
    // Solo lo que llega por aquí mueve el cursor: un mensaje propio pudo guardarse después de uno que todavía no se ha traído.
    data.cursor = answer.messages.at(-1)?.id ?? data.cursor;
    const fresh = merge(data, answer.messages);
    settle(page.id, answer.messages);
    data.studentReadId = answer.studentReadId;
    const moved = answer.chat.escalatedAt !== data.chat.escalatedAt || answer.chat.notes !== data.desk.notes.length;
    data.chat = answer.chat;
    if (!alive(page)) return false;
    if (moved) freshDesk(page);
    const theirs = fresh.filter((message) => !message.fromTeam);
    if (fresh.length || answer.studentTyping) page.activity = Date.now();
    page.typing = answer.studentTyping;
    if (theirs.length) {
        if (!atEnd()) page.missed += theirs.length;
        $('chat-says').textContent = theirs.map((message) => `${view.firstName(data.student.name)}: ${message.body}`).join('. ');
    }
    updateRow(page, answer.chat);
    drawHead(page);
    drawMessages(page, { freshFrom: fresh[0]?.id });
    setWaiting(memory.list?.counts.waiting ?? 0);
    return answer.messages.length >= 100;
}

// ---------- Escribir ----------

function send(page) {
    const input = $('chat-text');
    const body = input.value.trim();
    if (!body) { input.focus(); return; }
    if (body.length > view.MAX_MESSAGE) { toast(tr(`El mensaje puede tener hasta ${view.MAX_MESSAGE} letras. Divídelo en dos.`, `A message can have up to ${view.MAX_MESSAGE} characters. Split it in two.`), true); return; }
    const item = { clientId: crypto.randomUUID(), body, state: 'sending', error: '' };
    writtenIn(page.id).pending.push(item);
    page.typedAt = 0;
    write(page, '');
    deliver(page, item);
    input.focus();
}
// Un archivo sale apenas se elige. No queda guardado en el navegador: si falla, se elige otra vez.
async function sendFile(page, input) {
    const [file] = input.files;
    input.value = '';
    if (!file) return;
    const problem = fileProblem(file, { file_types: [] });
    if (problem) { toast(tr(...PROBLEMS[problem]), true); return; }
    const { data, id } = page;
    const label = input.closest('label');
    label.setAttribute('aria-busy', 'true');
    toast(tr(`Enviando «${file.name}»…`, `Sending “${file.name}”…`));
    try {
        const { message } = await Chats.sendFile(id, file, crypto.randomUUID());
        const [fresh] = merge(data, [message]);
        if (alive(page)) { page.activity = Date.now(); page.unreadFrom = 0; drawMessages(page, { to: 'end', freshFrom: fresh?.id }); page.listAt = 0; poke(page); }
    } catch (error) { if (error.status === 401) sessionEnded(); else fail(error); }
    label.removeAttribute('aria-busy');
}
// De a uno y en orden: así llegan como se escribieron.
function deliver(page, item) {
    Object.assign(item, { state: 'sending', error: '' });
    keep();
    drawMessages(page, { to: 'end' });
    const { data, id } = page;
    page.queue = page.queue.then(async () => {
        try {
            const { message } = await Chats.send(id, item);
            const [fresh] = merge(data, [message]);
            settle(id, [message]);
            if (alive(page)) { page.activity = Date.now(); page.unreadFrom = 0; drawMessages(page, { to: 'end', freshFrom: fresh?.id }); page.listAt = 0; poke(page); }
        } catch (error) {
            Object.assign(item, { state: 'failed', error: error.status === 0 ? tr('Revisa tu conexión.', 'Check your connection.') : error.status === 401 ? '' : error.message });
            if (memory) keep();
            if (error.status === 401) sessionEnded();
            if (alive(page)) drawMessages(page);
        }
    });
}

function write(page, value) {
    const input = $('chat-text');
    input.value = value;
    writtenIn(page.id).draft = value;
    keep();
    grow();
}
// El campo crece con lo que se escribe (el tope está en la hoja de estilo).
function grow() {
    const input = $('chat-text');
    if (!input) return;
    const follow = atEnd();
    // Vacío no se mide: contaría el texto de ejemplo, que con la letra agrandada ocupa dos renglones.
    input.style.height = '';
    if (input.value) input.style.height = `${input.scrollHeight + 2}px`;
    $('chat-count').textContent = view.counterText(input.value.trim().length);
    $('chat-count').classList.toggle('is-over', input.value.trim().length > view.MAX_MESSAGE);
    if (follow) $('chat-log').scrollTop = $('chat-log').scrollHeight;
}

// ---------- Respuestas guardadas ----------

async function toggleSaved(page, open = $('chat-saved').hidden) {
    const box = $('chat-saved');
    const button = $('chat-saved-open');
    if (!open) {
        const inside = box.contains(document.activeElement);
        box.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        if (inside) button.focus();
        return;
    }
    const templates = await busy(button, Templates.all);
    if (!templates || !alive(page)) return;
    page.templates = templates;
    box.innerHTML = view.savedMenu(templates);
    box.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    (box.querySelector('input') ?? box.querySelector('[data-template]') ?? box.querySelector('button')).focus();
}
function filterSaved(value) {
    const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const rows = [...$('chat-saved').querySelectorAll('li')];
    for (const row of rows) row.hidden = !plain(row.textContent).includes(plain(value.trim()));
    $('chat-saved-none').hidden = rows.some((row) => !row.hidden);
}
function insertSaved(page, template) {
    const input = $('chat-text');
    const text = view.fillTemplate(template.body, page.data.student.name);
    // Entra donde está el cursor, sin borrar lo que ya se había escrito.
    input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
    write(page, input.value);
    page.typedAt = Date.now();
    toggleSaved(page, false);
    input.focus();
}

async function manageTemplates() {
    const templates = await Templates.all().catch((error) => { fail(error); return null; });
    if (!templates) return;
    const box = dialog(view.templatesDialog(templates));
    const edit = (item = null) => dialog(view.templateForm(item), {
        onSubmit: async (values) => {
            if (item) await Templates.update(item.id, values, item); else await Templates.create(values);
            toast(item ? tr('Respuesta guardada.', 'Reply saved.') : tr('Respuesta creada.', 'Reply created.'));
            await manageTemplates(); // reemplaza esta ventana por la lista
        }
    });
    box.querySelector('#new-template').addEventListener('click', () => edit());
    for (const row of box.querySelectorAll('[data-id]')) {
        const item = templates.find((entry) => entry.id === row.dataset.id);
        row.querySelector('[data-edit-template]').addEventListener('click', () => edit(item));
        row.querySelector('[data-delete-template]').addEventListener('click', async ({ currentTarget }) => {
            if (!(await confirmAction(tr('Deja de estar para todo el equipo. Lo que ya se envió no cambia.', 'Nobody on the team will be able to use it. What was already sent doesn’t change.'), { label: tr('Borrar', 'Delete'), title: tr(`¿Borrar «${item.title}»?`, `Delete “${item.title}”?`) }))) return;
            await busy(currentTarget, async () => { await Templates.remove(item.id); toast(tr('Respuesta borrada.', 'Reply deleted.')); await manageTemplates(); });
        });
    }
}

// ---------- Eventos ----------

function bindPage(page) {
    const { el } = page;
    $('chat-available').addEventListener('click', ({ currentTarget: button }) => busy(button, async () => {
        await setAvailable(!isAvailable());
        drawAvailable();
    }));
    $('chat-list').addEventListener('scroll', () => { memory.scroll = $('chat-list').scrollTop; }, { passive: true });
    $('chat-list').addEventListener('click', (event) => {
        if (event.target.id !== 'chat-more-rows') return;
        memory.pages += 1;
        busy(event.target, () => loadList(page));
    });
    $('chat-open').addEventListener('click', (event) => { const button = event.target.closest('#chat-rest-saved'); if (button) busy(button, manageTemplates); });
    let wait = null;
    const search = () => {
        clearTimeout(wait);
        const q = el.querySelector('#chat-search input').value.trim();
        if (!alive(page) || q === memory.q) return;
        Object.assign(memory, { q, pages: 1 });
        loadList(page).catch(fail);
    };
    $('chat-search').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(search, 300); });
    $('chat-search').addEventListener('submit', (event) => { event.preventDefault(); search(); });
}
function drawAvailable() {
    const button = $('chat-available');
    if (!button) return;
    const box = document.createElement('template');
    box.innerHTML = view.availability(isAvailable());
    const next = box.content.firstElementChild;
    button.innerHTML = next.innerHTML;
    button.setAttribute('aria-checked', next.getAttribute('aria-checked'));
}

// Cada botón del encabezado: qué cambia, cómo se dice en voz alta (a la vista ya cambia el botón) y qué botón queda en su lugar.
const CHANGES = {
    take: [{ assigned: 'me' }, tr('Ahora la atiendes tú.', 'You’re handling it now.'), 'release'], release: [{ assigned: null }, tr('Conversación libre para el equipo.', 'The conversation is free for the team.'), 'take'],
    close: [{ status: 'closed' }, tr('Conversación cerrada.', 'Conversation closed.'), 'reopen'], reopen: [{ status: 'open' }, tr('Conversación abierta de nuevo.', 'Conversation reopened.'), 'close']
};

// Pasarla a la administración, devolverla con una respuesta o retomarla.
function handOver(page, button) {
    const target = { type: 'chat', id: page.id, name: page.data.student.name };
    const apply = ({ chat, desk }) => {
        if (!alive(page)) return;
        page.data.desk = desk;
        updateRow(page, chat);
        page.desk.draw(desk);
        drawHead(page);
        page.listAt = 0;
        poke(page);
    };
    if (button.dataset.chat === 'pass') return passOn(target, apply);
    if (button.dataset.chat === 'return') return handBack(target, page.data.desk.handoff, apply);
    return busy(button, async () => { apply(await Handoffs.settle('chat', page.id)); toast(tr('La conversación está otra vez con el equipo.', 'The conversation is back with the team.')); });
}

function bindConversation(page) {
    const box = $('chat-open');
    const log = $('chat-log');
    const input = $('chat-text');
    box.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { pending } = writtenIn(page.id);
        const item = pending.find((entry) => entry.clientId === (button.dataset.retry ?? button.dataset.discard));
        if (button.id === 'chat-details') { page.details = !page.details; drawHead(page); }
        else if (button.id === 'chat-notes') {
            showNotes(page, $('chat-desk').hidden);
            // En el teléfono las notas toman el lugar de las opciones: las dos juntas no dejan ver la conversación.
            if (memory.notes && box.querySelector('.chat-toggle-phone').offsetParent) page.details = false;
            drawHead(page);
            if (memory.notes && matchMedia('(pointer: fine)').matches) $('chat-desk').querySelector('textarea').focus();
        } else if (button.closest('#chat-handoff') && button.dataset.seen) busy(button, async () => { await Handoffs.seen(button.dataset.seen); await freshDesk(page); });
        else if (['pass', 'return', 'retake'].includes(button.dataset.chat)) handOver(page, button);
        else if (button.dataset.chat === 'call') busy(button, () => suggestCall({ chat: page.id, name: page.data.student.name }));
        else if (button.id === 'chat-earlier') loadEarlier(page);
        else if (button.id === 'chat-jump') { page.missed = 0; log.scrollTop = log.scrollHeight; log.focus({ preventScroll: true }); poke(page); }
        else if (button.id === 'chat-send') send(page);
        else if (button.id === 'chat-saved-open') toggleSaved(page);
        else if (button.id === 'chat-saved-manage') { toggleSaved(page, false); manageTemplates(); }
        else if (button.dataset.template) insertSaved(page, page.templates.find((template) => template.id === button.dataset.template));
        else if (button.dataset.retry && item) deliver(page, item);
        else if (button.dataset.discard && item) {
            pending.splice(pending.indexOf(item), 1);
            // Vuelve al campo si está libre: descartar un envío no obliga a escribirlo otra vez.
            if (!input.value.trim()) write(page, item.body);
            keep();
            drawMessages(page);
            input.focus();
        } else if (button.dataset.chat) {
            const [data, message, next] = CHANGES[button.dataset.chat];
            const focused = document.activeElement === button;
            busy(button, async () => {
                const { chat } = await Chats.change(page.id, data);
                if (!alive(page)) return;
                updateRow(page, chat);
                drawHead(page);
                $('chat-says').textContent = message;
                if (focused) box.querySelector(`[data-chat="${next}"]`)?.focus({ preventScroll: true });
                page.listAt = 0;
                poke(page);
            });
        }
    });
    log.addEventListener('scroll', () => {
        // Llegó a lo que le faltaba por leer.
        if (atEnd() && (page.missed || page.data.chat.unread)) { page.missed = 0; poke(page); }
        drawJump(page);
        if (log.scrollTop < 60 && page.data.more && log.scrollHeight > log.clientHeight) loadEarlier(page);
    }, { passive: true });
    // Al cambiar el tamaño (teclado del teléfono, ventana) no se pierde el final de la conversación.
    let height = log.clientHeight;
    if ('ResizeObserver' in window) new ResizeObserver(() => {
        if (log.scrollHeight - log.scrollTop - height < 80) log.scrollTop = log.scrollHeight;
        height = log.clientHeight;
        if (alive(page)) drawJump(page);
    }).observe(log);
    if (!input) return;
    $('chat-file').addEventListener('change', (event) => sendFile(page, event.currentTarget));
    input.addEventListener('input', () => {
        writtenIn(page.id).draft = input.value;
        keep();
        grow();
        page.typedAt = input.value.trim() ? Date.now() : 0;
        page.activity = Date.now();
        if (page.typedAt && Date.now() - page.typingSent >= TYPING_EVERY) poke(page);
    });
    input.addEventListener('keydown', (event) => {
        // Al elegir una palabra del teclado (acentos, otros idiomas) Enter no envía.
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        send(page);
    });
    $('chat-saved').addEventListener('input', (event) => filterSaved(event.target.value));
    box.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || $('chat-saved').hidden) return;
        event.stopPropagation();
        toggleSaved(page, false);
    });
    box.addEventListener('pointerdown', (event) => { if (!$('chat-saved').hidden && !event.target.closest('#chat-saved, #chat-saved-open')) toggleSaved(page, false); });
}

if (globalThis.document?.addEventListener) {
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(type, () => {
        const away = Date.now() - touched > 5 * 60_000;
        touched = Date.now();
        if (away) poke();
    }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); poke(); } });
    window.addEventListener('online', () => poke());
    // «Disponible» se cambió en otra pestaña de este navegador.
    window.addEventListener('storage', (event) => { if (event.key?.startsWith('solara-chat-available') && live?.el.isConnected) drawAvailable(); });
    Chats.onOtherTab(() => { if (live) { live.listAt = 0; live.activity = Date.now(); poke(); } });
}
