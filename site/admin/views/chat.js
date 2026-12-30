// Vista del chat con los estudiantes: la lista de conversaciones, la que está abierta y las respuestas guardadas.
import { adminValue } from '../../js/addresses.js';
import { esc, fileSize, plural } from '../core/format.js';
import { field, select, head, emptyArt } from '../core/html.js';
import { icon } from '../core/icons.js';
import { FILE_EXTENSIONS } from '../../js/coursework-rules.js';
import { handoffBand } from './team.js';
import { tr, lang, locale, named } from '../core/language.js';

export const MAX_MESSAGE = 2000;
const ACCEPT = FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',');
const COUNT_FROM = 1800; // desde aquí se dice cuántas letras quedan
const TOGETHER = 5 * 60_000; // mensajes seguidos de la misma persona que se dibujan juntos

// Filtros de la lista: [dirección, estado en el servidor, nombre].
export const FILTERS = [['sin-responder', 'waiting', tr('Sin responder', 'Unanswered')], ['abiertas', 'open', tr('Abiertas', 'Open')], ['cerradas', 'closed', tr('Cerradas', 'Closed')], ['administracion', 'escalated', tr('Con la administración', 'With administrators')], ['todas', 'all', tr('Todas', 'All')]];
// Lo que se pasó a la administración, según quién lo mira. `answers`: esta cuenta es de la administración.
const passedTo = (answers) => (answers ? tr('Para la administración', 'For administrators') : FILTERS[3][2]);
export const stateOf = (slug) => FILTERS.find((filter) => filter[0] === slug)?.[1] ?? null;
export const slugOf = (state) => FILTERS.find((filter) => filter[1] === state)?.[0] ?? FILTERS[0][0];

const svg = (paths) => `<svg class="chat-icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICONS = {
    back: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
    send: svg('<path d="M4.5 12 20 4.5 15 20l-3.4-6.4Z"/><path d="M11.6 13.6 20 4.5"/>'),
    clip: svg('<path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6"/>'),
    saved: svg('<path d="M4 5.5h16v11h-9l-4.5 3.5v-3.5H4Z"/><path d="M8 9.5h8M8 12.8h5"/>'),
    seen: svg('<path d="m2.5 12.5 4.5 4.5L16 7.5M11.5 16l1 1 9-9.5"/>'),
    sent: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    warn: svg('<path d="M12 4 2.8 19.5h18.4Z"/><path d="M12 10v4.5M12 17h.01"/>'),
    down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
    info: svg('<path d="M4 6.5h16M4 12h16M4 17.5h10"/>'),
    course: svg('<path d="M3 6.5C5.5 5 8.5 5 12 7c3.5-2 6.5-2 9-.5v12c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5Z"/><path d="M12 7v12"/>'),
    order: svg('<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8.5h6M9 12.5h6"/>'),
    feedback: svg('<path d="M4 5.5h16v11H11l-4.5 3.5v-3.5H4z"/>')
};

export const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] || tr('la persona', 'this person');
const initials = (name) => String(name ?? '').trim().split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?';
const avatar = (name, online) => `<span class="chat-avatar${online ? ' is-online' : ''}" aria-hidden="true">${esc(initials(name))}</span>`;

// ---------- Fechas ----------

const dayStart = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const daysAgo = (iso, now) => Math.round((dayStart(now) - dayStart(new Date(iso))) / 86_400_000);
const format = (options) => { const formatter = new Intl.DateTimeFormat(locale(), options); return (iso) => formatter.format(new Date(iso)); };
const hour = format({ hour: 'numeric', minute: '2-digit' });
const weekday = format({ weekday: 'long' });
const shortDate = format({ day: 'numeric', month: 'short' });
const shortDateYear = format({ day: 'numeric', month: 'short', year: 'numeric' });
const monthYear = format({ month: 'short', year: 'numeric' });
const longDate = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fullDate = format({ dateStyle: 'long', timeStyle: 'short' });
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const today = () => tr('Hoy', 'Today');
const yesterday = () => tr('Ayer', 'Yesterday');

// En la lista: la hora si fue hoy; si no, «ayer», el día de la semana o la fecha.
export function shortTime(iso, now = new Date()) {
    if (!iso) return '';
    const days = daysAgo(iso, now);
    if (days <= 0) return hour(iso);
    if (days === 1) return yesterday();
    if (days < 7) return sentence(weekday(iso));
    return new Date(iso).getFullYear() === now.getFullYear() ? shortDate(iso) : shortDateYear(iso);
}
export function dayTitle(iso, now = new Date()) {
    const days = daysAgo(iso, now);
    return days <= 0 ? today() : days === 1 ? yesterday() : sentence(longDate(iso));
}

// ---------- Lista ----------

export const availability = (available) => `<button class="chat-switch" type="button" role="switch" id="chat-available" aria-checked="${available}" aria-describedby="chat-available-note">
    <i aria-hidden="true"></i><span><strong>${available ? tr('Disponible', 'Available') : tr('No disponible', 'Not available')}</strong><small id="chat-available-note">${available ? tr('El campus dice «En línea ahora» mientras tengas el panel abierto.', 'The campus says “Online now” while you have the panel open.') : tr('No cuentas como en línea. Los mensajes te llegan igual.', 'You don’t show as online. You still get the messages.')}</small></span></button>`;

const filterLink = (base, state, counts) => ([slug, key, label]) => `<a class="chat-filter" href="${base}?status=${adminValue('estado', slug)}"${key === state ? ' aria-current="true"' : ''}>${label}${counts ? ` <span>${counts[key]}</span>` : ''}</a>`;
// El filtro de la administración sale solo si tiene algo.
export const filters = ({ id, state, counts, answers = false }) => FILTERS.filter(([, key]) => key !== 'escalated' || counts?.escalated || key === state).map(([slug, key, label]) => [slug, key, key === 'escalated' ? passedTo(answers) : label]).map(filterLink(id ? `#/chat/${encodeURIComponent(id)}` : '#/chat', state, counts)).join('');

// Quién del equipo la lleva.
const handledBy = ({ name }) => tr(`Atiende ${esc(name ?? 'alguien del equipo')}`, `Handled by ${esc(name ?? 'someone on the team')}`);

const row = (chat, active, now, answers) => `<li><a class="chat-row${chat.waiting ? ' is-waiting' : ''}" href="#/chat/${encodeURIComponent(chat.id)}" data-row="${esc(chat.id)}"${chat.id === active ? ' aria-current="true"' : ''}>${avatar(chat.name, chat.online)}
    <span class="chat-row-name">${esc(chat.name)}${chat.online ? `<span class="sr-only">, ${tr('en línea', 'online')}</span>` : ''}</span><time datetime="${esc(chat.lastAt)}" title="${esc(chat.lastAt ? fullDate(chat.lastAt) : '')}">${esc(shortTime(chat.lastAt, now))}</time>
    <span class="chat-row-text">${chat.lastFromTeam ? tr('Equipo: ', 'Team: ') : ''}${esc(chat.lastBody)}</span>${chat.unread ? `<span class="chat-unread">${chat.unread}<span class="sr-only"> ${tr('sin leer', 'unread')}</span></span>` : chat.waiting ? `<span class="chat-dot"><span class="sr-only">${tr('Sin responder', 'Unanswered')}</span></span>` : ''}
    ${chat.assignedTo || chat.escalatedAt || chat.notes || chat.status === 'closed' ? `<span class="chat-row-note">${[chat.status === 'closed' ? tr('Cerrada', 'Closed') : '', chat.escalatedAt ? passedTo(answers) : '', chat.assignedTo ? handledBy(chat.assignedTo) : '', chat.notes ? plural(chat.notes, ...tr(['nota', 'notas'], ['note', 'notes'])) : ''].filter(Boolean).join(' · ')}</span>` : ''}</a></li>`;

function emptyList({ id, state, q, counts }) {
    if (q) return `<p class="chat-list-empty">${tr(`Nadie coincide con «${esc(q)}»${state === 'all' ? '' : ' en este filtro'}.`, `Nobody matches “${esc(q)}”${state === 'all' ? '' : ' in this filter'}.`)}</p>`;
    if (!counts.all) return `<p class="chat-list-empty">${tr('Todavía no hay conversaciones. Cuando un estudiante escriba desde su campus, aparece aquí.', 'There are no conversations yet. When a student writes from their campus, it shows up here.')}</p>`;
    const text = { waiting: tr('Nadie espera respuesta.', 'Nobody is waiting for a reply.'), open: tr('No hay conversaciones abiertas.', 'There are no open conversations.'), closed: tr('No hay conversaciones cerradas.', 'There are no closed conversations.'),
        escalated: tr('No hay conversaciones esperando a la administración.', 'No conversations are waiting for an administrator.') }[state];
    const next = state === 'waiting' && counts.open ? ['abiertas', tr(`Ver las abiertas (${counts.open})`, `View open ones (${counts.open})`)] : ['todas', tr(`Ver todas (${counts.all})`, `View all (${counts.all})`)];
    return `<p class="chat-list-empty">${text}<br><a href="${id ? `#/chat/${encodeURIComponent(id)}` : '#/chat'}?status=${adminValue('estado', next[0])}">${next[1]}</a></p>`;
}

export function chatList({ list, id = null, state, q = '', answers = false, now = new Date() }) {
    if (!list) return `<p class="chat-list-empty">${tr('Cargando…', 'Loading…')}</p>`;
    if (!list.chats.length) return emptyList({ id, state, q, counts: list.counts });
    return `<ul>${list.chats.map((chat) => row(chat, id, now, answers)).join('')}</ul>${list.total > list.chats.length ? `<button class="adm-btn ghost sm" type="button" id="chat-more-rows">${tr('Ver más', 'Show more')} (${list.total - list.chats.length})</button>` : ''}`;
}

const searchText = (byEmail) => (byEmail ? tr('Buscar por nombre o correo', 'Search by name or email address') : tr('Buscar por nombre', 'Search by name'));

export const chatPage = ({ id = null, state, q = '', list = null, available, byEmail, answers = false }) => `${head('Chat', tr('Dudas de los estudiantes, en vivo.', 'Questions from students, live.'), availability(available))}
    <div class="chat${id ? ' is-open' : ''}"><section class="chat-side" aria-label="${tr('Conversaciones', 'Conversations')}">
        <nav class="chat-filters" id="chat-filters" aria-label="${tr('Filtrar conversaciones', 'Filter conversations')}">${filters({ id, state, counts: list?.counts, answers })}</nav>
        <form role="search" id="chat-search"><label><span class="sr-only">${searchText(byEmail)}</span>${icon('buscar')}<input type="search" name="q" value="${esc(q)}" placeholder="${searchText(byEmail)}" maxlength="120" autocomplete="off"></label></form>
        <div class="chat-list" id="chat-list">${chatList({ list, id, state, q, answers })}</div></section>
    <section class="chat-open" id="chat-open" aria-label="${tr('Conversación', 'Conversation')}">${id || !list ? `<p class="chat-blank adm-muted">${tr('Cargando…', 'Loading…')}</p>` : blank({ list })}</section><p class="sr-only" id="chat-says" role="status"></p></div>`;

// Sin ninguna abierta: la que lleva más tiempo esperando y lo demás por atender. `messages`: mensajes del formulario sin atender (null si no los ve).
export function blank({ list, messages = null, now = new Date() }) {
    const { next, counts } = list;
    const main = next ? `<h2>${tr(`${esc(next.name)} es quien más ha esperado`, `${esc(next.name)} has waited the longest`)}</h2>
        <blockquote>${esc(tr(`«${next.lastBody}»`, `“${next.lastBody}”`))}</blockquote><p class="adm-muted adm-small">${esc(dayTitle(next.lastAt, now))}, ${esc(hour(next.lastAt))}</p>
        <a class="adm-btn" href="#/chat/${encodeURIComponent(next.id)}">${tr('Abrir la conversación', 'Open the conversation')}</a>`
        : `<h2>${counts.all ? tr('Nadie espera respuesta', 'Nobody is waiting for a reply') : tr('Todavía no hay conversaciones', 'No conversations yet')}</h2><p class="adm-muted">${counts.all ? tr('Elige una conversación de la lista para leerla o seguirla.', 'Choose a conversation from the list to read it or pick it up again.') : tr('Mientras tanto, puedes dejar listas las respuestas que más vas a usar.', 'In the meantime, you can prepare the replies you’ll use most.')}</p>`;
    return `<div class="chat-rest"><div class="chat-rest-main">${emptyArt('chat')}<div>${main}</div></div>
        <ul class="chat-rest-more">${messages ? `<li><a href="#/messages">${icon('mensajes')}<span>${tr('Mensajes del formulario por atender', 'Form messages to handle')}</span><strong>${messages}</strong></a></li>` : ''}
            <li><button type="button" id="chat-rest-saved">${icon('chat')}<span>${tr('Respuestas guardadas', 'Saved replies')}</span></button></li></ul></div>`;
}

// La conversación pedida no se pudo mostrar.
export const chatProblem = ({ missing, message, state }) => `<div class="chat-blank">${icon('chat')}<h2>${missing ? tr('Esta conversación ya no existe', 'This conversation no longer exists') : tr('No se pudo abrir la conversación', 'The conversation couldn’t be opened')}</h2>
    <p class="adm-muted">${missing ? tr('La cuenta de esa persona se borró, o el enlace está incompleto.', 'That person’s account was deleted, or the link is incomplete.') : esc(message)}</p>
    ${missing ? `<a class="adm-btn ghost" href="#/chat?status=${adminValue('estado', slugOf(state))}">${tr('Ver las conversaciones', 'View conversations')}</a>` : `<button class="adm-btn" type="button" id="chat-retry">${tr('Reintentar', 'Try again')}</button>`}</div>`;

// ---------- Conversación ----------

const lessons = (total) => plural(total, ...tr(['clase', 'clases'], ['lesson', 'lessons']));
const courseItem = ({ completed, total, ...course }) => `<li><span>${esc(named(course))}</span>${completed === null || !total ? `<small>${lessons(total)}</small>` : `<small>${completed} ${tr('de', 'of')} ${lessons(total)}</small><span class="chat-bar" aria-hidden="true"><i style="width:${Math.min(100, Math.round((completed / total) * 100))}%"></i></span>`}</li>`;

const presenceLine = ({ chat, student, typing }) => (typing ? `<span class="chat-live">${tr('Escribiendo…', 'Typing…')}</span>`
    : chat.online ? `<span class="chat-live">${tr('En línea ahora', 'Online now')}</span>`
    : tr(`Estudiante desde ${esc(monthYear(student.since))}`, `Student since ${esc(monthYear(student.since))}`));

// Encabezado: con quién se habla y qué se puede hacer. `details`: si están a la vista sus cursos (y, en el teléfono, los botones).
// `desk`: cuántas notas y tareas tiene. `notes`: si están a la vista. `canPass`: puede pasarla a la administración.
export function chatHead({ chat, student, typing = false, me, details = false, state, profile, desk = 0, notes = false, canPass = false, canCall = false }) {
    const mine = chat.assignedTo?.id === me;
    const closed = chat.status === 'closed';
    const take = `<button class="adm-btn ghost sm${chat.assignedTo ? '' : ' chat-take'}" type="button" data-chat="${mine ? 'release' : 'take'}" title="${mine ? tr('Deja la conversación libre para el equipo', 'Leave the conversation free for the team') : tr('El equipo ve que esta conversación la llevas tú', 'The team sees that you’re handling this conversation')}">${mine ? tr('Soltar', 'Release') : tr('Atender yo', 'I’ll take it')}</button>`;
    return `<a class="chat-back" href="#/chat?status=${adminValue('estado', slugOf(state))}" aria-label="${tr('Volver a las conversaciones', 'Back to conversations')}">${ICONS.back}</a>${avatar(student.name, chat.online)}
        <div class="chat-who"><h2 id="chat-name" tabindex="-1">${esc(student.name)}</h2><p>${presenceLine({ chat, student, typing })}${student.advisor ? ` · ${tr(`Ve como asesor a ${esc(student.advisor)}`, `Sees ${esc(student.advisor)} as advisor`)}` : ''}</p></div>
        ${chat.assignedTo ? '' : take}
        <button class="adm-btn ghost sm chat-details-toggle" type="button" id="chat-details" aria-expanded="${details}" aria-controls="chat-about">${ICONS.info}<span class="chat-toggle-wide">${plural(student.courses.length, ...tr(['curso', 'cursos'], ['course', 'courses']))}</span><span class="chat-toggle-phone">${tr('Opciones', 'Options')}</span><span class="sr-only chat-toggle-wide"> ${tr('y opciones de la conversación', 'and conversation options')}</span></button>
        <div class="chat-about${details ? ' is-open' : ''}" id="chat-about">
            <div class="chat-courses">${student.email ? `<p class="adm-small">${esc(student.email)}</p>` : ''}${student.courses.length ? `<ul>${student.courses.map(courseItem).join('')}</ul>` : `<p class="adm-muted adm-small">${tr('Todavía no tiene cursos.', 'No courses yet.')}</p>`}</div>
            <div class="chat-actions">${chat.assignedTo && !mine ? `<span class="adm-muted adm-small">${handledBy(chat.assignedTo)}</span>` : ''}
                ${chat.assignedTo ? take : ''}
                <button class="adm-btn ghost sm" type="button" id="chat-notes" aria-expanded="${notes}" aria-controls="chat-desk">${icon('notas')}${tr('Notas y pendientes', 'Notes and to-dos')}${desk ? ` <span class="adm-count-soft">${desk}</span>` : ''}</button>
                ${canCall && student.active !== false ? `<button class="adm-btn ghost sm" type="button" data-chat="call">${icon('llamadas')}${tr('Proponer llamada', 'Suggest a call')}</button>` : ''}
                ${canPass && !closed && !chat.escalatedAt ? `<button class="adm-btn ghost sm" type="button" data-chat="pass">${tr('Pasar a la administración', 'Pass to administrators')}</button>` : ''}
                <button class="adm-btn ghost sm" type="button" data-chat="${closed ? 'reopen' : 'close'}" title="${closed ? tr('Vuelve a «Abiertas»', 'Moves back to “Open”') : tr('Pasa a «Cerradas». Si vuelve a escribir, se abre sola', 'Moves to “Closed”. If they write again, it reopens on its own')}">${closed ? tr('Reabrir', 'Reopen') : tr('Cerrar', 'Close')}<span class="sr-only"> ${tr('la conversación', 'the conversation')}</span></button>
                ${profile ? `<a class="adm-btn ghost sm" href="#/people/${encodeURIComponent(profile)}">${tr('Ver su ficha', 'View profile')}</a>` : ''}</div></div>`;
}

// Lo que pasó entre el equipo y la administración con esta conversación, a la vista de los dos.
export function chatHandoff({ chat, desk, answers = false }) {
    const band = handoffBand(desk?.handoff, { passed: Boolean(chat.escalatedAt), answers, compact: true });
    if (!chat.escalatedAt || !band) return band;
    const theirs = answers && desk?.handoff && !desk.handoff.mine;
    return band.replace(/<\/div>$/, `<button class="adm-btn ghost sm" type="button" data-chat="${theirs ? 'return' : 'retake'}">${theirs ? tr('Devolver al equipo', 'Hand it back') : tr('Retomar', 'Take back')}</button></div>`);
}

// De qué curso, clase, pedido o mensaje habla. `links`: a qué secciones puede ir quien mira.
function theme(context, links) {
    if (!context) return '';
    const where = { course: ['course', `#/courses/${encodeURIComponent(context.id)}`, tr('Sobre el curso', 'About the course')], order: ['order', `#/orders?q=${encodeURIComponent(context.id)}`, tr('Sobre el pedido', 'About the order')], feedback: ['feedback', '#/messages', tr('Sobre su mensaje', 'About their message')] };
    const [kind, href, label] = where[context.type === 'lesson' ? 'course' : context.type] ?? [];
    if (!kind) return '';
    const lesson = tr(context.lessonTitle, context.lessonTitleEn || context.lessonTitle);
    const name = context.type === 'lesson' ? `${esc(named(context))} · ${tr('Clase', 'Lesson')} ${context.lesson}${lesson ? `: ${esc(lesson)}` : ''}` : esc(named(context));
    const text = `${ICONS[kind]}<span><span class="sr-only">${context.type === 'lesson' ? tr('Sobre la clase', 'About the lesson') : label}: </span>${name}</span>`;
    return links[kind] ? `<a class="chat-theme" href="${href}">${text}</a>` : `<span class="chat-theme">${text}</span>`;
}
const themeKey = (context) => (context ? `${context.type}:${context.id}:${context.lesson ?? ''}` : '');

const text = (body) => esc(body).replace(/\n/g, '<br>');
// Un archivo se ve con su nombre y su peso, y se descarga. En la demostración no hay nada que bajar.
const content = ({ body, file }) => {
    if (!file) return text(body);
    const inside = `${ICONS.clip}<span>${esc(file.name)}${file.size ? ` <small>${fileSize(file.size)}</small>` : ''}</span>`;
    return file.id ? `<a class="chat-file" href="./api/chat-files/${encodeURIComponent(file.id)}" download>${inside}</a>` : `<span class="chat-file">${inside}</span>`;
};

function pendingMessage(item) {
    const failed = item.state === 'failed';
    return `<li class="chat-message is-team is-pending${failed ? ' is-failed' : ''}"><div class="chat-bubble">${text(item.body)}</div>${failed
        ? `<p class="chat-meta">${ICONS.warn}<span>${tr('No se envió.', 'Not sent.')}${item.error ? ` ${esc(item.error)}` : ''}</span> <button type="button" data-retry="${esc(item.clientId)}">${tr('Reintentar', 'Try again')}</button> <button type="button" data-discard="${esc(item.clientId)}">${tr('Descartar', 'Discard')}</button></p>`
        : `<p class="chat-meta">${tr('Enviando…', 'Sending…')}</p>`}</li>`;
}

// Mensajes de la conversación, por día. `unreadFrom`: el primero que nadie había leído al abrirla. `freshFrom`: desde cuál
// se anima la entrada.
export function chatMessages({ messages, pending = [], more = false, loadingMore = false, studentReadId = 0, unreadFrom = 0, freshFrom = Infinity, typing = false, name, links = {}, now = new Date() }) {
    const lastSeen = messages.filter((message) => message.fromTeam && message.id <= studentReadId).at(-1)?.id;
    const lastSent = messages.filter((message) => message.fromTeam).at(-1)?.id;
    const parts = messages.map((message, index) => {
        const before = messages[index - 1];
        const after = messages[index + 1];
        const newDay = !before || dayStart(new Date(before.at)) !== dayStart(new Date(message.at));
        const follows = (one, two) => one && two && one.fromTeam === two.fromTeam && one.author === two.author && Date.parse(two.at) - Date.parse(one.at) < TOGETHER && dayStart(new Date(one.at)) === dayStart(new Date(two.at));
        const next = follows(before, message) && message.id !== unreadFrom;
        // El tema no se repite en cada mensaje seguido sobre lo mismo; si cambia, empieza otro grupo.
        const about = next && themeKey(before.context) === themeKey(message.context) ? '' : theme(message.context, links);
        const joined = next && !about;
        const mark = message.id === lastSeen ? `<span class="chat-mark">${ICONS.seen}${tr('Visto', 'Seen')}</span>` : message.id === lastSent && !(message.id <= studentReadId) ? `<span class="chat-mark">${ICONS.sent}${tr('Enviado', 'Sent')}</span>` : '';
        const ends = !follows(message, after) || after.id === unreadFrom;
        return `${newDay ? `<li class="chat-day"><span>${esc(dayTitle(message.at, now))}</span></li>` : ''}${message.id === unreadFrom ? `<li class="chat-day is-new"><span>${tr('Mensajes nuevos', 'New messages')}</span></li>` : ''}
            <li class="chat-message ${message.fromTeam ? 'is-team' : 'is-student'}${joined ? ' is-joined' : ''}${message.id >= freshFrom ? ' is-fresh' : ''}">${about}<div class="chat-bubble"><span class="sr-only">${message.fromTeam ? esc(message.author ?? tr('Equipo', 'Team')) : esc(name)}: </span>${content(message)}</div>
            ${ends || mark ? `<p class="chat-meta">${ends ? `${message.fromTeam ? `<span>${esc(message.author ?? tr('Equipo', 'Team'))}</span>` : ''}<time datetime="${esc(message.at)}" title="${esc(fullDate(message.at))}">${esc(hour(message.at))}</time>` : ''}${mark}</p>` : ''}</li>`;
    });
    if (!parts.length && !pending.length) return `<div class="chat-blank"><p class="adm-muted">${tr(`Todavía no hay mensajes. Escribe el primero: ${esc(firstName(name))} lo recibe en su campus.`, `There are no messages yet. Write the first one: ${esc(firstName(name))} will get it in their campus.`)}</p></div>`;
    return `${more ? `<button class="adm-btn ghost sm chat-earlier" type="button" id="chat-earlier"${loadingMore ? ' disabled' : ''}>${loadingMore ? tr('Cargando…', 'Loading…') : tr('Ver mensajes anteriores', 'View earlier messages')}</button>` : ''}
        <ol>${parts.join('')}${pending.map(pendingMessage).join('')}${typing ? `<li class="chat-message is-student"><div class="chat-bubble chat-typing"><span class="sr-only">${esc(firstName(name))} ${tr('está escribiendo', 'is typing')}</span><i></i><i></i><i></i></div></li>` : ''}</ol>`;
}

// Cuántas letras quedan, solo cerca del límite.
const characters = (total) => plural(total, 'character', 'characters');
export function counterText(length) {
    if (length < COUNT_FROM) return '';
    const left = MAX_MESSAGE - length;
    return left < 0 ? tr(`Sobran ${-left} letras`, `${characters(-left)} over the limit`) : tr(`Quedan ${left} letras`, `${characters(left)} left`);
}

export const composer = ({ name, active, draft = '' }) => (active ? `<div class="chat-composer"><div class="chat-saved" id="chat-saved" hidden></div>
        <button class="chat-tool" type="button" id="chat-saved-open" aria-expanded="false" aria-controls="chat-saved" aria-label="${tr('Respuestas guardadas', 'Saved replies')}" title="${tr('Respuestas guardadas', 'Saved replies')}">${ICONS.saved}</button>
        <label class="chat-tool" title="${tr('Adjuntar un archivo', 'Attach a file')}">${ICONS.clip}<input type="file" class="sr-only" id="chat-file" accept="${ACCEPT}" aria-label="${tr('Adjuntar un archivo (hasta 20 MB)', 'Attach a file (up to 20 MB)')}"></label>
        <textarea id="chat-text" rows="1" aria-label="${tr('Escribe a', 'Write to')} ${esc(firstName(name))}" aria-describedby="chat-hint chat-count" placeholder="${tr('Escribe a', 'Write to')} ${esc(firstName(name))}…">${esc(draft)}</textarea>
        <button class="chat-send" type="button" id="chat-send" aria-label="${tr('Enviar', 'Send')}" title="${tr('Enviar', 'Send')}">${ICONS.send}</button>
        <p class="chat-foot"><span id="chat-hint">${tr('Enter envía · Mayús + Enter baja de línea', 'Enter sends · Shift + Enter adds a new line')}</span><span id="chat-count" role="status"></span></p></div>`
    : `<p class="chat-note">${tr('Esta cuenta está desactivada: no puede entrar al campus ni leer lo que escribas.', 'This account is deactivated: it can’t sign in to the campus or read what you write.')}</p>`);

// Lo que hay que saber antes de escribir: conversación cerrada o sin conexión.
export const chatNotice = ({ closed, offline, name, active }) => `${offline ? `<p class="chat-note is-warn" role="status">${tr('Sin conexión. Lo que escribas se queda aquí y seguimos intentando.', 'No connection. What you write stays here and we’ll keep trying.')}</p>` : ''}${closed && active
    ? `<p class="chat-note">${tr(`Conversación cerrada. Si ${esc(firstName(name))} escribe, se vuelve a abrir sola.`, `This conversation is closed. If ${esc(firstName(name))} writes, it reopens on its own.`)}</p>` : ''}`;

export const conversation = ({ data, name, draft }) => `<header class="chat-head" id="chat-head"></header><div id="chat-handoff"></div>
    <aside class="chat-desk" id="chat-desk" aria-label="${tr('Notas y pendientes del equipo', 'Team notes and to-dos')}" hidden></aside>
    <div class="chat-log" id="chat-log" role="region" aria-label="${tr('Mensajes con', 'Messages with')} ${esc(name)}" tabindex="0"></div>
    <div class="chat-below"><button class="chat-jump" type="button" id="chat-jump" hidden>${ICONS.down}<span></span></button><div id="chat-notice"></div>${composer({ name, active: data.student.active, draft })}</div>`;

// ---------- Respuestas guardadas ----------

// El idioma de cada respuesta. Primero el inglés, que es el principal del sitio.
const LANGUAGES = [['en', tr('Inglés', 'English')], ['es', tr('Español', 'Spanish')]];
const languageName = (key) => LANGUAGES.find(([value]) => value === key)?.[1] ?? LANGUAGES[1][1];

// Pone el nombre de la persona donde dice {nombre} o {name}: las respuestas se comparten entre quienes usan el panel en
// español y en inglés, así que valen los dos.
export const fillTemplate = (body, name) => String(body).replace(/\{(nombre|name)\}/gi, () => firstName(name));

// Cada una dice su idioma solo si no es el del panel.
export const savedMenu = (templates) => `<div class="chat-saved-head"><strong>${tr('Respuestas guardadas', 'Saved replies')}</strong><button class="adm-link adm-small" type="button" id="chat-saved-manage">${templates.length ? tr('Administrar', 'Manage') : tr('Crear la primera', 'Create the first one')}</button></div>
    ${templates.length > 6 ? `<input type="search" id="chat-saved-search" aria-label="${tr('Buscar una respuesta guardada', 'Search saved replies')}" placeholder="${tr('Buscar', 'Search')}" autocomplete="off">` : ''}
    ${templates.length ? `<ul>${templates.map((item) => `<li><button type="button" data-template="${esc(item.id)}"><strong>${esc(item.title)}${item.language === lang() ? '' : ` <span class="adm-badge">${languageName(item.language)}</span>`}</strong><span>${esc(item.body)}</span></button></li>`).join('')}</ul><p class="adm-muted adm-small" id="chat-saved-none" hidden>${tr('Ninguna coincide.', 'No matches.')}</p>`
        : `<p class="adm-muted adm-small">${tr('Guarda lo que respondes seguido y ponlo aquí con un toque.', 'Save the replies you use often and add them here with one tap.')}</p>`}`;

export const templatesDialog = (templates) => `<div class="adm-dialog-body"><h2>${tr('Respuestas guardadas', 'Saved replies')}</h2><p class="adm-muted">${tr('Las comparte todo el equipo. Donde escribas {nombre} sale el nombre de la persona.', 'The whole team shares them. Wherever you write {name}, the person’s name appears.')}</p>
    ${templates.length ? `<ul class="chat-templates">${templates.map((item) => `<li data-id="${esc(item.id)}"><div><strong>${esc(item.title)}</strong> <span class="adm-badge">${languageName(item.language)}</span><p>${text(item.body)}</p></div>
        <div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit-template>${tr('Editar', 'Edit')}<span class="sr-only"> ${tr(`«${esc(item.title)}»`, `“${esc(item.title)}”`)}</span></button><button class="adm-btn danger sm" type="button" data-delete-template>${tr('Borrar', 'Delete')}<span class="sr-only"> ${tr(`«${esc(item.title)}»`, `“${esc(item.title)}”`)}</span></button></div></li>`).join('')}</ul>` : `<p>${tr('Todavía no hay ninguna.', 'There are none yet.')}</p>`}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Listo', 'Done')}</button><button class="adm-btn" type="button" id="new-template" autofocus>${tr('Nueva respuesta', 'New reply')}</button></div></div>`;

export const templateForm = (item = null) => `<form novalidate><h2>${item ? tr('Editar respuesta', 'Edit reply') : tr('Nueva respuesta', 'New reply')}</h2><div class="adm-form">
    ${field('title', tr('Nombre', 'Name'), item?.title ?? '', { required: true, help: tr('Solo lo ve el equipo.', 'Only the team sees it.'), attrs: 'maxlength="80" autofocus' })}
    ${select('language', tr('Idioma', 'Language'), LANGUAGES, item?.language ?? 'en')}
    ${field('body', tr('Respuesta', 'Reply'), item?.body ?? '', { type: 'textarea', wide: true, required: true, help: tr('Escribe {nombre} donde va el nombre de la persona.', 'Write {name} where the person’s name goes.'), attrs: `maxlength="${MAX_MESSAGE}" rows="6"` })}</div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Guardar', 'Save')}</button></div></form>`;
