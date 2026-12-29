// El permiso de la madre, el padre o el tutor de quien tiene 16 o 17 años, en el campus: a quién pedírselo al entrar al equipo, en qué va
// mientras se espera y lo que ve quien dirige. Funciones que devuelven HTML escapado; los clics los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { day } from './campus-kit.js';

const field = (name, label, attrs, value = '') => `<div class="profile-field"><label for="org-${name}">${label}</label><input id="org-${name}" name="${name}" maxlength="140" value="${esc(value)}" ${attrs}></div>`;
export const guardianFields = ({ guardian = '', guardianEmail = '' } = {}) => `<div class="permission-fields">
    ${field('guardian_name', tr('Nombre completo de tu madre, padre o tutor', 'Your parent or guardian’s full name'), 'type="text" autocomplete="off"', guardian)}
    ${field('guardian_email', tr('Su correo', 'Their email address'), 'type="email" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false"', guardianEmail)}</div>`;
export const readGuardian = (form) => ({ guardian_name: form.elements.guardian_name.value.trim(), guardian_email: form.elements.guardian_email.value.trim() });
/** Qué le falta: [campo, texto]; null si está bien. */
export function guardianProblem(form) {
    const { guardian_name: name, guardian_email: email } = form.elements;
    if (name.value.trim().length < 5) return [name, tr('Escribe su nombre completo.', 'Enter their full name.')];
    return email.value.trim() && email.checkValidity() ? null : [email, tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.')];
}

/** Al entrar al equipo, para quien es menor de 18. */
export const joinGuardian = () => `<div class="permission-ask"><h3>${tr('Permiso de tu familia', 'Your family’s permission')}</h3>
    <p>${tr('Como todavía no tienes 18 años, tu madre, padre o tutor debe firmar un permiso. Le mandamos un correo con el enlace, Solara lo revisa y entonces se abren tus cursos.', 'Because you’re not 18 yet, your parent or guardian needs to sign a permission. We’ll email them the link, Solara reviews it, and then your courses open.')}</p>${guardianFields()}</div>`;

const steps = (now) => `<ol class="permission-steps">${[tr('Lo pedimos por correo', 'We ask by email'), tr('Tu madre, padre o tutor lo firma', 'Your parent or guardian signs it'), tr('Solara lo revisa', 'Solara reviews it'), tr('Se abren tus cursos', 'Your courses open')]
    .map((text, index) => `<li data-state="${index < now ? 'done' : index === now ? 'now' : 'next'}"${index === now ? ' aria-current="step"' : ''}><span aria-hidden="true">${index < now ? '✓' : index + 1}</span>${text}</li>`).join('')}</ol>`;

/** Lo único que ve de su organización quien espera el permiso. `asking`: el formulario para pedirlo otra vez está abierto. */
export function waitingView({ name, waiting: now }, asking) {
    const to = esc(now?.guardian ?? '');
    const [title, text, step] = {
        sent: [tr('Falta el permiso de tu familia', 'We need your family’s permission'), now?.mailed ? tr(`Le escribimos a ${to} (${esc(now.guardianEmail)}) el ${day(now.sentAt)}. Pídele que abra el correo y lo firme.`, `We wrote to ${to} (${esc(now.guardianEmail)}) on ${day(now.sentAt)}. Ask them to open the email and sign it.`)
            : tr(`El correo para ${to} (${esc(now?.guardianEmail)}) todavía no ha salido. Solara se lo hará llegar.`, `The email to ${to} (${esc(now?.guardianEmail)}) hasn’t gone out yet. Solara will get it to them.`), 1],
        expired: [tr('El enlace para firmar venció', 'The link to sign has expired'), tr('Pídelo otra vez: le mandamos uno nuevo.', 'Ask again and we’ll send them a new one.'), 0],
        signed: [tr('Tu permiso ya está firmado', 'Your permission has been signed'), tr('Solara lo está revisando. No tienes que hacer nada más.', 'Solara is reviewing it. There’s nothing else you need to do.'), 2],
        rejected: [tr('Tu permiso necesita un cambio', 'Your permission needs a change'), `${tr('Lo que nos dijo Solara:', 'What Solara said:')} «${esc(now?.reason ?? '')}»`, 0],
        declined: [tr('No dieron el permiso', 'The permission was not given'), tr(`${to} eligió no firmarlo. Si fue un error o cambió de opinión, pídelo otra vez.`, `${to} chose not to sign it. If that was a mistake or they changed their mind, ask again.`), 0],
        revoked: [tr('Retiraron tu permiso', 'Your permission was withdrawn'), tr('Tus cursos están en pausa y tu avance se conserva. Para seguir hace falta otro permiso.', 'Your courses are paused and your progress is kept. You need a new permission to continue.'), 0]
    }[now?.state ?? 'sent'];
    const form = asking ? `<form id="org-guardian" class="permission-again" novalidate><h2>${tr('¿A quién se lo pedimos?', 'Who should we ask?')}</h2>${guardianFields(now ?? {})}
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Enviar', 'Send')}</button><button class="btn btn-outline" type="button" data-ask-again="close">${tr('Volver', 'Go back')}</button><p class="profile-status" id="org-status" role="status"></p></div></form>`
        : now?.state === 'signed' ? '' : `<button class="btn btn-primary" type="button" data-ask-again="open">${now?.state === 'sent' ? tr('Reenviar o corregir el correo', 'Resend or correct the email') : tr('Pedirlo otra vez', 'Ask again')}</button>`;
    return `<div class="campus-page-head"><h1 id="view-title">${title}</h1><p class="campus-sub">${esc(name)}</p></div>
        <section class="campus-box profile-card permission-wait"><p role="status">${text}</p>${steps(step)}${form}</section>
        <p class="permission-foot"><button class="campus-link-btn" type="button" data-org-leave>${tr('Salir del equipo', 'Leave the team')}</button><button class="campus-link-btn" type="button" data-org-signout>${tr('Cerrar sesión', 'Sign out')}</button></p>`;
}
/** Una cuenta que espera y no está en ningún equipo: salió, o todavía no abre su invitación. */
export const noTeamView = () => `<div class="campus-page-head"><h1 id="view-title">${tr('Tu cuenta espera una organización', 'Your account is waiting for an organization')}</h1></div>
    <section class="campus-box profile-card permission-wait"><p>${tr('Hasta los 18 años puedes usar Solara con el equipo de una organización y el permiso de tu madre, padre o tutor. Abre el enlace de invitación que te mandaron.', 'Until you turn 18 you can use Solara with an organization’s team and your parent or guardian’s permission. Open the invitation link you were sent.')}</p>
    <p class="permission-foot"><button class="campus-link-btn" type="button" data-org-signout>${tr('Cerrar sesión', 'Sign out')}</button></p></section>`;

// ---------- Quien dirige ----------

const STATES = { sent: ['going', () => tr('Permiso pendiente', 'Permission pending')], expired: ['late', () => tr('El enlace del permiso venció', 'Permission link expired')], signed: ['going', () => tr('Permiso firmado, Solara lo revisa', 'Permission signed, under review')], rejected: ['late', () => tr('El permiso necesita un cambio', 'Permission needs a change')], declined: ['late', () => tr('No dieron el permiso', 'Permission not given')], revoked: ['late', () => tr('Permiso retirado', 'Permission withdrawn')] };
export const permissionPill = (state) => (state ? ` <span class="org-pill" data-tone="${STATES[state][0]}">${STATES[state][1]()}</span>` : '');
export const canResend = (state) => ['sent', 'expired', 'rejected'].includes(state);
/** En el inicio de quien dirige; sin nadie esperando no ocupa lugar. */
export function permissionNote(members) {
    const total = members.filter((row) => row.permission).length;
    if (!total) return '';
    return `<p class="campus-box org-closed" id="org-permissions" role="status">${total === 1 ? tr('1 persona de 16 o 17 años espera el permiso de su familia.', '1 person aged 16 or 17 is waiting for their family’s permission.') : tr(`${total} personas de 16 o 17 años esperan el permiso de su familia.`, `${total} people aged 16 or 17 are waiting for their family’s permission.`)}
        ${tr('Sus cursos se abren cuando esté aprobado.', 'Their courses open once it’s approved.')} <a href="#organization">${tr('Ver en el equipo', 'See on the team')}</a></p>`;
}
