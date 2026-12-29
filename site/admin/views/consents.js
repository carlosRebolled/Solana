// Los permisos de 16 y 17 años de una organización: quién lo pidió, quién lo firmó y qué puede hacer Solara con cada uno.
import { esc, when, dateText, pill, plural } from '../core/format.js';
import { field, formFoot, copyButton } from '../core/html.js';
import { tr, pick } from '../core/language.js';
import { RELATIONS } from '../../js/consent-text.js';

const STATES = {
    sent: ['', () => tr('Falta la firma', 'Waiting for signature')], expired: ['warn', () => tr('El enlace venció', 'Link expired')], signed: ['warn', () => tr('Por revisar', 'To review')], approved: ['ok', () => tr('Aprobado', 'Approved')],
    rejected: ['bad', () => tr('No aprobado', 'Not approved')], declined: ['bad', () => tr('Dijo que no', 'Declined')], revoked: ['bad', () => tr('Retirado por la familia', 'Withdrawn by the family')], canceled: ['', () => tr('Salió del equipo', 'Left the team')]
};
const line = (label, value) => (value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : '');
const button = (action, text, tone = '') => `<button class="adm-btn sm${tone}" type="button" data-consent-do="${action}">${text}</button>`;

const history = (row) => [
    `${tr('Pedido', 'Requested')} ${when(row.sentAt)}${row.state === 'sent' ? ` · ${row.mailed ? tr('el correo salió', 'email sent') : tr('el correo no salió', 'the email didn’t go out')} · ${tr('vence', 'expires')} ${when(row.expiresAt)}` : ''}`,
    row.signedAt && `${tr('Firmado', 'Signed')} ${when(row.signedAt)}`,
    row.reviewedAt && `${row.state === 'approved' || row.state === 'revoked' ? tr('Aprobado', 'Approved') : tr('No aprobado', 'Not approved')} ${when(row.reviewedAt)}${row.reviewer ? ` · ${esc(row.reviewer)}` : ''}`,
    row.endedAt && `${row.state === 'declined' ? tr('Dijo que no', 'Declined') : tr('Retirado', 'Withdrawn')} ${when(row.endedAt)}`
].filter(Boolean).join('<br>');

// Lo que se puede hacer: solo con el permiso de quien sigue en el equipo.
function actions(row, newest) {
    if (!row.here || !newest) return '';
    if (row.state === 'signed') return button('approve', tr('Aprobar', 'Approve')) + button('reject', tr('No aprobar', 'Don’t approve'), ' ghost');
    if (row.state === 'approved') return button('reject', tr('Retirar la aprobación', 'Withdraw approval'), ' danger');
    if (['sent', 'expired', 'rejected'].includes(row.state)) return button('send', row.state === 'sent' ? tr('Enviar otra vez', 'Send again') : tr('Enviar otro permiso', 'Send a new permission'), ' ghost');
    return `<span class="adm-muted adm-small">${tr('Solo la persona puede volver a pedirlo desde su campus.', 'Only the person can ask again from their campus.')}</span>`;
}

export function consentsView(organization, consents) {
    const latest = new Set();
    const cards = consents.toSorted((a, b) => (b.state === 'signed') - (a.state === 'signed') || b.sentAt.localeCompare(a.sentAt));
    // El que vale para cada persona es el último que se pidió.
    const newest = new Map();
    for (const row of consents) if (row.state !== 'canceled' && !(newest.get(row.user)?.sentAt > row.sentAt)) newest.set(row.user, row);
    for (const row of newest.values()) latest.add(row.id);
    return `<div class="adm-dialog-body"><h2>${tr('Permisos de 16 y 17 años', 'Permissions for ages 16 and 17')} · ${esc(organization.name)}</h2>
    <p class="adm-muted">${tr('Compara el nombre y el correo de quien firma con los datos de la persona. Un correo no prueba quién firmó: si tienes dudas, confírmalo con el campamento antes de aprobar.', 'Compare the signer’s name and email with the person’s details. An email doesn’t prove who signed: if in doubt, confirm with the camp before approving.')}</p>
    ${cards.length ? cards.map((row) => { const [tone, text] = STATES[row.state]; return `<section class="adm-consent" data-consent="${esc(row.id)}"><div class="adm-consent-head"><h3>${esc(row.name)}</h3>${pill(text(), tone)}</div>
        <dl class="adm-consent-facts">${line(tr('Cuenta', 'Account'), esc(row.email))}${line(tr('Cumple 18', 'Turns 18'), row.adultOn ? dateText(row.adultOn) : '')}${line(tr('Se le pidió a', 'Requested from'), `${esc(row.guardian)}<br>${esc(row.guardianEmail)}`)}
        ${line(tr('Firmó', 'Signed by'), row.signedName ? `${esc(row.signedName)}${row.relation ? ` (${pick(RELATIONS[row.relation]).toLowerCase()})` : ''}` : '')}${line(tr('Historia', 'History'), history(row))}${line(tr('Motivo', 'Reason'), row.reason ? esc(row.reason) : '')}</dl>
        ${row.document ? `<details><summary>${tr('Lo que firmó', 'What they signed')} · ${tr('versión', 'version')} ${esc(row.version)}</summary><p>${esc(row.document).replace(/\n/g, '<br>')}</p></details>` : ''}
        ${row.link && row.here ? `<p class="adm-link-line"><span>${tr('Enlace para firmar: mándalo solo a la familia', 'Link to sign: send it only to the family')}</span><code title="${esc(row.link)}">${esc(row.link)}</code>${copyButton(row.link, tr('el enlace para firmar', 'the link to sign'))}</p>` : ''}
        <div class="adm-actions">${actions(row, latest.has(row.id))}</div></section>`; }).join('')
        : `<p>${organization.minors ? tr('Nadie de 16 o 17 años ha entrado todavía a este equipo.', 'Nobody aged 16 or 17 has joined this team yet.') : tr('Esta organización no recibe a personas de 16 y 17 años. Se activa en «Editar».', 'This organization doesn’t accept people aged 16 and 17. Turn it on in “Edit”.')}</p>`}
    <div class="adm-form-foot"><button class="adm-btn" type="button" data-close>${tr('Listo', 'Done')}</button></div></div>`;
}

export const rejectForm = (row) => `<form novalidate><h2>${row.state === 'approved' ? tr(`Retirar la aprobación de ${esc(row.name)}`, `Withdraw approval for ${esc(row.name)}`) : tr(`No aprobar el permiso de ${esc(row.name)}`, `Don’t approve ${esc(row.name)}’s permission`)}</h2>
    <p class="adm-muted">${row.state === 'approved' ? tr('Su cuenta y sus cursos quedan en pausa. El avance se conserva.', 'Their account and courses are paused. Progress is kept.') : tr('Puede pedir otro permiso desde su campus.', 'They can ask for a new permission from their campus.')}</p>
    <div class="adm-form">${field('reason', tr('Motivo', 'Reason'), '', { type: 'textarea', wide: true, required: true, attrs: 'minlength="5" maxlength="500" rows="4" autofocus', help: tr('Lo lee la persona en su campus. Dile qué debe cambiar.', 'The person reads it in their campus. Say what needs to change.') })}</div>${formFoot(row.state === 'approved' ? tr('Retirar la aprobación', 'Withdraw approval') : tr('No aprobar', 'Don’t approve'))}</form>`;

export const toReview = (total) => plural(total, tr('permiso por revisar', 'permission to review'), tr('permisos por revisar', 'permissions to review'));
