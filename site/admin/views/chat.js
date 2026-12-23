// Vista del chat con los estudiantes: la lista de conversaciones, la que está abierta y las respuestas guardadas.
import { esc, plural } from '../core/format.js';
import { field, select, head } from '../core/html.js';
import { icon } from '../core/icons.js';

export const MAX_MESSAGE = 2000;
const COUNT_FROM = 1800; // desde aquí se dice cuántas letras quedan
const TOGETHER = 5 * 60_000; // mensajes seguidos de la misma persona que se dibujan juntos

// Filtros de la lista: [dirección, estado en el servidor, nombre].
export const FILTERS = [['sin-responder', 'waiting', 'Sin responder'], ['abiertas', 'open', 'Abiertas'], ['cerradas', 'closed', 'Cerradas'], ['todas', 'all', 'Todas']];
export const stateOf = (slug) => FILTERS.find((filter) => filter[0] === slug)?.[1] ?? null;
export const slugOf = (state) => FILTERS.find((filter) => filter[1] === state)?.[0] ?? FILTERS[0][0];

const svg = (paths) => `<svg class="chat-icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICONS = {
    back: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
    send: svg('<path d="M4.5 12 20 4.5 15 20l-3.4-6.4Z"/><path d="M11.6 13.6 20 4.5"/>'),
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

export const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] || 'la persona';
const initials = (name) => String(name ?? '').trim().split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?';
const avatar = (name, online) => `<span class="chat-avatar${online ? ' is-online' : ''}" aria-hidden="true">${esc(initials(name))}</span>`;

// ---------- Fechas ----------

const dayStart = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const daysAgo = (iso, now) => Math.round((dayStart(now) - dayStart(new Date(iso))) / 86_400_000);
const format = (options) => { const formatter = new Intl.DateTimeFormat('es', options); return (iso) => formatter.format(new Date(iso)); };
const hour = format({ hour: 'numeric', minute: '2-digit' });
const weekday = format({ weekday: 'long' });
const shortDate = format({ day: 'numeric', month: 'short' });
const shortDateYear = format({ day: 'numeric', month: 'short', year: 'numeric' });
const monthYear = format({ month: 'short', year: 'numeric' });
const longDate = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fullDate = format({ dateStyle: 'long', timeStyle: 'short' });
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// En la lista: la hora si fue hoy; si no, «ayer», el día de la semana o la fecha.
export function shortTime(iso, now = new Date()) {
    if (!iso) return '';
    const days = daysAgo(iso, now);
    if (days <= 0) return hour(iso);
    if (days === 1) return 'Ayer';
    if (days < 7) return sentence(weekday(iso));
    return new Date(iso).getFullYear() === now.getFullYear() ? shortDate(iso) : shortDateYear(iso);
}
export function dayTitle(iso, now = new Date()) {
    const days = daysAgo(iso, now);
    return days <= 0 ? 'Hoy' : days === 1 ? 'Ayer' : sentence(longDate(iso));
}

// ---------- Lista ----------

export const availability = (available) => `<button class="chat-switch" type="button" role="switch" id="chat-available" aria-checked="${available}" aria-describedby="chat-available-note">
    <i aria-hidden="true"></i><span><strong>${available ? 'Disponible' : 'No disponible'}</strong><small id="chat-available-note">${available ? 'El campus dice «En línea ahora» mientras tengas el panel abierto.' : 'No cuentas como en línea. Los mensajes te llegan igual.'}</small></span></button>`;

const filterLink = (base, state, counts) => ([slug, key, label]) => `<a class="chat-filter" href="${base}?estado=${slug}"${key === state ? ' aria-current="true"' : ''}>${label}${counts ? ` <span>${counts[key]}</span>` : ''}</a>`;
export const filters = ({ id, state, counts }) => FILTERS.map(filterLink(id ? `#/chat/${encodeURIComponent(id)}` : '#/chat', state, counts)).join('');

const row = (chat, active, now) => `<li><a class="chat-row${chat.waiting ? ' is-waiting' : ''}" href="#/chat/${encodeURIComponent(chat.id)}" data-row="${esc(chat.id)}"${chat.id === active ? ' aria-current="true"' : ''}>${avatar(chat.name, chat.online)}
    <span class="chat-row-name">${esc(chat.name)}${chat.online ? '<span class="sr-only">, en línea</span>' : ''}</span><time datetime="${esc(chat.lastAt)}" title="${esc(chat.lastAt ? fullDate(chat.lastAt) : '')}">${esc(shortTime(chat.lastAt, now))}</time>
    <span class="chat-row-text">${chat.lastFromTeam ? 'Equipo: ' : ''}${esc(chat.lastBody)}</span>${chat.unread ? `<span class="chat-unread">${chat.unread}<span class="sr-only"> sin leer</span></span>` : chat.waiting ? '<span class="chat-dot"><span class="sr-only">Sin responder</span></span>' : ''}
    ${chat.assignedTo || chat.status === 'closed' ? `<span class="chat-row-note">${[chat.status === 'closed' ? 'Cerrada' : '', chat.assignedTo ? `Atiende ${esc(chat.assignedTo.name ?? 'alguien del equipo')}` : ''].filter(Boolean).join(' · ')}</span>` : ''}</a></li>`;

function emptyList({ id, state, q, counts }) {
    if (q) return `<p class="chat-list-empty">Nadie coincide con «${esc(q)}»${state === 'all' ? '' : ' en este filtro'}.</p>`;
    if (!counts.all) return '<p class="chat-list-empty">Todavía no hay conversaciones. Cuando un estudiante escriba desde su campus, aparece aquí.</p>';
    const text = { waiting: 'Nadie espera respuesta.', open: 'No hay conversaciones abiertas.', closed: 'No hay conversaciones cerradas.' }[state];
    const next = state === 'waiting' && counts.open ? ['abiertas', `Ver las abiertas (${counts.open})`] : ['todas', `Ver todas (${counts.all})`];
    return `<p class="chat-list-empty">${text}<br><a href="${id ? `#/chat/${encodeURIComponent(id)}` : '#/chat'}?estado=${next[0]}">${next[1]}</a></p>`;
}

export function chatList({ list, id = null, state, q = '', now = new Date() }) {
    if (!list) return '<p class="chat-list-empty">Cargando…</p>';
    if (!list.chats.length) return emptyList({ id, state, q, counts: list.counts });
    return `<ul>${list.chats.map((chat) => row(chat, id, now)).join('')}</ul>${list.total > list.chats.length ? `<button class="adm-btn ghost sm" type="button" id="chat-more-rows">Ver más (${list.total - list.chats.length})</button>` : ''}`;
}

export const chatPage = ({ id = null, state, q = '', list = null, available, byEmail }) => `${head('Chat', 'Dudas de los estudiantes, en vivo.', availability(available))}
    <div class="chat${id ? ' is-open' : ''}"><section class="chat-side" aria-label="Conversaciones">
        <nav class="chat-filters" id="chat-filters" aria-label="Filtrar conversaciones">${filters({ id, state, counts: list?.counts })}</nav>
        <form role="search" id="chat-search"><label><span class="sr-only">Buscar por nombre${byEmail ? ' o correo' : ''}</span>${icon('buscar')}<input type="search" name="q" value="${esc(q)}" placeholder="Buscar por nombre${byEmail ? ' o correo' : ''}" maxlength="120" autocomplete="off"></label></form>
        <div class="chat-list" id="chat-list">${chatList({ list, id, state, q })}</div></section>
    <section class="chat-open" id="chat-open" aria-label="Conversación">${id ? '<p class="chat-blank adm-muted">Cargando…</p>' : blank()}</section><p class="sr-only" id="chat-says" role="status"></p></div>`;

const blank = () => `<div class="chat-blank">${icon('chat')}<h2>Elige una conversación</h2><p class="adm-muted">Aquí la lees y la respondes. Tu respuesta le llega al estudiante a su campus.</p></div>`;

// La conversación pedida no se pudo mostrar.
export const chatProblem = ({ missing, message, state }) => `<div class="chat-blank">${icon('chat')}<h2>${missing ? 'Esta conversación ya no existe' : 'No se pudo abrir la conversación'}</h2>
    <p class="adm-muted">${missing ? 'La cuenta de esa persona se borró, o el enlace está incompleto.' : esc(message)}</p>
    ${missing ? `<a class="adm-btn ghost" href="#/chat?estado=${slugOf(state)}">Ver las conversaciones</a>` : '<button class="adm-btn" type="button" id="chat-retry">Reintentar</button>'}</div>`;

// ---------- Conversación ----------

const courseItem = ({ title, completed, total }) => `<li><span>${esc(title)}</span>${completed === null || !total ? `<small>${plural(total, 'clase', 'clases')}</small>` : `<small>${completed} de ${plural(total, 'clase', 'clases')}</small><span class="chat-bar" aria-hidden="true"><i style="width:${Math.min(100, Math.round((completed / total) * 100))}%"></i></span>`}</li>`;

const presenceLine = ({ chat, student, typing }) => (typing ? '<span class="chat-live">Escribiendo…</span>'
    : chat.online ? '<span class="chat-live">En línea ahora</span>'
    : `Estudiante desde ${esc(monthYear(student.since))}`);

// Encabezado: con quién se habla y qué se puede hacer. `details`: si están a la vista sus cursos (y, en el teléfono, los botones).
export function chatHead({ chat, student, typing = false, me, details = false, state, profile }) {
    const mine = chat.assignedTo?.id === me;
    const closed = chat.status === 'closed';
    return `<a class="chat-back" href="#/chat?estado=${slugOf(state)}" aria-label="Volver a las conversaciones">${ICONS.back}</a>${avatar(student.name, chat.online)}
        <div class="chat-who"><h2 id="chat-name" tabindex="-1">${esc(student.name)}</h2><p>${presenceLine({ chat, student, typing })}</p></div>
        <button class="adm-btn ghost sm chat-details-toggle" type="button" id="chat-details" aria-expanded="${details}" aria-controls="chat-about">${ICONS.info}<span>${plural(student.courses.length, 'curso', 'cursos')}</span><span class="sr-only"> y opciones de la conversación</span></button>
        <div class="chat-about${details ? ' is-open' : ''}" id="chat-about">
            <div class="chat-courses">${student.email ? `<p class="adm-small">${esc(student.email)}</p>` : ''}${student.courses.length ? `<ul>${student.courses.map(courseItem).join('')}</ul>` : '<p class="adm-muted adm-small">Todavía no tiene cursos.</p>'}</div>
            <div class="chat-actions">${chat.assignedTo && !mine ? `<span class="adm-muted adm-small">Atiende ${esc(chat.assignedTo.name ?? 'alguien del equipo')}</span>` : ''}
                <button class="adm-btn ghost sm" type="button" data-chat="${mine ? 'release' : 'take'}" title="${mine ? 'Deja la conversación libre para el equipo' : 'El equipo ve que esta conversación la llevas tú'}">${mine ? 'Soltar' : 'Atender yo'}</button>
                <button class="adm-btn ghost sm" type="button" data-chat="${closed ? 'reopen' : 'close'}" title="${closed ? 'Vuelve a «Abiertas»' : 'Pasa a «Cerradas». Si vuelve a escribir, se abre sola'}">${closed ? 'Reabrir' : 'Cerrar'}<span class="sr-only"> la conversación</span></button>
                ${profile ? `<a class="adm-btn ghost sm" href="#/personas/${encodeURIComponent(profile)}">Ver su ficha</a>` : ''}</div></div>`;
}

// De qué curso, clase, pedido o mensaje habla. `links`: a qué secciones puede ir quien mira.
function theme(context, links) {
    if (!context) return '';
    const where = { course: ['course', `#/cursos/${encodeURIComponent(context.id)}`, 'Sobre el curso'], order: ['order', `#/pedidos?q=${encodeURIComponent(context.id)}`, 'Sobre el pedido'], feedback: ['feedback', '#/mensajes', 'Sobre su mensaje'] };
    const [kind, href, label] = where[context.type === 'lesson' ? 'course' : context.type] ?? [];
    if (!kind) return '';
    const name = context.type === 'lesson' ? `${esc(context.title)} · Clase ${context.lesson}${context.lessonTitle ? `: ${esc(context.lessonTitle)}` : ''}` : esc(context.title);
    const text = `${ICONS[kind]}<span><span class="sr-only">${context.type === 'lesson' ? 'Sobre la clase' : label}: </span>${name}</span>`;
    return links[kind] ? `<a class="chat-theme" href="${href}">${text}</a>` : `<span class="chat-theme">${text}</span>`;
}
const themeKey = (context) => (context ? `${context.type}:${context.id}:${context.lesson ?? ''}` : '');

const text = (body) => esc(body).replace(/\n/g, '<br>');

function pendingMessage(item) {
    const failed = item.state === 'failed';
    return `<li class="chat-message is-team is-pending${failed ? ' is-failed' : ''}"><div class="chat-bubble">${text(item.body)}</div>${failed
        ? `<p class="chat-meta">${ICONS.warn}<span>No se envió.${item.error ? ` ${esc(item.error)}` : ''}</span> <button type="button" data-retry="${esc(item.clientId)}">Reintentar</button> <button type="button" data-discard="${esc(item.clientId)}">Descartar</button></p>`
        : '<p class="chat-meta">Enviando…</p>'}</li>`;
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
        const mark = message.id === lastSeen ? `<span class="chat-mark">${ICONS.seen}Visto</span>` : message.id === lastSent && !(message.id <= studentReadId) ? `<span class="chat-mark">${ICONS.sent}Enviado</span>` : '';
        const ends = !follows(message, after) || after.id === unreadFrom;
        return `${newDay ? `<li class="chat-day"><span>${esc(dayTitle(message.at, now))}</span></li>` : ''}${message.id === unreadFrom ? '<li class="chat-day is-new"><span>Mensajes nuevos</span></li>' : ''}
            <li class="chat-message ${message.fromTeam ? 'is-team' : 'is-student'}${joined ? ' is-joined' : ''}${message.id >= freshFrom ? ' is-fresh' : ''}">${about}<div class="chat-bubble"><span class="sr-only">${message.fromTeam ? esc(message.author ?? 'Equipo') : esc(name)}: </span>${text(message.body)}</div>
            ${ends || mark ? `<p class="chat-meta">${ends ? `${message.fromTeam ? `<span>${esc(message.author ?? 'Equipo')}</span>` : ''}<time datetime="${esc(message.at)}" title="${esc(fullDate(message.at))}">${esc(hour(message.at))}</time>` : ''}${mark}</p>` : ''}</li>`;
    });
    if (!parts.length && !pending.length) return `<div class="chat-blank"><p class="adm-muted">Todavía no hay mensajes. Escribe el primero: ${esc(firstName(name))} lo recibe en su campus.</p></div>`;
    return `${more ? `<button class="adm-btn ghost sm chat-earlier" type="button" id="chat-earlier"${loadingMore ? ' disabled' : ''}>${loadingMore ? 'Cargando…' : 'Ver mensajes anteriores'}</button>` : ''}
        <ol>${parts.join('')}${pending.map(pendingMessage).join('')}${typing ? `<li class="chat-message is-student"><div class="chat-bubble chat-typing"><span class="sr-only">${esc(firstName(name))} está escribiendo</span><i></i><i></i><i></i></div></li>` : ''}</ol>`;
}

// Cuántas letras quedan, solo cerca del límite.
export const counterText = (length) => (length < COUNT_FROM ? '' : length > MAX_MESSAGE ? `Sobran ${length - MAX_MESSAGE} letras` : `Quedan ${MAX_MESSAGE - length} letras`);

export const composer = ({ name, active, draft = '' }) => (active ? `<div class="chat-composer"><div class="chat-saved" id="chat-saved" hidden></div>
        <button class="chat-tool" type="button" id="chat-saved-open" aria-expanded="false" aria-controls="chat-saved" aria-label="Respuestas guardadas" title="Respuestas guardadas">${ICONS.saved}</button>
        <textarea id="chat-text" rows="1" aria-label="Escribe a ${esc(firstName(name))}" aria-describedby="chat-hint chat-count" placeholder="Escribe a ${esc(firstName(name))}…">${esc(draft)}</textarea>
        <button class="chat-send" type="button" id="chat-send" aria-label="Enviar" title="Enviar">${ICONS.send}</button>
        <p class="chat-foot"><span id="chat-hint">Enter envía · Mayús + Enter baja de línea</span><span id="chat-count" role="status"></span></p></div>`
    : '<p class="chat-note">Esta cuenta está desactivada: no puede entrar al campus ni leer lo que escribas.</p>');

// Lo que hay que saber antes de escribir: conversación cerrada o sin conexión.
export const chatNotice = ({ closed, offline, name, active }) => `${offline ? '<p class="chat-note is-warn" role="status">Sin conexión. Lo que escribas se queda aquí y seguimos intentando.</p>' : ''}${closed && active
    ? `<p class="chat-note">Conversación cerrada. Si ${esc(firstName(name))} escribe, se vuelve a abrir sola.</p>` : ''}`;

export const conversation = ({ data, name, draft }) => `<header class="chat-head" id="chat-head"></header>
    <div class="chat-log" id="chat-log" role="region" aria-label="Mensajes con ${esc(name)}" tabindex="0"></div>
    <div class="chat-below"><button class="chat-jump" type="button" id="chat-jump" hidden>${ICONS.down}<span></span></button><div id="chat-notice"></div>${composer({ name, active: data.student.active, draft })}</div>`;

// ---------- Respuestas guardadas ----------

const LANGUAGES = [['es', 'Español'], ['en', 'Inglés']];

// Pone el nombre de la persona donde dice {nombre}.
export const fillTemplate = (body, name) => String(body).replace(/\{nombre\}/gi, () => firstName(name));

export const savedMenu = (templates) => `<div class="chat-saved-head"><strong>Respuestas guardadas</strong><button class="adm-link adm-small" type="button" id="chat-saved-manage">${templates.length ? 'Administrar' : 'Crear la primera'}</button></div>
    ${templates.length > 6 ? '<input type="search" id="chat-saved-search" aria-label="Buscar una respuesta guardada" placeholder="Buscar" autocomplete="off">' : ''}
    ${templates.length ? `<ul>${templates.map((item) => `<li><button type="button" data-template="${esc(item.id)}"><strong>${esc(item.title)}${item.language === 'en' ? ' <span class="adm-badge">Inglés</span>' : ''}</strong><span>${esc(item.body)}</span></button></li>`).join('')}</ul><p class="adm-muted adm-small" id="chat-saved-none" hidden>Ninguna coincide.</p>`
        : '<p class="adm-muted adm-small">Guarda lo que respondes seguido y ponlo aquí con un toque.</p>'}`;

export const templatesDialog = (templates) => `<div class="adm-dialog-body"><h2>Respuestas guardadas</h2><p class="adm-muted">Las comparte todo el equipo. Donde escribas {nombre} sale el nombre de la persona.</p>
    ${templates.length ? `<ul class="chat-templates">${templates.map((item) => `<li data-id="${esc(item.id)}"><div><strong>${esc(item.title)}</strong> <span class="adm-badge">${item.language === 'en' ? 'Inglés' : 'Español'}</span><p>${text(item.body)}</p></div>
        <div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit-template>Editar<span class="sr-only"> «${esc(item.title)}»</span></button><button class="adm-btn danger sm" type="button" data-delete-template>Borrar<span class="sr-only"> «${esc(item.title)}»</span></button></div></li>`).join('')}</ul>` : '<p>Todavía no hay ninguna.</p>'}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Listo</button><button class="adm-btn" type="button" id="new-template" autofocus>Nueva respuesta</button></div></div>`;

export const templateForm = (item = null) => `<form novalidate><h2>${item ? 'Editar respuesta' : 'Nueva respuesta'}</h2><div class="adm-form">
    ${field('title', 'Nombre', item?.title ?? '', { required: true, help: 'Solo lo ve el equipo.', attrs: 'maxlength="80" autofocus' })}
    ${select('language', 'Idioma', LANGUAGES, item?.language ?? 'es')}
    ${field('body', 'Respuesta', item?.body ?? '', { type: 'textarea', wide: true, required: true, help: 'Escribe {nombre} donde va el nombre de la persona.', attrs: `maxlength="${MAX_MESSAGE}" rows="6"` })}</div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">Guardar</button></div></form>`;
