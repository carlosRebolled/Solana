// Vistas de contraseñas: la de una cuenta nueva, la de otra persona, la que va con un rol del equipo y «Mi cuenta».
import { esc, badge, day, emailText } from '../core/format.js';
import { avatar } from '../core/html.js';
import { tr } from '../core/language.js';
import { passwordField } from '../core/password-field.js';

const TRUST = tr('Pásasela por un canal de confianza.', 'Give it to them through a channel you trust.');
// Dónde la cambia después la persona por una suya.
const CHANGE = { team: tr('Después puede cambiarla en «Mi cuenta», en el menú del panel.', 'They can change it later in “My account”, in the panel menu.'), student: tr('Después puede cambiarla en su perfil del campus.', 'They can change it later in their campus profile.') };
const changeNote = (role) => (role === 'student' ? CHANGE.student : CHANGE.team);
export const DEMO_NOTE = tr('Esto es una demostración: aquí no hay contraseñas reales y la que escribas no se guarda.', 'This is a demo: there are no real passwords here, and what you type is not saved.');
const demoNote = (demo) => (demo ? `<p class="adm-note adm-small wide">${DEMO_NOTE}</p>` : '');

// Cuenta nueva: poner la contraseña ahí mismo (lo normal) o dejar que la persona la elija con un enlace.
export const accessChoice = (demo = false) => `<fieldset class="adm-group adm-access wide"><legend>${tr('Contraseña', 'Password')}</legend>
    <label class="adm-check"><input type="radio" name="access" value="password" checked><span>${tr('Ponerla ahora', 'Set it now')}</span></label>
    <label class="adm-check"><input type="radio" name="access" value="link"><span>${tr('Que la persona la elija con un enlace', 'Let them choose it with a link')}</span></label>
    <div data-access="password">${passwordField({ id: 'new-user-password', label: tr('Contraseña', 'Password'), help: `${TRUST} ${tr('Después puede cambiarla por una suya: el equipo, en «Mi cuenta»; un estudiante, en su perfil.', 'They can change it later to one of their own: the team in “My account”, students in their profile.')}` })}</div>
    <p class="adm-muted adm-small" data-access="link" hidden>${tr('Al crear la cuenta sale un enlace para enviárselo. Vence en 72 horas y sirve una sola vez.', 'When you create the account you get a link to send them. It expires in 72 hours and works only once.')}</p>
    ${demoNote(demo)}</fieldset>`;

// Con el correo sin confirmar, otra contraseña también quita esa entrada (givenPasswordStatements en el servidor).
const losesProvider = (user, identities = []) => (user.emailVerified === false && identities.length ? tr(' Su correo no está confirmado: tampoco podrá entrar ya con Google, Microsoft o Apple.', ' Their email address isn’t confirmed, so they will no longer be able to sign in with Google, Microsoft or Apple either.') : '');

// Ficha de otra persona. La propia no se cambia aquí: pide la contraseña actual, en «Mi cuenta».
export function passwordSection(user, { self = false, demo = false, identities = [] } = {}) {
    const title = `<h2>${tr('Contraseña', 'Password')}</h2>`;
    if (self) return `<section class="adm-card" id="user-password">${title}<p>${tr('Esta es tu cuenta. Tu contraseña se cambia en «Mi cuenta», con la actual.', 'This is your account. You change your password in “My account”, with your current one.')}</p><button class="adm-btn" type="button" data-account>${tr('Abrir «Mi cuenta»', 'Open “My account”')}</button></section>`;
    const state = user.hasPassword === false ? tr('Todavía no tiene contraseña. ', 'They don’t have a password yet. ') : '';
    // Con el rol del equipo elegido, la contraseña se pone junto al rol: aquí queda solo dónde (ver admin-cuenta.css).
    return `<section class="adm-card" id="user-password">${title}<p class="adm-pw-moved">${tr('Ponla junto al rol, en «Cuenta»: se guarda todo junto.', 'Set it next to the role, under “Account”: everything is saved together.')}</p><form id="user-password-form" novalidate>
            <p class="adm-muted adm-small">${state}${tr('Al guardarla, la anterior deja de servir y se cierran sus sesiones.', 'Once you save it, the old one stops working and they are signed out everywhere.')}${losesProvider(user, identities)}</p>
            ${passwordField({ id: 'user-password-new', help: `${TRUST} ${changeNote(user.role)}` })}${demoNote(demo)}
            <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">${tr('Guardar contraseña', 'Save password')}</button></div></form>
        <p class="adm-pw-other adm-small"><span>${tr('¿Prefieres que la elija la persona?', 'Would you rather let them choose it?')}</span> <button class="adm-link" type="button" data-reset-link>${tr('Crear un enlace', 'Create a link')}</button></p></section>`;
}

// Dentro del formulario de la cuenta: aparece al darle un rol del equipo o si el cambio la dejaría sin entrada (ver passwordNeeded).
export const rolePassword = (self = false) => (self ? '' : `<div class="adm-note wide" id="role-password" hidden><p data-why></p>${passwordField({ id: 'user-role-password', off: true, help: GIVES_LINK })}</div>`);
const NO_PASSWORD = tr('Esta persona no tiene contraseña. Puedes ponérsela aquí mismo.', 'This person has no password. You can set one right here.');
const GIVES_LINK = tr('Si la dejas vacía, al guardar sale un enlace para que la persona elija la suya.', 'If you leave it empty, saving gives you a link so they can choose their own.');
// De cada caso: qué pasa y qué pasa si se deja vacía.
const ROLE_WHY = {
    team: [tr('Su correo no está confirmado, así que su contraseña de ahora dejará de servir al darle un rol del equipo. Ponle una nueva aquí mismo.', 'Their email address isn’t confirmed, so their current password will stop working once they get a team role. Set a new one right here.'), GIVES_LINK],
    email: [NO_PASSWORD, GIVES_LINK],
    none: [NO_PASSWORD, tr('Si la dejas vacía, seguirá sin contraseña: solo podrá entrar con Google, Microsoft o Apple, o con el enlace que ya le hayas enviado.', 'If you leave it empty, they will still have no password: they can only sign in with Google, Microsoft or Apple, or with the link you already sent them.')],
    joins: [tr('Entrará al panel con esta misma cuenta. Si quieres, ponle una contraseña nueva aquí mismo.', 'They will sign in to the panel with this same account. If you want, set a new password right here.'), tr('Es opcional: si la dejas vacía, sigue entrando como hasta ahora.', 'This is optional: if you leave it empty, they keep signing in as they do now.')]
};
export const roleWhy = (key, user) => [ROLE_WHY[key][0] + (key === 'team' ? losesProvider(user, user.identities) : ''), ROLE_WHY[key][1]];
// Por qué se ofrece poner la contraseña al guardar: 'team' y 'email' (sin ella, el servidor entrega un enlace: needsResetLink),
// 'none' (pasa al equipo sin tener una), 'joins' (pasa al equipo y conserva la suya) o null.
export function passwordNeeded(user, { role, email }) {
    const joins = user.role === 'student' && role !== 'student';
    if (joins && user.emailVerified === false) return 'team';
    if (user.hasPassword === false) return email !== user.email ? 'email' : joins ? 'none' : null;
    return joins ? 'joins' : null;
}

// Mensaje listo para pasarle sus datos a la persona, en el idioma del panel.
export function accessMessage({ firstName, role, email, password, address, created = true }) {
    const place = role === 'student' ? tr('al campus de Solara', 'the Solara campus') : tr('al panel de Solara', 'the Solara panel');
    const opening = created ? tr(`Ya tienes acceso ${place}.`, `You now have access to ${place}.`) : tr('El equipo de Solara te puso una contraseña nueva.', 'The Solara team set a new password for you.');
    return `${tr(`Hola, ${firstName}:`, `Hi ${firstName},`)}\n\n${opening}\n\n${tr('Entra en', 'Sign in at')}: ${address}\n${tr('Correo', 'Email')}: ${email}\n${tr('Contraseña', 'Password')}: ${password}\n\n${role === 'student' ? tr('Cámbiala por una tuya en tu perfil.', 'Change it to one of your own in your profile.') : tr('Cámbiala por una tuya en «Mi cuenta», en el menú del panel.', 'Change it to one of your own in “My account”, in the panel menu.')}`;
}

// Última vez que se ve la contraseña: al cerrar no se puede recuperar.
export const passwordReady = ({ name, password, message, role, created = false, disabled = false, demo = false }) => `<div class="adm-dialog-body adm-pw-ready"><h2>${created ? tr('Cuenta creada', 'Account created') : tr('Contraseña guardada', 'Password saved')}</h2>
    <p>${tr(`${esc(name)} ya puede entrar con esta contraseña. Cópiala ahora: al cerrar esta ventana no se vuelve a ver.`, `${esc(name)} can now sign in with this password. Copy it now: once you close this window, it can’t be shown again.`)}</p>
    ${disabled ? `<p class="adm-note">${tr('La cuenta está desactivada: no podrá entrar hasta que le devuelvas el acceso.', 'The account is deactivated: they can’t sign in until you restore their access.')}</p>` : ''}
    <div class="adm-pw-shown"><code id="password-shown">${esc(password)}</code><button class="adm-btn" type="button" data-copy-password>${tr('Copiar contraseña', 'Copy password')}</button></div>
    <p class="adm-muted adm-small">${TRUST} ${changeNote(role)}</p>
    <details class="adm-more"><summary>${tr('Mensaje listo para enviárselo', 'Message ready to send them')}</summary><p class="adm-pre" id="invite-text">${esc(message)}</p><button class="adm-btn ghost sm" type="button" data-copy-invite>${tr('Copiar mensaje', 'Copy message')}</button></details>
    ${demo ? `<p class="adm-note adm-small">${DEMO_NOTE}</p>` : ''}
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></div>`;

// ---------- Mi cuenta ----------

const ownPassword = (user, demo) => `<form class="adm-account-form" novalidate><h3>${tr('Cambiar mi contraseña', 'Change my password')}</h3><input type="text" autocomplete="username" value="${esc(user.email)}" hidden>
    <div class="adm-form">${passwordField({ id: 'own-current', name: 'current', label: tr('Contraseña actual', 'Current password'), generate: false, meter: false, autocomplete: 'current-password' })}
        ${passwordField({ id: 'own-new', generate: false })}${passwordField({ id: 'own-repeat', name: 'repeat', label: tr('Repite la contraseña nueva', 'Repeat the new password'), generate: false, meter: false })}${demoNote(demo)}</div>
    <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">${tr('Cambiar contraseña', 'Change password')}</button></div></form>`;

// Entra con Google, Microsoft o Apple. `way`: cómo puede crear una ('mail' por correo, 'link' administración o 'ask').
const WAYS = {
    mail: `<button class="adm-btn" type="button" data-own-mail>${tr('Enviarme un enlace para crear una', 'Email me a link to create one')}</button>`,
    link: `<button class="adm-btn" type="button" data-own-link>${tr('Crear un enlace para elegirla', 'Create a link to choose one')}</button>`,
    ask: `<p>${tr('Si quieres una, pídesela a una persona administradora: la pone en «Personas», en la ficha de tu cuenta.', 'If you want one, ask an administrator: they can set it in “People”, on your account page.')}</p>`
};
const withoutPassword = (way) => `<section id="own-none"><h3>${tr('Contraseña', 'Password')}</h3><p>${tr('Entras con Google, Microsoft o Apple, así que tu cuenta no tiene contraseña.', 'You sign in with Google, Microsoft or Apple, so your account has no password.')}</p>${WAYS[way]}</section>`;

export const accountPage = ({ user, way = 'ask', demo = false }) => `<div class="adm-dialog-body adm-account-box"><h2 tabindex="-1" autofocus>${tr('Mi cuenta', 'My account')}</h2>
    <div class="adm-person">${avatar(user.name)}<span><strong>${esc(user.name)}</strong> ${badge(user.role)}<br><span class="adm-muted adm-small">${emailText(user.email)}</span></span></div>
    ${user.hasPassword === false ? withoutPassword(way) : ownPassword(user, demo)}
    <section><h3 id="own-sessions-title" tabindex="-1">${tr('Dónde tienes tu cuenta abierta', 'Where your account is open')}</h3><div id="own-sessions"><p class="adm-muted" role="status">${tr('Consultando…', 'Checking…')}</p></div></section>
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></div>`;

const deviceOf = (row) => [row.browser ?? tr('Navegador sin identificar', 'Unidentified browser'), row.system && tr(`en ${row.system}`, `on ${row.system}`)].filter(Boolean).join(' ');
// El servidor anota la última actividad como mucho una vez por hora: se dice el día.
export function ownSessions(rows) {
    const others = rows.filter((row) => !row.current);
    return `<ul class="adm-list">${rows.map((row) => `<li data-id="${esc(row.id)}"><span><strong>${esc(deviceOf(row))}</strong><br><span class="adm-muted adm-small">${row.current ? tr('Este navegador, abierto ahora', 'This browser, open now') : `${tr('Última actividad', 'Last activity')}: ${day(row.lastSeenAt)}`} · ${tr('entraste el', 'signed in on')} ${day(row.createdAt)}</span></span>${row.current ? '' : `<button class="adm-btn ghost sm" type="button" data-close-session aria-label="${tr('Cerrar la sesión de', 'Sign out')} ${esc(deviceOf(row))}">${tr('Cerrar sesión', 'Sign out')}</button>`}</li>`).join('')}</ul>
        ${others.length ? `<p class="adm-muted adm-small">${tr('Si no reconoces alguna, ciérrala y cambia tu contraseña.', 'If you don’t recognize one, sign it out and change your password.')}</p><button class="adm-btn ghost" type="button" data-close-others>${tr('Cerrar las demás', 'Sign out the others')}</button>` : `<p class="adm-muted adm-small">${tr('Tu cuenta solo está abierta en este navegador.', 'Your account is only open in this browser.')}</p>`}`;
}
