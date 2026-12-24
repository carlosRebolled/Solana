// Vistas de «Mensajes»: lo que llega del formulario «Escríbenos», en renglones que se abren.
import { esc, when, day, badge, pill, dateText, businessDaysAfter, KINDS, STATUS } from '../core/format.js';
import { schoolToday } from '../../js/course-sale.js';
import { field, select, check, head, pager, downloadMenu, emptyArt, avatar } from '../core/html.js';
import { exportNote, filterBar, filterSummary, filterSelect, listUrl, hasFilters, searchLabel } from '../core/filters.js';
import { PAGES } from '../models/texts.js';
import { handoffBand } from './team.js';
import { tr, lang } from '../core/language.js';
import { messageTabs } from './reviews.js';

const PRIVACY = 'datos personales';
const ORGANIZATIONS = 'instituciones';
const REPLY_MAX = 2000;

// Filtros rápidos: [dirección, filtro en el servidor, nombre, cuenta]. El primero es el de entrada.
const VIEWS = [
    ['', { status: 'open' }, tr('Por atender', 'To handle'), 'open'], ['new', { status: 'new' }, tr('Nuevos', 'New'), 'new'], ['read', { status: 'read' }, tr('Leídos', 'Read'), 'read'], ['datos', { topic: PRIVACY }, tr('Datos personales', 'Personal data'), 'privacy'],
    ['organizaciones', { topic: ORGANIZATIONS }, tr('Organizaciones', 'Organizations')],
    ['administracion', { escalated: '1' }, tr('Para la administración', 'For administrators'), 'escalated'], ['resolved', { status: 'resolved' }, tr('Resueltos', 'Resolved'), 'resolved'], ['todos', {}, tr('Todos', 'All'), 'total']
];
const viewOf = (slug) => VIEWS.find(([key]) => key === slug) ?? VIEWS[0];
const ANSWERED = { si: ['yes', tr('Ya respondidos', 'Answered')], no: ['no', tr('Sin responder', 'Unanswered')] };

// El tema se guarda con su nombre en español (topics en site/js/feedback.js).
const TOPICS = { cursos: 'courses and lessons', campus: 'their account and campus', pagos: 'payments and pricing', programas: 'field programs', instituciones: 'schools and institutions', [PRIVACY]: 'their personal data', otro: 'something else', opinion: 'a course they finished' };
const topicText = (topic) => tr(topic === 'opinion' ? 'sobre un curso que terminó' : `sobre ${topic}`, `about ${TOPICS[topic] ?? topic}`);
// En qué idioma usa el sitio quien escribió. Se dice solo si no es el del panel: es el idioma en que hay que responderle.
const otherLanguage = (item) => (item.language === 'en' || item.language === 'es') && item.language !== lang();

// De los filtros de la dirección a los del servidor. `mensaje`: uno solo, desde una tarea o el inicio.
export const messageQuery = ({ estado, q, tipo, respuesta, mensaje = '' }) => ({ ...viewOf(estado)[1], q, kind: tipo, answered: ANSWERED[respuesta]?.[0] ?? '', ...(mensaje ? { id: mensaje } : {}) });

// Si un mensaje sigue siendo de la lista que se está viendo después de cambiarlo. `aside`: a esta cuenta, lo que ya pasó a la
// administración no le cuenta como pendiente.
export function belongs(item, { estado, respuesta }, { aside = false } = {}) {
    const [, { status, topic, escalated }] = viewOf(estado);
    const answered = Boolean(item.replied_at || item.answered_at);
    return (!status || (status === 'open' ? item.status !== 'resolved' : item.status === status)) && (!topic || item.topic === topic)
        && (!escalated || (Boolean(item.escalated_at) && item.status !== 'resolved')) && !(aside && item.escalated_at && ['open', 'new', 'read'].includes(status)) && (!respuesta || answered === (respuesta === 'si'));
}

// Quien pide ver, corregir o borrar sus datos debe tener respuesta en cinco días hábiles (política de privacidad y Ley 8968).
function privacyDeadline(item) {
    if (item.topic !== PRIVACY || item.status === 'resolved') return null;
    const last = businessDaysAfter(item.created_at, 5);
    const late = last < schoolToday();
    return {
        mark: pill(late ? tr('Plazo vencido', 'Overdue') : tr('Con plazo', 'Has a deadline'), late ? 'bad' : 'warn'),
        text: tr(`${late ? 'Había que responder' : 'Responde'} a más tardar el ${dateText(last)}: cinco días hábiles, sin descontar feriados.`, `${late ? 'A reply was due by' : 'Reply by'} ${dateText(last)}: five business days, and holidays aren’t excluded.`)
    };
}

// «la página «Portada»» en vez de «/index.html».
function origin(page) {
    const name = PAGES.find(([key]) => key === page.replace(/^.*\/|\.html$/g, ''))?.[1];
    return name ? tr(`desde la página «${name}»`, `from “${name}”`) : tr(`desde ${page}`, `from ${page}`);
}

// Por qué no se puede responder en el chat del campus.
const NO_CHAT = {
    guest: tr('Escribió sin entrar a su cuenta: no hay un chat a donde responderle.', 'They wrote without signing in, so there’s no chat to reply in.'),
    other: tr('Dejó un correo distinto al de su cuenta: por seguridad, no se responde en ese chat.', 'They left an email address that isn’t the one on their account, so for safety we don’t reply in that chat.'),
    disabled: tr('Su cuenta está desactivada y no puede leer el chat.', 'Their account is deactivated and they can’t read the chat.'), staff: tr('Escribió con una cuenta del equipo, que no tiene chat de estudiante.', 'They wrote from a team account, which has no student chat.')
};

// Y entonces, qué hacer.
function otherWay(item, canMail) {
    if (!item.email) return tr('Tampoco dejó un correo.', 'They didn’t leave an email address either.');
    if (canMail) return tr('Respóndele por correo.', 'Reply by email.');
    return item.escalated_at ? tr('Ya lo tiene la administración, que le responde por correo.', 'The administrators already have it and will reply by email.') : tr('Pásalo a la administración para que le responda por correo.', 'Pass it to the administrators so they can reply by email.');
}

// Pasarlo a la administración, retomarlo o devolverlo. Es el botón principal si esta cuenta no tiene cómo responder.
function handoffButton(item, canMail, main) {
    if (item.status === 'resolved') return '';
    const theirs = canMail && item.desk?.handoff?.open && !item.desk.handoff.mine;
    if (item.escalated_at) return `<button class="adm-btn ghost" type="button" data-escalate="no">${theirs ? tr('Devolver al equipo', 'Hand it back') : tr('Quitar de la administración', 'Take back from administrators')}</button>`;
    return canMail ? '' : `<button class="adm-btn${main ? '' : ' ghost'}" type="button" data-escalate="yes">${tr('Pasar a la administración', 'Pass to administrators')}</button>`;
}

function answers(item, { canMail, canChat }) {
    const byChat = item.reach === 'chat' && canChat;
    const reason = byChat ? '' : `${NO_CHAT[item.reach] ?? ''} ${otherWay(item, canMail)}`.trim();
    const past = [item.answered_at && tr(`Respondido en el campus el ${when(item.answered_at)}`, `Answered in the campus chat on ${when(item.answered_at)}`), item.replied_at && tr(`Respondido por correo el ${when(item.replied_at)}`, `Answered by email on ${when(item.replied_at)}`)].filter(Boolean);
    return `${past.length ? `<p class="adm-msg-past">${past.map(esc).join(' · ')}${item.answered_at && item.chat_id ? ` · <a href="#/chat/${encodeURIComponent(item.chat_id)}">${tr('Ver la conversación', 'View the conversation')}</a>` : ''}</p>` : ''}
        ${reason ? `<p class="adm-muted adm-small">${esc(reason)}</p>` : ''}
        <div class="adm-actions">${byChat ? `<button class="adm-btn" type="button" data-chat>${tr('Responder en el chat', 'Reply in the chat')}</button>` : ''}${canMail && item.email ? `<button class="adm-btn${byChat ? ' ghost' : ''}" type="button" data-reply>${tr('Responder por correo', 'Reply by email')}</button>` : ''}
            ${byChat || canMail ? '' : handoffButton(item, canMail, true)}${item.status === 'new' ? `<button class="adm-btn ghost" type="button" data-status="read">${tr('Marcar como leído', 'Mark as read')}</button>` : ''}${item.status === 'resolved' ? `<button class="adm-btn ghost" type="button" data-status="read">${tr('Volver a abrir', 'Reopen')}</button>` : `<button class="adm-btn ghost" type="button" data-status="resolved">${tr('Marcar como resuelto', 'Mark as resolved')}</button>`}
            ${byChat || canMail ? handoffButton(item, canMail, false) : ''}</div>`;
}

// El asunto de la respuesta, en el idioma de quien escribió.
export const replySubject = (item) => (item.language === 'en' ? 'Re: your message to Solara Field School' : 'Re: tu mensaje a Solara Field School');

// Cómo se llama lo que se pasó, según quién lo mira.
const passedTo = (canMail) => (canMail ? tr('Para la administración', 'For administrators') : tr('Con la administración', 'With administrators'));

function messageRow(item, options) {
    const name = item.name || tr('Sin nombre', 'No name');
    const deadline = privacyDeadline(item);
    const facts = [item.email ? `<a href="mailto:${esc(item.email)}?subject=${encodeURIComponent(replySubject(item))}">${esc(item.email)}</a>` : tr('sin correo', 'no email address'), item.topic && esc(topicText(item.topic)), item.page && esc(origin(item.page)), item.topic === 'opinion' ? `<a href="#/mensajes?ver=opiniones&estado=todas">${tr('ver las opiniones', 'see the reviews')}</a>` : item.reference && `ref. ${esc(item.reference)}`,
        otherLanguage(item) && tr('usa el sitio en inglés', 'uses the site in Spanish'), options.canUsers && item.user_id && `<a href="#/personas/${encodeURIComponent(item.user_id)}">${tr('ver su cuenta', 'view their account')}</a>`].filter(Boolean);
    return `<details class="adm-msg${item.status === 'new' ? ' is-new' : ''}" data-id="${esc(item.id)}"${options.open?.has(String(item.id)) ? ' open' : ''}>
        <summary>${avatar(name)}<span class="adm-msg-who">${esc(name)}</span><span class="adm-msg-text"><span class="adm-msg-kind">${esc(KINDS[item.kind] ?? item.kind)}</span> ${esc(item.message)}</span>
            <span class="adm-msg-marks">${deadline?.mark ?? ''}${item.escalated_at && item.status !== 'resolved' ? pill(passedTo(options.canMail), 'info') : ''}${badge(item.status)}</span><time datetime="${esc(item.created_at)}" title="${esc(when(item.created_at))}">${day(item.created_at)}</time></summary>
        <div class="adm-msg-body"><div class="adm-msg-main">${handoffBand(item.desk?.handoff, { passed: Boolean(item.escalated_at) && item.status !== 'resolved', answers: options.canMail })}<p class="adm-muted adm-small">${when(item.created_at)} · ${facts.join(' · ')}</p>
            ${deadline ? `<p class="adm-small">${deadline.mark} ${esc(deadline.text)}</p>` : ''}<p class="adm-pre">${esc(item.message)}</p>
            ${answers(item, options)}
            <form class="adm-form adm-msg-note" novalidate>${field('admin_note', tr('Nota fija (la persona no la ve)', 'Pinned note (the person doesn’t see it)'), item.admin_note ?? '', { attrs: 'maxlength="2000"' })}${select('status', tr('Al guardar, queda como', 'When you save, mark it as'), ['new', 'read', 'resolved'].map((key) => [key, STATUS[key][0]]), item.status === 'new' ? 'read' : item.status)}
                <div class="adm-form-foot wide"><p class="adm-error" role="alert"></p><button class="adm-btn danger sm" type="button" data-delete>${tr('Borrar', 'Delete')}</button><button class="adm-btn ghost sm" type="submit">${tr('Guardar nota', 'Save note')}</button></div></form></div>
            <div class="adm-msg-side" data-desk-slot></div></div></details>`;
}

const NONE = {
    '': tr('No hay mensajes por atender. Todo está al día.', 'There are no messages to handle. You’re all caught up.'), new: tr('No hay mensajes nuevos.', 'There are no new messages.'), read: tr('No hay mensajes leídos sin resolver.', 'There are no read messages left to resolve.'),
    datos: tr('Nadie ha escrito sobre sus datos personales.', 'Nobody has written about their personal data.'), organizaciones: tr('Ninguna organización ha escrito todavía.', 'No organization has written yet.'), administracion: tr('No hay mensajes esperando a la administración.', 'There are no messages waiting for an administrator.'),
    resolved: tr('Todavía no hay mensajes resueltos.', 'There are no resolved messages yet.'), todos: tr('Todavía no ha llegado ningún mensaje.', 'No messages have arrived yet.')
};

// `canMail`, `canChat` y `canUsers`: lo que puede hacer esta cuenta. `open`: mensajes que están desplegados.
export function messagesPage({ data, filters, exportUrl, ...options }) {
    const view = viewOf(filters.estado)[0];
    const link = (extra) => listUrl('mensajes', { ...filters, mensaje: '', ...extra });
    const searching = hasFilters({ ...filters, estado: '' });
    return `${head(tr('Mensajes', 'Messages'), tr('Preguntas, comentarios, quejas y pedidos de ayuda del formulario «Escríbenos».', 'Questions, comments, complaints and requests for help from the “Write to us” form.'), downloadMenu([{ kind: 'feedback', name: tr('Mensajes', 'Messages'), file: tr('mensajes', 'messages'), url: exportUrl, query: messageQuery(filters) }], exportNote({ ...filters, estado: view === 'todos' ? '' : view || 'open' }, data.total)))}
        ${messageTabs('')}
        ${filterBar({ label: tr('Buscar en los mensajes', 'Search messages'), hint: tr('Nombre, correo o texto', 'Name, email address or text'), q: filters.q, chips: VIEWS.map(([key, , text, count]) => ({ href: link({ estado: key }), text: key === 'administracion' ? passedTo(options.canMail) : text, count: data.counts?.[count], on: key === view })), hidden: { estado: view },
        selects: filterSelect('tipo', tr('Tipo', 'Type'), [['', tr('Todos', 'All')], ...Object.entries(KINDS)], filters.tipo) + filterSelect('respuesta', tr('Respuesta', 'Reply'), [['', tr('Todos', 'All')], ...Object.entries(ANSWERED).map(([key, [, text]]) => [key, text])], filters.respuesta) })}
        ${filterSummary({ section: 'mensajes', filters: { ...filters, estado: view }, total: data.total, page: data.page, pageSize: data.pageSize, one: tr('mensaje', 'message'), many: tr('mensajes', 'messages'), labels: { q: searchLabel, mensaje: () => tr('un solo mensaje', 'a single message'), tipo: (value) => KINDS[value], respuesta: (value) => ANSWERED[value]?.[1] },
        note: ['', 'datos', 'organizaciones', 'administracion'].includes(view) && data.total > 1 ? tr('Primero, los que llevan más tiempo esperando.', 'The ones waiting the longest come first.') : '' })}
        <div id="feedback-list"${data.feedback.length ? ' class="adm-inbox"' : ''}>${data.feedback.map((item) => messageRow(item, options)).join('')
        || `<div class="adm-card adm-empty">${emptyArt(searching ? 'buscar' : 'mensajes')}<p>${searching ? tr('Nada coincide con estos filtros.', 'Nothing matches these filters.') : NONE[view]}</p>${searching ? `<a class="adm-btn ghost sm" href="${esc(listUrl('mensajes', { estado: view }))}">${tr('Quitar filtros', 'Clear filters')}</a>` : ''}</div>`}</div>
        ${pager(data, listUrl('mensajes', { ...filters, estado: view }))}`;
}

// Ventana «Responder en el chat».
export const chatReplyForm = (item) => `<form novalidate><h2>${tr('Responder en el chat', 'Reply in the chat')}</h2>
    <p class="adm-muted">${tr(`${esc(item.name || 'La persona')} lo lee en el chat de su campus y recibe una notificación. No se envía por correo.`, `${esc(item.name || 'This person')} will read it in their campus chat and get a notification. It isn’t sent by email.`)}${otherLanguage(item) ? ` ${tr('Usa el sitio en inglés.', 'They use the site in Spanish.')}` : ''}</p>
    <blockquote class="adm-quote adm-pre">${esc(item.message)}</blockquote>
    <div class="adm-form"><label class="adm-field wide"><span>${tr('Tu respuesta', 'Your reply')}</span><textarea name="body" rows="6" maxlength="${REPLY_MAX}" required autofocus></textarea></label>
    <div class="wide">${check('done', tr('Marcar el mensaje como resuelto', 'Mark the message as resolved'), true)}</div></div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Enviar respuesta', 'Send reply')}</button></div></form>`;
