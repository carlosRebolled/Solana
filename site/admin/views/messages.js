// Vistas de «Mensajes»: lo que llega del formulario «Escríbenos», en renglones que se abren.
import { esc, when, day, badge, pill, dateText, businessDaysAfter, KINDS } from '../core/format.js';
import { schoolToday } from '../../js/course-sale.js';
import { field, select, check, head, pager, csvLink, avatar } from '../core/html.js';
import { exportLabel, filterBar, filterSummary, filterSelect, listUrl, hasFilters, searchLabel } from '../core/filters.js';
import { icon } from '../core/icons.js';
import { PAGES } from '../models/texts.js';

const PRIVACY = 'datos personales';
const REPLY_MAX = 2000;

// Filtros rápidos: [dirección, filtro en el servidor, nombre, cuenta]. El primero es el de entrada.
const VIEWS = [
    ['', { status: 'open' }, 'Por atender', 'open'], ['new', { status: 'new' }, 'Nuevos', 'new'], ['read', { status: 'read' }, 'Leídos', 'read'], ['datos', { topic: PRIVACY }, 'Datos personales', 'privacy'],
    ['administracion', { escalated: '1' }, 'Para la administración', 'escalated'], ['resolved', { status: 'resolved' }, 'Resueltos', 'resolved'], ['todos', {}, 'Todos', 'total']
];
const viewOf = (slug) => VIEWS.find(([key]) => key === slug) ?? VIEWS[0];
const ANSWERED = { si: ['yes', 'Ya respondidos'], no: ['no', 'Sin responder'] };

// De los filtros de la dirección a los del servidor.
export const messageQuery = ({ estado, q, tipo, respuesta }) => ({ ...viewOf(estado)[1], q, kind: tipo, answered: ANSWERED[respuesta]?.[0] ?? '' });

// Si un mensaje sigue siendo de la lista que se está viendo después de cambiarlo.
export function belongs(item, { estado, respuesta }) {
    const [, { status, topic, escalated }] = viewOf(estado);
    const answered = Boolean(item.replied_at || item.answered_at);
    return (!status || (status === 'open' ? item.status !== 'resolved' : item.status === status)) && (!topic || item.topic === topic)
        && (!escalated || (Boolean(item.escalated_at) && item.status !== 'resolved')) && (!respuesta || answered === (respuesta === 'si'));
}

// Quien pide ver, corregir o borrar sus datos debe tener respuesta en cinco días hábiles (política de privacidad y Ley 8968).
function privacyDeadline(item) {
    if (item.topic !== PRIVACY || item.status === 'resolved') return null;
    const last = businessDaysAfter(item.created_at, 5);
    const late = last < schoolToday();
    return { mark: pill(late ? 'Plazo vencido' : 'Con plazo', late ? 'bad' : 'warn'), text: `${late ? 'Había que responder' : 'Responde'} a más tardar el ${dateText(last)}: cinco días hábiles, sin descontar feriados.` };
}

// «la página «Portada»» en vez de «/index.html».
function origin(page) {
    const name = PAGES.find(([key]) => key === page.replace(/^.*\/|\.html$/g, ''))?.[1];
    return name ? `desde la página «${name}»` : `desde ${page}`;
}

// Por qué no se puede responder en el chat del campus.
const NO_CHAT = {
    guest: 'Escribió sin entrar a su cuenta: no hay un chat a donde responderle.', other: 'Dejó un correo distinto al de su cuenta: por seguridad, no se responde en ese chat.',
    disabled: 'Su cuenta está desactivada y no puede leer el chat.', staff: 'Escribió con una cuenta del equipo, que no tiene chat de estudiante.'
};

function answers(item, { canMail, canChat }) {
    const byChat = item.reach === 'chat' && canChat;
    const reason = byChat ? '' : `${NO_CHAT[item.reach] ?? ''} ${canMail ? (item.email ? 'Respóndele por correo.' : 'Tampoco dejó un correo.') : item.email ? (item.escalated_at ? 'Ya lo tiene la administración, que le responde por correo.' : 'Pásalo a la administración para que le responda por correo.') : 'Tampoco dejó un correo.'}`.trim();
    const past = [item.answered_at && `Respondido en el campus el ${when(item.answered_at)}`, item.replied_at && `Respondido por correo el ${when(item.replied_at)}`].filter(Boolean);
    return `${past.length ? `<p class="adm-msg-past">${past.map(esc).join(' · ')}${item.answered_at && item.chat_id ? ` · <a href="#/chat/${encodeURIComponent(item.chat_id)}">Ver la conversación</a>` : ''}</p>` : ''}
        ${reason ? `<p class="adm-muted adm-small">${esc(reason)}</p>` : ''}
        <div class="adm-actions">${byChat ? '<button class="adm-btn" type="button" data-chat>Responder en el chat</button>' : ''}${canMail && item.email ? `<button class="adm-btn${byChat ? ' ghost' : ''}" type="button" data-reply>Responder por correo</button>` : ''}
            ${item.status === 'new' ? '<button class="adm-btn ghost" type="button" data-status="read">Marcar como leído</button>' : ''}${item.status === 'resolved' ? '<button class="adm-btn ghost" type="button" data-status="read">Volver a abrir</button>' : '<button class="adm-btn ghost" type="button" data-status="resolved">Marcar como resuelto</button>'}
            ${item.status === 'resolved' ? '' : item.escalated_at ? '<button class="adm-btn ghost" type="button" data-escalate="no">Quitar de la administración</button>' : canMail ? '' : '<button class="adm-btn ghost" type="button" data-escalate="yes">Pasar a la administración</button>'}</div>`;
}

function messageRow(item, options) {
    const name = item.name || 'Sin nombre';
    const deadline = privacyDeadline(item);
    const facts = [item.email ? `<a href="mailto:${esc(item.email)}?subject=${encodeURIComponent('Re: tu mensaje a Solara Field School')}">${esc(item.email)}</a>` : 'sin correo', item.topic && `sobre ${esc(item.topic)}`, item.page && esc(origin(item.page)), item.reference && `ref. ${esc(item.reference)}`,
        item.language === 'en' && 'usa el sitio en inglés', options.canUsers && item.user_id && `<a href="#/personas/${encodeURIComponent(item.user_id)}">ver su cuenta</a>`].filter(Boolean);
    return `<details class="adm-msg${item.status === 'new' ? ' is-new' : ''}" data-id="${esc(item.id)}"${options.open?.has(String(item.id)) ? ' open' : ''}>
        <summary>${avatar(name)}<span class="adm-msg-who">${esc(name)}</span><span class="adm-msg-text"><span class="adm-msg-kind">${esc(KINDS[item.kind] ?? item.kind)}</span> ${esc(item.message)}</span>
            <span class="adm-msg-marks">${deadline?.mark ?? ''}${item.escalated_at && item.status !== 'resolved' ? pill('Para la administración', 'info') : ''}${badge(item.status)}</span><time datetime="${esc(item.created_at)}" title="${esc(when(item.created_at))}">${day(item.created_at)}</time></summary>
        <div class="adm-msg-body"><p class="adm-muted adm-small">${when(item.created_at)} · ${facts.join(' · ')}</p>
            ${deadline ? `<p class="adm-small">${deadline.mark} ${esc(deadline.text)}</p>` : ''}<p class="adm-pre">${esc(item.message)}</p>
            ${answers(item, options)}
            <form class="adm-form adm-msg-note">${field('admin_note', 'Nota para el equipo (la persona no la ve)', item.admin_note ?? '', { attrs: 'maxlength="2000"' })}${select('status', 'Al guardar, queda como', [['new', 'Nuevo'], ['read', 'Leído'], ['resolved', 'Resuelto']], item.status === 'new' ? 'read' : item.status)}
                <div class="adm-form-foot wide"><p class="adm-error" role="alert"></p><button class="adm-btn danger sm" type="button" data-delete>Borrar</button><button class="adm-btn ghost sm" type="submit">Guardar nota</button></div></form></div></details>`;
}

const NONE = { '': 'No hay mensajes por atender. Todo está al día.', new: 'No hay mensajes nuevos.', read: 'No hay mensajes leídos sin resolver.', datos: 'Nadie ha escrito sobre sus datos personales.', administracion: 'No hay mensajes esperando a la administración.', resolved: 'Todavía no hay mensajes resueltos.', todos: 'Todavía no ha llegado ningún mensaje.' };

// `canMail`, `canChat` y `canUsers`: lo que puede hacer esta cuenta. `open`: mensajes que están desplegados.
export function messagesPage({ data, filters, exportUrl, ...options }) {
    const view = viewOf(filters.estado)[0];
    const link = (extra) => listUrl('mensajes', { ...filters, ...extra });
    const searching = hasFilters({ ...filters, estado: '' });
    return `${head('Mensajes', 'Preguntas, comentarios, quejas y pedidos de ayuda del formulario «Escríbenos».', csvLink(exportUrl, 'mensajes', exportLabel({ ...filters, estado: view === 'todos' ? '' : view || 'open' }, data.total)))}
        ${filterBar({ label: 'Buscar en los mensajes', hint: 'Nombre, correo o texto', q: filters.q, chips: VIEWS.map(([key, , text, count]) => ({ href: link({ estado: key }), text, count: data.counts?.[count], on: key === view })), hidden: { estado: view },
        selects: filterSelect('tipo', 'Tipo', [['', 'Todos'], ...Object.entries(KINDS)], filters.tipo) + filterSelect('respuesta', 'Respuesta', [['', 'Todos'], ...Object.entries(ANSWERED).map(([key, [, text]]) => [key, text])], filters.respuesta) })}
        ${filterSummary({ section: 'mensajes', filters: { ...filters, estado: view }, total: data.total, page: data.page, pageSize: data.pageSize, one: 'mensaje', many: 'mensajes', labels: { q: searchLabel, tipo: (value) => KINDS[value], respuesta: (value) => ANSWERED[value]?.[1] },
        note: ['', 'datos', 'administracion'].includes(view) && data.total > 1 ? 'Primero, los que llevan más tiempo esperando.' : '' })}
        <div id="feedback-list"${data.feedback.length ? ' class="adm-inbox"' : ''}>${data.feedback.map((item) => messageRow(item, options)).join('')
        || `<div class="adm-card adm-empty">${icon(searching ? 'buscar' : 'mensajes')}<p>${searching ? 'Nada coincide con estos filtros.' : NONE[view]}</p>${searching ? `<a class="adm-btn ghost sm" href="${esc(listUrl('mensajes', { estado: view }))}">Quitar filtros</a>` : ''}</div>`}</div>
        ${pager(data, listUrl('mensajes', { ...filters, estado: view }))}`;
}

// Ventana «Responder en el chat».
export const chatReplyForm = (item) => `<form novalidate><h2>Responder en el chat</h2>
    <p class="adm-muted">${esc(item.name || 'La persona')} lo lee en el chat de su campus y recibe una notificación. No se envía por correo.${item.language === 'en' ? ' Usa el sitio en inglés.' : ''}</p>
    <blockquote class="adm-quote adm-pre">${esc(item.message)}</blockquote>
    <div class="adm-form"><label class="adm-field wide"><span>Tu respuesta</span><textarea name="body" rows="6" maxlength="${REPLY_MAX}" required autofocus></textarea></label>
    <div class="wide">${check('done', 'Marcar el mensaje como resuelto', true)}</div></div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">Enviar respuesta</button></div></form>`;
