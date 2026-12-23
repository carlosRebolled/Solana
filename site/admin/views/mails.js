// Vistas de «Correos»: lo que el equipo envió desde el panel y la ventana para escribir.
import { esc, when, dateText, pill } from '../core/format.js';
import { field, check, head, empty, noMatches, pager, person, rowMenu } from '../core/html.js';
import { tr } from '../core/language.js';
import { filterBar, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';

const INBOX = 'https://mail.google.com/';

// Filtros de Correos, con el nombre que llevan en la dirección. `mailQuery` los pasa a los del servidor.
export const MAIL_FILTERS = ['q', 'tipo', 'de', 'desde', 'hasta'];
export const mailQuery = (filters) => ({ q: filters.q, type: { respuestas: 'reply', otros: 'other' }[filters.tipo] ?? '', sender: filters.de, from: filters.desde, to: filters.hasta });
const TYPES = [['', tr('Todos', 'All')], ['respuestas', tr('Respuestas a mensajes', 'Replies to messages')], ['otros', tr('Los demás', 'Everything else')]];

// `status`: servicio de correo (ver mailStatus en server/src/lib/mail.js).
export const mailsPage = ({ data, q = '', filters: given = {}, demo = false }) => {
    const filters = { q, tipo: '', de: '', desde: '', hasta: '', ...given };
    const senders = data.senders ?? [];
    return `${head(tr('Correos', 'Emails'), tr('Lo que el equipo escribió desde el panel: respuestas, avisos y correos nuevos.', 'What the team has written from the panel: replies, notices and new emails.'),
    `<a class="adm-btn ghost" href="${INBOX}" target="_blank" rel="noopener">${tr('Abrir la bandeja en Gmail', 'Open the inbox in Gmail')} ↗</a><button class="adm-btn" type="button" id="new-mail" ${data.status.configured ? '' : 'disabled'}>${tr('Escribir correo', 'Write an email')}</button>`)}
    <p class="adm-note">${demo ? tr('En la demostración no sale ningún correo: solo queda anotado en este navegador.', 'In the demo no email is sent: it’s only recorded in this browser.')
        : data.status.configured ? tr(`Salen desde ${esc(data.status.from)}. Si la persona contesta, su respuesta llega a la bandeja de ese correo en Gmail, no a este panel.`, `They’re sent from ${esc(data.status.from)}. If the person replies, their answer goes to that address’s Gmail inbox, not to this panel.`)
            : tr('Todavía no se puede escribir desde aquí: el correo de la escuela no está configurado en este servidor. Pídeselo a quien da soporte técnico (server/README.md, «Correo saliente»).', 'You can’t write from here yet: the school’s email isn’t set up on this server. Ask whoever handles technical support (server/README.md, “Correo saliente”).')}</p>
    ${filterBar({ id: 'mail-search', label: tr('Buscar correos', 'Search emails'), hint: tr('Persona, asunto o texto', 'Person, subject or text'), q: filters.q, selects: filterSelect('tipo', tr('Tipo', 'Type'), TYPES, filters.tipo) + (senders.length > 1 || filters.de ? filterSelect('de', tr('Lo envió', 'Sent by'), [['', tr('Todo el equipo', 'The whole team')], ...senders.map((row) => [row.id, row.name])], filters.de) : ''),
        more: moreFilters(filters, ['desde', 'hasta'], `${filterDate('desde', tr('Desde', 'From'), filters.desde)}${filterDate('hasta', tr('Hasta', 'To'), filters.hasta)}<button class="adm-btn ghost sm" type="submit">${tr('Aplicar', 'Apply')}</button>`) })}
    ${filterSummary({ section: 'correos', filters, ...data, one: tr('correo', 'email'), many: tr('correos', 'emails'), labels: { q: searchLabel, tipo: (value) => TYPES.find(([key]) => key === value)?.[1], de: (value) => `${tr('Lo envió', 'Sent by')} ${senders.find((row) => row.id === value)?.name ?? tr('otra persona', 'someone else')}`, desde: (value) => `${tr('Desde', 'From')} ${dateText(value)}`, hasta: (value) => `${tr('Hasta', 'To')} ${dateText(value)}` } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Para', 'To')}</th><th>${tr('Asunto', 'Subject')}</th><th>${tr('Lo envió', 'Sent by')}</th><th>${tr('Fecha', 'Date')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${data.mails.length ? data.mails.map((mail) => `<tr data-id="${esc(mail.id)}"><td class="is-main" data-label="${tr('Para', 'To')}">${person({ name: mail.to_name || mail.to_email, email: mail.to_name ? mail.to_email : '' })}</td>
        <td class="is-wide" data-label="${tr('Asunto', 'Subject')}"><span class="adm-clip">${esc(mail.subject)}</span>${mail.feedback_id ? ` ${pill(tr('Respuesta', 'Reply'), 'info')}` : ''}</td><td data-label="${tr('Lo envió', 'Sent by')}">${esc(mail.sender ?? '—')}</td><td data-label="${tr('Fecha', 'Date')}"><span class="nowrap">${when(mail.created_at)}</span></td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-view aria-label="${tr(`Ver el correo «${esc(mail.subject)}»`, `View the email “${esc(mail.subject)}”`)}">${tr('Ver', 'View')}</button>${rowMenu(`correo-${mail.id}`, tr(`correo «${mail.subject}»`, `email “${mail.subject}”`), `<button class="adm-btn ghost sm" type="button" data-again>${tr('Escribir otra vez', 'Write again')}</button><button class="adm-btn danger sm" type="button" data-delete aria-label="${tr(`Borrar del historial «${esc(mail.subject)}»`, `Delete “${esc(mail.subject)}” from history`)}">${tr('Borrar del historial', 'Delete from history')}</button>`)}</div></td></tr>`).join('')
        : hasFilters(filters) ? noMatches(5, '#/correos') : empty(tr('Todavía no se ha enviado ningún correo desde el panel.', 'No emails have been sent from the panel yet.'), 5, { name: 'correos' })}
    </tbody></table></div>${pager(data, listUrl('correos', filters))}`;
};

export const mailDetail = (mail) => `<div class="adm-dialog-body"><h2>${esc(mail.subject)}</h2><p class="adm-muted adm-small">${tr('Para', 'To')} ${esc(mail.to_name ? `${mail.to_name} · ${mail.to_email}` : mail.to_email)} · ${when(mail.created_at)}</p>
    <p class="adm-pre">${esc(mail.body)}</p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button><button class="adm-btn" type="button" data-again>${tr('Escribir otra vez', 'Write again')}</button></div></div>`;

// `fixed`: responde a alguien, así que el destinatario no se cambia. `quote`: su mensaje. `done`: texto de la casilla
// que cierra el pendiente al enviar («Marcar como resuelto»).
export const mailForm = ({ title = tr('Escribir correo', 'Write an email'), to = '', name = '', subject = '', body = '', fixed = false, quote = '', done = '', from = '', demo = false }) => `<form novalidate><h2>${esc(title)}</h2>
    ${quote ? `<p class="adm-label">${tr('Su mensaje', 'Their message')}</p><p class="adm-pre">${esc(quote)}</p>` : ''}<div class="adm-form" ${quote ? 'style="margin-top:14px"' : ''}>
    ${field('to', tr('Para', 'To'), to, { type: 'email', required: true, wide: true, attrs: fixed ? 'readonly' : `maxlength="254" autocomplete="off"${to ? '' : ' autofocus'}`, help: fixed && name ? name : '' })}
    ${field('subject', tr('Asunto', 'Subject'), subject, { required: true, wide: true, attrs: 'maxlength="160"' })}
    ${field('body', tr('Mensaje', 'Message'), body, { type: 'textarea', required: true, wide: true, attrs: `maxlength="10000" rows="10"${to ? ' autofocus' : ''}`, help: tr('El nombre de la escuela se agrega solo al final.', 'The school’s name is added at the end automatically.') })}
    ${done ? `<div class="wide">${check('done', done, true)}</div>` : ''}</div>
    <p class="adm-muted adm-small">${demo ? tr('En la demostración no sale ningún correo.', 'In the demo no email is sent.') : tr(`Sale desde ${esc(from)}. La respuesta llegará a esa bandeja en Gmail.`, `It’s sent from ${esc(from)}. The reply will go to that Gmail inbox.`)}</p>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Enviar correo', 'Send email')}</button></div></form>`;
