// Lo que un equipo se dice (#team-chat y #ideas). El chat es de cada persona con quienes dirigen; en la lluvia de ideas, quien dirige publica
// y todo el equipo comenta. Aquí están los datos, lo que se dibuja y las acciones de las dos secciones.
import { $, tr, esc } from './ui.js';
import { backend } from './data.js';
import { api as serverApi } from './backend.js';
import { demoTeamApi } from './demo-team.js';
import { ask } from './ask.js';
import { shake, working } from './feel.js';
import { count, locale } from './campus-kit.js';
import { face, none } from './campus-team-kit.js';
import { directs, space } from './campus-space.js';

const EVERY = 10_000; // cada cuánto se pregunta por lo nuevo con la sección a la vista
let tools = null;
let now = { part: '', org: '', id: '' }; // la sección abierta, su organización y la conversación o la idea
let data = {}; // threads, messages, more, ideas, idea
let failed = '';
let writing = ''; // el formulario de una idea abierto: 'new' o 'edit'
let changing = ''; // el comentario propio que se está corrigiendo
let unread = { messages: 0, ideas: 0 };
let timer = 0;
let turn = 0;
const typed = new Map(); // lo escrito sin enviar, por conversación o idea

const api = (method, rest, body) => { const url = `/api/me/organizations/${encodeURIComponent(now.org)}${rest}`; return backend ? serverApi(method, url, body) : demoTeamApi(method, url, body, tools.items()); };
const part = (...ids) => ids.map(encodeURIComponent).join('/');
const href = (...ids) => `#${now.part === 'ideas' ? 'ideas' : 'team-chat'}/${part(now.org, ...ids)}`;
const lines = (text) => esc(text).replace(/\n/g, '<br>');
function when(value) {
    const date = new Date(value);
    const today = date.toDateString() === new Date().toDateString();
    return `<time datetime="${esc(value)}">${new Intl.DateTimeFormat(locale(), today ? { timeStyle: 'short' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date)}</time>`;
}
const head = (title, sub, extra = '') => `<div class="campus-page-head talk-head"><div><h1 id="view-title">${title}</h1><p class="campus-sub">${sub}</p></div>${extra}</div>`;
const button = (attrs, text, about = '') => `<button class="btn btn-outline btn-small" type="button" ${attrs}>${text}${about ? `<span class="sr-only">: ${esc(about)}</span>` : ''}</button>`;
const loading = () => `<p class="muted" role="status">${tr('Consultando…', 'Checking…')}</p>`;
const edited = () => ` · ${tr('editado', 'edited')}`;
const composer = (key, label, max, action, hint = '') => `<form class="talk-form" data-talk-form="${key}" novalidate><label for="talk-text">${label}</label>
    <div><textarea id="talk-text" name="body" rows="2" maxlength="${max}">${esc(typed.get(`${key}:${now.id}`) ?? '')}</textarea><button class="btn btn-primary" type="submit">${action}</button></div>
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
    ${composer('message', tr('Tu mensaje', 'Your message'), 2000, tr('Enviar', 'Send'), tr('Enter envía. Mayús + Enter baja de línea.', 'Enter sends. Shift + Enter adds a line.'))}</section>`;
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

// ---------- Lluvia de ideas ----------

const commentsText = (total) => (total ? count(total, 'comentario', 'comentarios', 'comment', 'comments') : tr('Sin comentarios', 'No comments yet'));
const closedTag = (row) => (row.closed ? ` <span class="team-group">${tr('Cerrada', 'Closed')}</span>` : '');
const byline = (row) => `${esc(row.author ?? tr('Dirección', 'Director'))} · ${when(row.at)}${row.edited ? edited() : ''}`;
function ideaForm(row = null) {
    const key = `idea:${row?.id ?? 'new'}`;
    const draft = typed.get(key) ?? { title: row?.title ?? '', body: row?.body ?? '' };
    return `<form class="campus-box dir-box notice-form" id="talk-idea" data-key="${esc(key)}" novalidate><h2>${row ? tr('Editar la idea', 'Edit the idea') : tr('Nueva lluvia de ideas', 'New brainstorm')}</h2>
        <div class="profile-field"><label for="idea-title">${tr('Pregunta o tema', 'Question or topic')}</label><input id="idea-title" name="title" type="text" maxlength="120" value="${esc(draft.title)}" placeholder="${tr('Por ejemplo: ¿Qué hacemos los días de lluvia?', 'For example: What do we do on rainy days?')}"></div>
        <div class="profile-field"><label for="idea-body">${tr('Detalles (opcional)', 'Details (optional)')}</label><textarea id="idea-body" name="body" rows="4" maxlength="3000">${esc(draft.body)}</textarea></div>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${row ? tr('Guardar cambios', 'Save changes') : tr('Publicar para el equipo', 'Post to the team')}</button>${button('data-talk-cancel', tr('Cancelar', 'Cancel'))}<p class="profile-status" id="talk-status" role="status"></p></div></form>`;
}
const ideaCard = (row) => `<li><a class="campus-box idea-card" href="${href(row.id)}"><strong>${esc(row.title)}</strong>${row.body ? `<p>${esc(row.body)}</p>` : ''}<small>${byline(row)}${closedTag(row)}</small><span>${tools.icon('chat')} ${commentsText(row.comments)}</span></a></li>`;
function commentRow(row, open) {
    if (row.id === changing) {
        return `<li class="idea-comment" data-comment="${esc(row.id)}"><form data-talk-change novalidate><label class="sr-only" for="comment-text">${tr('Tu comentario', 'Your comment')}</label><textarea id="comment-text" name="body" rows="3" maxlength="1000">${esc(row.body)}</textarea>
            <div class="profile-actions"><button class="btn btn-primary btn-small" type="submit">${tr('Guardar', 'Save')}</button>${button('data-comment-cancel', tr('Cancelar', 'Cancel'))}</div></form></li>`;
    }
    const actions = `${row.mine && open ? button('data-comment-edit', tr('Editar', 'Edit'), row.body.slice(0, 40)) : ''}${row.mine || directs() ? button('data-comment-delete', tr('Borrar', 'Delete'), row.body.slice(0, 40)) : ''}`;
    return `<li class="idea-comment" data-comment="${esc(row.id)}">${face(row.author)}<div><small><strong>${row.mine ? tr('Tú', 'You') : esc(row.author)}</strong>${row.director ? ` · ${tr('Dirección', 'Director')}` : ''} · ${when(row.at)}${row.edited ? edited() : ''}</small><p>${lines(row.body)}</p>${actions ? `<span class="org-actions">${actions}</span>` : ''}</div></li>`;
}
const commentList = ({ comments, closed }) => `<h2 id="talk-comments" tabindex="-1">${commentsText(comments.length)}</h2>${comments.length ? `<ol class="idea-comments">${comments.map((row) => commentRow(row, !closed)).join('')}</ol>` : closed ? '' : none(tr('Sé la primera persona en comentar.', 'Be the first to comment.'))}`;
function ideasView() {
    const title = tr('Lluvia de ideas', 'Brainstorm');
    if (now.id) {
        const { idea } = data;
        const back = `<a class="dir-back" href="${href()}">${tools.icon('back')} ${title}</a>`;
        if (!idea) return `${back}<div class="campus-page-head"><h1 id="view-title">${title}</h1></div>${loading()}`;
        if (writing === 'edit') return `${back}<div class="idea-head"><h1 id="view-title">${esc(idea.title)}</h1></div>${ideaForm(idea)}`;
        return `${back}<article class="campus-box idea-post"><div class="idea-head"><h1 id="view-title">${esc(idea.title)}</h1><p class="campus-sub">${byline(idea)}${closedTag(idea)}</p></div>${idea.body ? `<p>${lines(idea.body)}</p>` : ''}
            ${directs() ? `<div class="org-actions">${button('data-idea-edit', tr('Editar', 'Edit'))}${button('data-idea-close', idea.closed ? tr('Volver a abrir', 'Reopen') : tr('Cerrar comentarios', 'Close comments'))}${button('data-idea-delete', tr('Borrar', 'Delete'))}</div>` : ''}</article>
            <section class="campus-box talk-box" aria-labelledby="talk-comments"><div id="talk-live">${commentList(idea)}</div>${idea.closed ? `<p class="dir-note">${tr('Esta idea está cerrada: se puede leer, pero ya no recibe comentarios.', 'This idea is closed: you can read it, but it no longer takes comments.')}</p>` : composer('comment', tr('Tu comentario', 'Your comment'), 1000, tr('Comentar', 'Comment'), tr('Lo ve todo el equipo, con tu nombre.', 'The whole team sees it, with your name.'))}</section>`;
    }
    return head(title, directs() ? tr('Publica una pregunta o un tema: todo tu equipo lo ve y comenta.', 'Post a question or a topic: your whole team sees it and can comment.') : tr('Los temas que abre quien dirige. Entra y deja tu idea.', 'The topics your director opens. Go in and leave your idea.'),
        directs() && writing !== 'new' ? `<button class="btn btn-primary" type="button" data-idea-new>${tools.icon('plus')} ${tr('Nueva idea', 'New idea')}</button>` : '')
        + (writing === 'new' ? ideaForm() : '')
        + (!data.ideas ? loading() : data.ideas.length ? `<ul class="idea-list">${data.ideas.map(ideaCard).join('')}</ul>`
            : writing === 'new' ? '' : `<div class="campus-empty is-row"><p>${directs() ? tr('Todavía no has abierto ninguna. Pregúntale algo a tu equipo.', 'You haven’t opened any yet. Ask your team something.') : tr('Quien dirige todavía no ha abierto ninguna. Cuando lo haga, te avisamos.', 'Your director hasn’t opened any yet. We’ll let you know when they do.')}</p></div>`);
}

// ---------- Dibujar y pedir ----------

const nowhere = () => head(now.part === 'ideas' ? tr('Lluvia de ideas', 'Brainstorm') : tr('Chat del equipo', 'Team chat'), tr('Es una sección de los equipos. Tu cuenta no está en el equipo de ninguna organización.', 'This section is for teams. Your account isn’t on any organization’s team.'));
const body = () => (!now.org ? nowhere() : failed ? `${head(tr('No se pudo cargar', 'It couldn’t load'), esc(failed))}${button('data-talk-retry', tr('Volver a intentarlo', 'Try again'))}` : now.part === 'ideas' ? ideasView() : chatView());
const toEnd = () => { const box = document.querySelector('.talk-log'); if (box) box.scrollTop = box.scrollHeight; };
function paint(focus = '') {
    if (!$('talk-body')) return;
    $('talk-body').innerHTML = body();
    toEnd();
    if (focus) $(focus)?.focus();
}
// Lo nuevo entra sin tocar lo que se está escribiendo; quien subió a leer lo anterior se queda donde estaba.
function paintLive() {
    const live = $('talk-live');
    if (!live) return paint();
    const atEnd = live.scrollHeight - live.scrollTop - live.clientHeight < 60;
    if (now.part === 'ideas') { if (!changing) live.innerHTML = commentList(data.idea); } else live.innerHTML = log();
    if (atEnd) toEnd();
    if ($('talk-threads') && !$('talk-threads').contains(document.activeElement)) $('talk-threads').innerHTML = threadList();
}
const mark = (value) => JSON.stringify(value ?? null);

async function load({ quiet = false } = {}) {
    clearTimeout(timer);
    if (!now.org) return;
    const run = ++turn;
    const { part: section, id } = now;
    const before = mark(data);
    const hadShape = section === 'ideas' ? Boolean(id ? data.idea : data.ideas) : Boolean((!directs() || data.threads) && (data.messages || directs() && !id));
    try {
        const next = { ...data };
        if (section === 'ideas') {
            if (id) next.idea = (await api('GET', `/ideas/${part(id)}`)).idea; else next.ideas = (await api('GET', '/ideas')).ideas;
        } else {
            const who = directs() ? id : 'me';
            const [people, chat] = await Promise.all([directs() ? api('GET', '/messages') : null, who ? api('GET', `/messages/${part(who)}`) : null]);
            if (people) next.threads = people.threads;
            if (chat) {
                // Los anteriores que ya se habían traído se conservan arriba.
                const first = data.messages?.findIndex((row) => row.id === chat.messages[0]?.id) ?? -1;
                Object.assign(next, first > 0 ? { messages: [...data.messages.slice(0, first), ...chat.messages] } : chat);
            }
        }
        if (run !== turn) return;
        [data, failed] = [next, ''];
        if (section === 'ideas') { if (!id) paintUnread({ ideas: 0 }); } else await markRead(run);
        if (run !== turn) return;
        if (mark(data) !== before || !hadShape) { if (hadShape && writing !== 'edit' && !(section === 'ideas' && (!id || closedChanged(before)))) paintLive(); else if (!hadShape || !writing) paint(); }
    } catch (error) {
        if (run !== turn) return;
        if (!hadShape || error.status === 404) { failed = error.message; paint(); return; }
        if (!quiet) tools.toast(esc(error.message), { tone: 'error' });
    }
    timer = setTimeout(watch, EVERY);
}
// Editar o cerrar la idea cambia también lo de arriba, no solo los comentarios.
const closedChanged = (before) => { const { idea } = JSON.parse(before); return ['title', 'body', 'closed'].some((key) => idea?.[key] !== data.idea?.[key]); };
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

function open(section, route) {
    const org = space()?.id ?? '';
    const [first, second] = route.rest;
    const id = (first === org ? second : first) ?? '';
    if (now.part !== section || now.org !== org || now.id !== id) {
        // La lista de personas se conserva al pasar de una conversación a otra.
        data = now.part === section && now.org === org && section === 'mensajes' ? { threads: data.threads } : {};
        [now, failed, writing, changing] = [{ part: section, org, id }, '', '', ''];
    }
    return `<div id="talk-body">${body()}</div>`;
}
const section = (name, title) => ({ name: title, view: (items, route) => open(name, route), ready() { toEnd(); load(); } });
export const TEAM_TALK = {
    mensajes: section('mensajes', () => (directs() ? tr('Chat con tu equipo', 'Chat with your team') : tr('Chat con el director', 'Chat with your director'))),
    ideas: section('ideas', () => tr('Lluvia de ideas', 'Brainstorm'))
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
const sure = (title, text) => ask({ icon: 'delete', title, text, cancel: tr('Conservar', 'Keep it'), options: [{ value: true, label: tr('Borrar', 'Delete'), tone: 'danger' }] });

async function sendText(form) {
    const field = form.elements.body;
    const key = form.dataset.talkForm;
    const place = { ...now };
    if (!field.value.trim()) { $('talk-status').textContent = key === 'message' ? tr('Escribe un mensaje.', 'Write a message.') : tr('Escribe un comentario.', 'Write a comment.'); field.focus(); shake(field); return; }
    const url = key === 'message' ? `/messages/${part(directs() ? now.id : 'me')}` : `/ideas/${part(now.id)}/comments`;
    const done = await run(form.querySelector('[type="submit"]'), tr('Enviando…', 'Sending…'), () => api('POST', url, { body: field.value }));
    if (!done) return;
    typed.delete(`${key}:${place.id}`);
    if (now.id !== place.id || now.part !== place.part) return;
    field.value = '';
    await load();
    toEnd();
    field.focus();
}
async function saveIdea(form) {
    const values = { title: form.elements.title.value, body: form.elements.body.value };
    if (values.title.trim().length < 3) { $('talk-status').textContent = tr('Escribe un título de al menos 3 letras.', 'Enter a title of at least 3 letters.'); form.elements.title.focus(); shake(form.elements.title); return; }
    const editing = writing === 'edit';
    const done = await run(form.querySelector('[type="submit"]'), editing ? tr('Guardando…', 'Saving…') : tr('Publicando…', 'Posting…'), () => (editing ? api('PUT', `/ideas/${part(now.id)}`, { ...values, closed: data.idea.closed }) : api('POST', '/ideas', values)));
    if (!done) return;
    typed.delete(form.dataset.key);
    writing = '';
    data = {};
    tools.toast(editing ? tr('Cambios guardados.', 'Changes saved.') : tr('Publicada. Tu equipo ya la puede ver.', 'Posted. Your team can see it now.'));
    await load();
    paint();
    $('view-title')?.setAttribute('tabindex', '-1');
    $('view-title')?.focus({ preventScroll: true });
}

export function setupTeamTalk(shared) {
    tools = shared;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && $('talk-body')) load({ quiet: true }); });
    document.addEventListener('input', ({ target }) => {
        const form = target.closest?.('#talk-body form');
        if (!form) return;
        if (form.dataset.talkForm) typed.set(`${form.dataset.talkForm}:${now.id}`, target.value);
        else if (form.id === 'talk-idea') typed.set(form.dataset.key, { title: form.elements.title.value, body: form.elements.body.value });
    });
    document.addEventListener('keydown', (event) => {
        // En el celular, Enter baja de línea, como en los demás chats.
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !event.target.matches?.('[data-talk-form="message"] textarea') || matchMedia('(pointer: coarse)').matches) return;
        event.preventDefault();
        event.target.form.requestSubmit();
    });
    document.addEventListener('submit', async (event) => {
        const form = event.target.closest?.('#talk-body form');
        if (!form) return;
        event.preventDefault();
        if (form.querySelector('[aria-busy="true"]')) return;
        if (form.id === 'talk-idea') return saveIdea(form);
        if (form.dataset.talkForm) return sendText(form);
        const id = changing;
        const text = form.elements.body.value;
        if (!text.trim()) { shake(form.elements.body); form.elements.body.focus(); return; }
        if (await run(form.querySelector('[type="submit"]'), tr('Guardando…', 'Saving…'), () => api('PUT', `/ideas/${part(now.id, 'comments', id)}`, { body: text }))) { changing = ''; await load(); paintLive(); $('talk-comments')?.focus(); }
    });
    document.addEventListener('click', async (event) => {
        const node = event.target.closest?.('#talk-body button');
        if (!node) return;
        const does = (name) => name in node.dataset;
        const comment = node.closest('[data-comment]')?.dataset.comment;
        if (does('talkRetry')) { failed = ''; paint(); load(); }
        if (does('ideaNew')) { writing = 'new'; paint('idea-title'); }
        if (does('ideaEdit')) { writing = 'edit'; paint('idea-title'); }
        if (does('talkCancel')) { typed.delete($('talk-idea').dataset.key); writing = ''; paint(); document.querySelector('[data-idea-new], [data-idea-edit]')?.focus(); }
        if (does('commentEdit')) { changing = comment; $('talk-live').innerHTML = commentList(data.idea); $('comment-text').focus(); }
        if (does('commentCancel')) { changing = ''; paintLive(); $('talk-comments').focus(); }
        if (does('ideaClose')) {
            const { title, body: text, closed } = data.idea;
            if (await run(node, tr('Guardando…', 'Saving…'), () => api('PUT', `/ideas/${part(now.id)}`, { title, body: text, closed: !closed }))) { await load(); paint(); document.querySelector('[data-idea-close]')?.focus(); }
        }
        if (does('ideaDelete') && await sure(tr('¿Borrar esta idea?', 'Delete this idea?'), tr('Se borra con todos los comentarios del equipo. No se puede deshacer.', 'It will be deleted with all of the team’s comments. This can’t be undone.'))) {
            if (await run(node, tr('Borrando…', 'Deleting…'), () => api('DELETE', `/ideas/${part(now.id)}`))) { tools.toast(tr('Idea borrada.', 'Idea deleted.')); location.hash = href(); }
        }
        if (does('commentDelete') && await sure(tr('¿Borrar este comentario?', 'Delete this comment?'), tr('No se puede deshacer.', 'This can’t be undone.'))) {
            if (await run(node, tr('Borrando…', 'Deleting…'), () => api('DELETE', `/ideas/${part(now.id, 'comments', comment)}`))) { await load(); $('talk-comments')?.focus(); }
        }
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
