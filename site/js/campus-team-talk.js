// El chat de un equipo (#team-chat): cada persona con quienes dirigen. Aquí están los datos, lo que se dibuja y las acciones.
import { $, tr, esc } from './ui.js';
import { backend } from './data.js';
import { api as serverApi } from './backend.js';
import { demoTeamApi } from './demo-team.js';
import { shake, working } from './feel.js';
import { count, locale } from './campus-kit.js';
import { face, none } from './campus-team-kit.js';
import { directs, space } from './campus-space.js';

const EVERY = 10_000; // cada cuánto se pregunta por lo nuevo con la sección a la vista
let tools = null;
let now = { org: '', id: '' }; // la organización y la conversación abierta
let data = {}; // threads, messages, more
let failed = '';
let unread = { messages: 0 };
let timer = 0;
let turn = 0;
const typed = new Map(); // lo escrito sin enviar, por conversación

const api = (method, rest, body) => { const url = `/api/me/organizations/${encodeURIComponent(now.org)}${rest}`; return backend ? serverApi(method, url, body) : demoTeamApi(method, url, body, tools.items()); };
const part = (...ids) => ids.map(encodeURIComponent).join('/');
const href = (...ids) => `#team-chat/${part(now.org, ...ids)}`;
const lines = (text) => esc(text).replace(/\n/g, '<br>');
function when(value) {
    const date = new Date(value);
    const today = date.toDateString() === new Date().toDateString();
    return `<time datetime="${esc(value)}">${new Intl.DateTimeFormat(locale(), today ? { timeStyle: 'short' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date)}</time>`;
}
const head = (title, sub, extra = '') => `<div class="campus-page-head talk-head"><div><h1 id="view-title">${title}</h1><p class="campus-sub">${sub}</p></div>${extra}</div>`;
const button = (attrs, text, about = '') => `<button class="btn btn-outline btn-small" type="button" ${attrs}>${text}${about ? `<span class="sr-only">: ${esc(about)}</span>` : ''}</button>`;
const loading = () => `<p class="muted" role="status">${tr('Consultando…', 'Checking…')}</p>`;
const composer = (label, max, action, hint) => `<form class="talk-form" novalidate><label for="talk-text">${label}</label>
    <div><textarea id="talk-text" name="body" rows="2" maxlength="${max}">${esc(typed.get(now.id) ?? '')}</textarea><button class="btn btn-primary" type="submit">${action}</button></div>
    <p class="talk-status" id="talk-status" role="status">${hint}</p></form>`;

/** Los números del menú. Los trae la organización al cargar y se ponen en cero al leer. */
export function paintUnread(next) {
    unread = { ...unread, ...next };
    for (const node of document.querySelectorAll('[data-talk-count]')) {
        const total = unread[node.dataset.talkCount];
        node.hidden = !total;
        node.textContent = total > 9 ? '9+' : total || '';
        node.nextElementSibling.textContent = total ? `, ${count(total, 'sin leer', 'sin leer', 'unread', 'unread')}` : '';
    }
}

// ---------- Chat ----------

const bubble = (row) => `<li class="talk-line${row.mine ? ' is-mine' : ''}"><div><small>${row.mine ? tr('Tú', 'You') : `${esc(row.author ?? tr('Cuenta borrada', 'Deleted account'))}${row.director ? ` · ${tr('Dirección', 'Director')}` : ''}`} · ${when(row.at)}</small><p>${lines(row.body)}</p></div></li>`;
const log = () => (!data.messages ? loading() : `${data.more ? button('data-talk-more', tr('Ver mensajes anteriores', 'See earlier messages')) : ''}
    ${data.messages.length ? `<ol class="talk-lines">${data.messages.map(bubble).join('')}</ol>` : none(directs() ? tr('Todavía no se han escrito. Manda el primer mensaje.', 'You haven’t written to each other yet. Send the first message.') : tr('Todavía no hay mensajes. Escribe tu primera pregunta.', 'No messages yet. Write your first question.'))}`);
const conversation = (name) => `<section class="campus-box talk-box" aria-labelledby="talk-with"><h2 id="talk-with">${name}</h2>
    <div class="talk-scene"><div class="talk-log" id="talk-live" role="log" tabindex="0" aria-labelledby="talk-with">${log()}</div></div>
    ${composer(tr('Tu mensaje', 'Your message'), 2000, tr('Enviar', 'Send'), tr('Enter envía. Mayús + Enter baja de línea.', 'Enter sends. Shift + Enter adds a line.'))}</section>`;
function personRow(row) {
    const last = row.last ? `${row.last.mine ? `${tr('Tú', 'You')}: ` : ''}${esc(row.last.body)}` : tr('Sin mensajes', 'No messages');
    return `<li><a href="${href(row.id)}"${row.id === now.id ? ' aria-current="true"' : ''}>${face(row.name)}<span><strong>${esc(row.name)}</strong><small>${last}</small></span>
        ${row.unread ? `<b class="talk-new">${row.unread}<span class="sr-only"> ${tr('sin leer', 'unread')}</span></b>` : ''}</a></li>`;
}
const threadList = () => (!data.threads ? loading() : data.threads.length ? `<ul class="talk-people">${data.threads.map(personRow).join('')}</ul>`
    : `${none(tr('Cuando alguien entre a tu equipo, aquí podrán escribirse.', 'Once someone joins your team, you can write to each other here.'))}<a class="btn btn-outline btn-small" href="#organization">${tr('Invitar al equipo', 'Invite your team')}</a>`);
function chatView() {
    if (!directs()) {
        return head(tr('Chat con el director', 'Chat with your director'), tr(`Escríbele a quien dirige ${esc(space().name)}. Lo leen las personas que dirigen; el resto del equipo no lo ve.`, `Write to whoever runs ${esc(space().name)}. The directors can read it; the rest of the team can’t.`)) + conversation(tr('Dirección', 'Directors'));
    }
    const person = data.threads?.find((row) => row.id === now.id);
    return head(tr('Chat con tu equipo', 'Chat with your team'), tr('Una conversación con cada persona. La ven esa persona y quienes dirigen.', 'One conversation with each person. That person and the directors can see it.'))
        + `<div class="talk-split${now.id ? ' has-open' : ''}"><nav class="campus-box talk-side" aria-label="${tr('Personas', 'People')}" id="talk-threads">${threadList()}</nav>
        <div>${now.id ? `<a class="dir-back talk-back" href="${href()}">${tools.icon('back')} ${tr('Todas las personas', 'Everyone')}</a>${!data.threads || person ? conversation(esc(person?.name ?? '')) : none(tr('Esta persona ya no está en tu equipo.', 'This person is no longer on your team.'))}`
        : `<div class="campus-box talk-box is-empty">${none(tr('Elige a una persona para leer o escribirle.', 'Choose a person to read or write to them.'))}</div>`}</div></div>`;
}

// ---------- Dibujar y pedir ----------

const nowhere = () => head(tr('Chat del equipo', 'Team chat'), tr('Es una sección de los equipos. Tu cuenta no está en el equipo de ninguna organización.', 'This section is for teams. Your account isn’t on any organization’s team.'));
const body = () => (!now.org ? nowhere() : failed ? `${head(tr('No se pudo cargar', 'It couldn’t load'), esc(failed))}${button('data-talk-retry', tr('Volver a intentarlo', 'Try again'))}` : chatView());
const toEnd = () => { const box = document.querySelector('.talk-log'); if (box) box.scrollTop = box.scrollHeight; };
function paint() {
    if (!$('talk-body')) return;
    $('talk-body').innerHTML = body();
    toEnd();
}
// Lo nuevo entra sin tocar lo que se está escribiendo; quien subió a leer lo anterior se queda donde estaba.
function paintLive() {
    const live = $('talk-live');
    if (!live) return paint();
    const atEnd = live.scrollHeight - live.scrollTop - live.clientHeight < 60;
    live.innerHTML = log();
    if (atEnd) toEnd();
    if ($('talk-threads') && !$('talk-threads').contains(document.activeElement)) $('talk-threads').innerHTML = threadList();
}
const mark = (value) => JSON.stringify(value ?? null);

async function load({ quiet = false } = {}) {
    clearTimeout(timer);
    if (!now.org) return;
    const run = ++turn;
    const { id } = now;
    const before = mark(data);
    const hadShape = Boolean((!directs() || data.threads) && (data.messages || directs() && !id));
    try {
        const next = { ...data };
        const who = directs() ? id : 'me';
        const [people, chat] = await Promise.all([directs() ? api('GET', '/messages') : null, who ? api('GET', `/messages/${part(who)}`) : null]);
        if (people) next.threads = people.threads;
        if (chat) {
            // Los anteriores que ya se habían traído se conservan arriba.
            const first = data.messages?.findIndex((row) => row.id === chat.messages[0]?.id) ?? -1;
            Object.assign(next, first > 0 ? { messages: [...data.messages.slice(0, first), ...chat.messages] } : chat);
        }
        if (run !== turn) return;
        [data, failed] = [next, ''];
        await markRead(run);
        if (run !== turn) return;
        if (!hadShape) paint(); else if (mark(data) !== before) paintLive();
    } catch (error) {
        if (run !== turn) return;
        if (!hadShape || error.status === 404) { failed = error.message; paint(); return; }
        if (!quiet) tools.toast(esc(error.message), { tone: 'error' });
    }
    timer = setTimeout(watch, EVERY);
}
function watch() {
    if (!$('talk-body')) return;
    if (document.hidden) { timer = setTimeout(watch, EVERY); return; }
    load({ quiet: true });
}
async function markRead(run) {
    const own = directs() ? data.threads.find((row) => row.id === now.id) : null;
    const pending = directs() ? own?.unread : unread.messages || !data.read;
    if (pending && !document.hidden && data.messages) {
        await api('PUT', `/messages/${part(directs() ? now.id : 'me')}/read`, {});
        if (run !== turn) return;
        if (own) own.unread = 0;
        data.read = true;
    }
    paintUnread({ messages: directs() ? data.threads.reduce((sum, row) => sum + row.unread, 0) : 0 });
}

function open(route) {
    const org = space()?.id ?? '';
    const [first, second] = route.rest;
    const id = (first === org ? second : first) ?? '';
    if (now.org !== org || now.id !== id) {
        // La lista de personas se conserva al pasar de una conversación a otra.
        data = now.org === org ? { threads: data.threads } : {};
        [now, failed] = [{ org, id }, ''];
    }
    return `<div id="talk-body">${body()}</div>`;
}
export const TEAM_TALK = {
    mensajes: { name: () => (directs() ? tr('Chat con tu equipo', 'Chat with your team') : tr('Chat con el director', 'Chat with your director')), view: (items, route) => open(route), ready() { toEnd(); load(); } }
};

// ---------- Acciones ----------

async function run(node, words, work, failedAt = $('talk-status')) {
    const ready = working(node, words);
    if (failedAt) failedAt.textContent = '';
    try { await work(); return true; } catch (error) {
        if (failedAt?.isConnected) failedAt.textContent = error.message; else tools.toast(esc(error.message), { tone: 'error' });
        return false;
    } finally { ready(); }
}

async function sendText(form) {
    const field = form.elements.body;
    const place = { ...now };
    if (!field.value.trim()) { $('talk-status').textContent = tr('Escribe un mensaje.', 'Write a message.'); field.focus(); shake(field); return; }
    const done = await run(form.querySelector('[type="submit"]'), tr('Enviando…', 'Sending…'), () => api('POST', `/messages/${part(directs() ? place.id : 'me')}`, { body: field.value }));
    if (!done) return;
    typed.delete(place.id);
    if (now.id !== place.id || now.org !== place.org) return;
    field.value = '';
    await load();
    toEnd();
    field.focus();
}

export function setupTeamTalk(shared) {
    tools = shared;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && $('talk-body')) load({ quiet: true }); });
    document.addEventListener('input', ({ target }) => {
        if (target.closest?.('#talk-body form')) typed.set(now.id, target.value);
    });
    document.addEventListener('keydown', (event) => {
        // En el celular, Enter baja de línea, como en los demás chats.
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !event.target.matches?.('.talk-form textarea') || matchMedia('(pointer: coarse)').matches) return;
        event.preventDefault();
        event.target.form.requestSubmit();
    });
    document.addEventListener('submit', (event) => {
        const form = event.target.closest?.('#talk-body form');
        if (!form) return;
        event.preventDefault();
        if (!form.querySelector('[aria-busy="true"]')) sendText(form);
    });
    document.addEventListener('click', async (event) => {
        const node = event.target.closest?.('#talk-body button');
        if (!node) return;
        const does = (name) => name in node.dataset;
        if (does('talkRetry')) { failed = ''; paint(); load(); }
        if (does('talkMore')) {
            const who = directs() ? now.id : 'me';
            await run(node, tr('Cargando…', 'Loading…'), async () => {
                const older = await api('GET', `/messages/${part(who)}?before=${encodeURIComponent(data.messages[0].id)}`);
                const box = $('talk-live');
                const from = box.scrollHeight - box.scrollTop;
                data = { ...data, more: older.more, messages: [...older.messages, ...data.messages] };
                box.innerHTML = log();
                box.scrollTop = box.scrollHeight - from;
            });
        }
    });
}
