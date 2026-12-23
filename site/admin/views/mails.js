// Vistas de «Correos»: lo que el equipo envió desde el panel y la ventana para escribir.
import { esc, when } from '../core/format.js';
import { field, check, head, empty, pager } from '../core/html.js';

const INBOX = 'https://mail.google.com/';

// `status`: servicio de correo (ver mailStatus en server/src/lib/mail.js).
export const mailsPage = ({ data, q, demo = false }) => `${head('Correos', 'Lo que el equipo escribió desde el panel: respuestas, avisos y correos nuevos.',
    `<a class="adm-btn ghost" href="${INBOX}" target="_blank" rel="noopener">Abrir la bandeja en Gmail ↗</a><button class="adm-btn" type="button" id="new-mail" ${data.status.configured ? '' : 'disabled'}>Escribir correo</button>`)}
    <p class="adm-note">${demo ? 'En la demostración no sale ningún correo: solo queda anotado en este navegador.'
        : data.status.configured ? `Salen desde ${esc(data.status.from)}. Si la persona contesta, su respuesta llega a la bandeja de ese correo en Gmail, no a este panel.`
            : 'El correo saliente no está configurado en este servidor. Los pasos están en server/README.md, en «Correo saliente».'}</p>
    <form class="adm-toolbar" id="mail-search" role="search">${field('q', 'Buscar por persona, correo, asunto o texto', q, { type: 'search', attrs: 'maxlength="120"' })}<button class="adm-btn" type="submit">Buscar</button></form>
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Para</th><th>Asunto</th><th>Lo envió</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${data.mails.length ? data.mails.map((mail) => `<tr data-id="${esc(mail.id)}"><td data-label="Fecha">${when(mail.created_at)}</td>
        <td data-label="Para">${mail.to_name ? `<strong>${esc(mail.to_name)}</strong><br>` : ''}<span class="adm-small">${esc(mail.to_email)}</span></td>
        <td data-label="Asunto">${esc(mail.subject)}${mail.feedback_id ? ' <span class="adm-badge info">Respuesta</span>' : ''}</td><td data-label="Lo envió">${esc(mail.sender ?? '—')}</td>
        <td data-label="Acciones"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-view aria-label="Ver el correo «${esc(mail.subject)}»">Ver</button><button class="adm-btn danger sm" type="button" data-delete aria-label="Borrar del historial «${esc(mail.subject)}»">Borrar</button></div></td></tr>`).join('')
        : empty(q ? 'Ningún correo coincide con la búsqueda.' : 'Todavía no se ha enviado ningún correo desde el panel.', 5)}
    </tbody></table></div>${pager(data, `#/correos?q=${encodeURIComponent(q)}`)}`;

export const mailDetail = (mail) => `<div class="adm-dialog-body"><h2>${esc(mail.subject)}</h2><p class="adm-muted adm-small">Para ${esc(mail.to_name ? `${mail.to_name} · ${mail.to_email}` : mail.to_email)} · ${when(mail.created_at)}</p>
    <p class="adm-pre">${esc(mail.body)}</p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cerrar</button></div></div>`;

// `fixed`: responde a alguien, así que el destinatario no se cambia. `quote`: su mensaje. `done`: texto de la casilla
// que cierra el pendiente al enviar («Marcar como resuelto»).
export const mailForm = ({ title = 'Escribir correo', to = '', name = '', subject = '', body = '', fixed = false, quote = '', done = '', from = '', demo = false }) => `<form novalidate><h2>${esc(title)}</h2>
    ${quote ? `<p class="adm-label">Su mensaje</p><p class="adm-pre">${esc(quote)}</p>` : ''}<div class="adm-form" ${quote ? 'style="margin-top:14px"' : ''}>
    ${field('to', 'Para', to, { type: 'email', required: true, wide: true, attrs: fixed ? 'readonly' : `maxlength="254" autocomplete="off"${to ? '' : ' autofocus'}`, help: fixed && name ? name : '' })}
    ${field('subject', 'Asunto', subject, { required: true, wide: true, attrs: 'maxlength="160"' })}
    ${field('body', 'Mensaje', body, { type: 'textarea', required: true, wide: true, attrs: `maxlength="10000" rows="10"${to ? ' autofocus' : ''}`, help: 'El nombre de la escuela se agrega solo al final.' })}
    ${done ? `<div class="wide">${check('done', done, true)}</div>` : ''}</div>
    <p class="adm-muted adm-small">${demo ? 'En la demostración no sale ningún correo.' : `Sale desde ${esc(from)}. La respuesta llegará a esa bandeja en Gmail.`}</p>
    <p class="adm-error" role="alert"></p><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn" type="submit">Enviar correo</button></div></form>`;
