// Vistas de «Correos»: lo que el equipo envió desde el panel y la ventana para escribir.
import { esc, when, dateText, pill } from '../core/format.js';
import { field, check, head, empty, noMatches, pager, person, rowMenu } from '../core/html.js';
import { filterBar, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';

const INBOX = 'https://mail.google.com/';

// Filtros de Correos, con el nombre que llevan en la dirección. `mailQuery` los pasa a los del servidor.
export const MAIL_FILTERS = ['q', 'tipo', 'de', 'desde', 'hasta'];
export const mailQuery = (filters) => ({ q: filters.q, type: { respuestas: 'reply', otros: 'other' }[filters.tipo] ?? '', sender: filters.de, from: filters.desde, to: filters.hasta });
const TYPES = [['', 'Todos'], ['respuestas', 'Respuestas a mensajes'], ['otros', 'Los demás']];

// `status`: servicio de correo (ver mailStatus en server/src/lib/mail.js).
export const mailsPage = ({ data, q = '', filters: given = {}, demo = false }) => {
    const filters = { q, tipo: '', de: '', desde: '', hasta: '', ...given };
    const senders = data.senders ?? [];
    return `${head('Correos', 'Lo que el equipo escribió desde el panel: respuestas, avisos y correos nuevos.',
    `<a class="adm-btn ghost" href="${INBOX}" target="_blank" rel="noopener">Abrir la bandeja en Gmail ↗</a><button class="adm-btn" type="button" id="new-mail" ${data.status.configured ? '' : 'disabled'}>Escribir correo</button>`)}
    <p class="adm-note">${demo ? 'En la demostración no sale ningún correo: solo queda anotado en este navegador.'
        : data.status.configured ? `Salen desde ${esc(data.status.from)}. Si la persona contesta, su respuesta llega a la bandeja de ese correo en Gmail, no a este panel.`
            : 'Todavía no se puede escribir desde aquí: el correo de la escuela no está configurado en este servidor. Pídeselo a quien da soporte técnico (server/README.md, «Correo saliente»).'}</p>
    ${filterBar({ id: 'mail-search', label: 'Buscar correos', hint: 'Persona, asunto o texto', q: filters.q, selects: filterSelect('tipo', 'Tipo', TYPES, filters.tipo) + (senders.length > 1 || filters.de ? filterSelect('de', 'Lo envió', [['', 'Todo el equipo'], ...senders.map((row) => [row.id, row.name])], filters.de) : ''),
        more: moreFilters(filters, ['desde', 'hasta'], `${filterDate('desde', 'Desde', filters.desde)}${filterDate('hasta', 'Hasta', filters.hasta)}<button class="adm-btn ghost sm" type="submit">Aplicar</button>`) })}
    ${filterSummary({ section: 'correos', filters, ...data, one: 'correo', many: 'correos', labels: { q: searchLabel, tipo: (value) => TYPES.find(([key]) => key === value)?.[1], de: (value) => `Lo envió ${senders.find((row) => row.id === value)?.name ?? 'otra persona'}`, desde: (value) => `Desde ${dateText(value)}`, hasta: (value) => `Hasta ${dateText(value)}` } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Para</th><th>Asunto</th><th>Lo envió</th><th>Fecha</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${data.mails.length ? data.mails.map((mail) => `<tr data-id="${esc(mail.id)}"><td class="is-main" data-label="Para">${person({ name: mail.to_name || mail.to_email, email: mail.to_name ? mail.to_email : '' })}</td>
        <td class="is-wide" data-label="Asunto"><span class="adm-clip">${esc(mail.subject)}</span>${mail.feedback_id ? ` ${pill('Respuesta', 'info')}` : ''}</td><td data-label="Lo envió">${esc(mail.sender ?? '—')}</td><td data-label="Fecha"><span class="nowrap">${when(mail.created_at)}</span></td>
        <td class="is-actions" data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-view aria-label="Ver el correo «${esc(mail.subject)}»">Ver</button>${rowMenu(`correo-${mail.id}`, `correo «${mail.subject}»`, `<button class="adm-btn ghost sm" type="button" data-again>Escribir otra vez</button><button class="adm-btn danger sm" type="button" data-delete aria-label="Borrar del historial «${esc(mail.subject)}»">Borrar del historial</button>`)}</div></td></tr>`).join('')
        : hasFilters(filters) ? noMatches(5, '#/correos') : empty('Todavía no se ha enviado ningún correo desde el panel.', 5, { name: 'correos' })}
    </tbody></table></div>${pager(data, listUrl('correos', filters))}`;
};

export const mailDetail = (mail) => `<div class="adm-dialog-body"><h2>${esc(mail.subject)}</h2><p class="adm-muted adm-small">Para ${esc(mail.to_name ? `${mail.to_name} · ${mail.to_email}` : mail.to_email)} · ${when(mail.created_at)}</p>
    <p class="adm-pre">${esc(mail.body)}</p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button><button class="adm-btn" type="button" data-again>Escribir otra vez</button></div></div>`;

// `fixed`: responde a alguien, así que el destinatario no se cambia. `quote`: su mensaje. `done`: texto de la casilla
// que cierra el pendiente al enviar («Marcar como resuelto»).
export const mailForm = ({ title = 'Escribir correo', to = '', name = '', subject = '', body = '', fixed = false, quote = '', done = '', from = '', demo = false }) => `<form novalidate><h2>${esc(title)}</h2>
    ${quote ? `<p class="adm-label">Su mensaje</p><p class="adm-pre">${esc(quote)}</p>` : ''}<div class="adm-form" ${quote ? 'style="margin-top:14px"' : ''}>
    ${field('to', 'Para', to, { type: 'email', required: true, wide: true, attrs: fixed ? 'readonly' : `maxlength="254" autocomplete="off"${to ? '' : ' autofocus'}`, help: fixed && name ? name : '' })}
    ${field('subject', 'Asunto', subject, { required: true, wide: true, attrs: 'maxlength="160"' })}
    ${field('body', 'Mensaje', body, { type: 'textarea', required: true, wide: true, attrs: `maxlength="10000" rows="10"${to ? ' autofocus' : ''}`, help: 'El nombre de la escuela se agrega solo al final.' })}
    ${done ? `<div class="wide">${check('done', done, true)}</div>` : ''}</div>
    <p class="adm-muted adm-small">${demo ? 'En la demostración no sale ningún correo.' : `Sale desde ${esc(from)}. La respuesta llegará a esa bandeja en Gmail.`}</p>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">Enviar correo</button></div></form>`;
