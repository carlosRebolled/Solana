// Controlador de contraseñas: la de una cuenta nueva, la de otra persona, la que va con un rol del equipo y «Mi cuenta».
import { sessionEnded } from '../core/events.js';
import { session, can } from '../core/state.js';
import { tr } from '../core/language.js';
import { esc } from '../core/format.js';
import { environment } from '../../js/environment.js';
import { toast, busy, dialog, confirmAction, showLink, submitForm } from '../core/ui.js';
import { bindPasswordFields, copyText, forgetPasswords, movePassword } from '../core/password-field.js';
import { Account } from '../models/account.js';
import { Users } from '../models/people.js';
import { accessMessage, accountPage, ownSessions, passwordNeeded, passwordReady, roleWhy } from '../views/passwords.js';

const demo = !environment.backend;
const page = (path, file) => new URL(environment.backend ? path : file, location.href).href;
// Error de un campo antes de enviar, con la misma forma que los del servidor.
const problem = (field, message) => Object.assign(new Error(message), { details: { field } });
const missing = () => problem('password', tr('Escribe una contraseña o usa «Generar».', 'Type a password or use “Generate”.'));

// ---------- Cuenta nueva ----------

// Une la elección «Ponerla ahora» o «con un enlace»: solo se envía lo que está a la vista.
export function bindAccessChoice(form) {
    bindPasswordFields(form);
    form.addEventListener('change', (event) => {
        if (event.target.name !== 'access') return;
        form.querySelectorAll('[data-access]').forEach((part) => { part.hidden = part.dataset.access !== event.target.value; });
        form.elements.password.disabled = event.target.value !== 'password';
    });
}
// Lo que se manda al servidor. Sin contraseña crearía un enlace: si se eligió ponerla, tiene que estar escrita.
export function accountData({ access, ...values }) {
    if (access === 'password' && !values.password) throw missing();
    return values;
}

// ---------- Contraseña de otra persona ----------

// Muestra la contraseña por última vez, para copiarla o pasar el mensaje.
export function showPassword({ firstName, name, role, email, password, created = false, disabled = false }) {
    const address = role === 'student' ? page('/login.html', './login.html') : page('/admin', './admin.html');
    const message = accessMessage({ firstName, role, email, password, address, created });
    const box = dialog(passwordReady({ name, password, message, role, created, disabled, demo }), { onClose: () => box.querySelector('.adm-pw-ready')?.remove() });
    box.querySelector('[data-copy-password]').addEventListener('click', () => copyText(password, tr('Contraseña copiada.', 'Password copied.')));
    box.querySelector('[data-copy-invite]').addEventListener('click', () => copyText(message, tr('Mensaje copiado.', 'Message copied.')));
}

const shown = (user, password) => showPassword({ firstName: user.firstName, name: user.name, role: user.role, email: user.email, disabled: user.status !== 'active', password });

// Ficha de una persona. `current`: sus datos de ahora; `reload`: vuelve a dibujar la ficha.
export function bindPersonPasswords(el, current, reload) {
    bindPasswordFields(el);
    // Al darle un rol del equipo (o si el cambio la dejaría sin entrada) la contraseña va junto al rol y se guarda todo en un solo
    // paso. Lo que ya se había escrito en la tarjeta pasa ahí, y vuelve si se deshace el cambio.
    const check = (event) => {
        const form = event.target.closest('#user-form');
        const box = form?.querySelector('#role-password');
        if (!box || !['role', 'email'].includes(event.target.name)) return;
        const why = passwordNeeded(current(), { role: form.elements.role.value, email: form.elements.email.value.trim().toLowerCase() });
        const [own, card] = [form.elements.password, el.querySelector('#user-password-form [name="password"]')];
        if (why) [box.querySelector('[data-why]').textContent, box.querySelector('small').textContent] = roleWhy(why, current());
        if (box.hidden === !why) return;
        if (!why) movePassword(own, card);
        box.hidden = !why;
        own.disabled = !why;
        if (why) movePassword(card, own);
    };
    el.addEventListener('input', check);
    el.addEventListener('change', check);
    el.addEventListener('submit', async (event) => {
        if (event.target.id !== 'user-password-form') return;
        event.preventDefault();
        const form = event.target;
        let password;
        const saved = await submitForm(form, async (values) => {
            if (!values.password) throw missing();
            await Users.setPassword(current().id, values.password);
            password = values.password;
        });
        if (!saved) return;
        shown(current(), password);
        reload();
    });
}
// Después de guardar la cuenta con una contraseña en el mismo paso. `values`: lo que se envió.
export const showSavedPassword = (user, values) => shown({ ...user, name: `${values.firstName} ${values.lastName}`.trim(), firstName: values.firstName, role: values.role ?? user.role, email: values.email, status: values.status ?? user.status }, values.password);

// ---------- Mi cuenta ----------

async function savePassword({ current, password, repeat }) {
    if (!current) throw problem('current', tr('Escribe tu contraseña actual.', 'Enter your current password.'));
    if (!password) throw problem('password', tr('Escribe la contraseña nueva.', 'Enter the new password.'));
    if (password !== repeat) throw problem('repeat', tr('Las dos contraseñas no coinciden.', 'The two passwords do not match.'));
    await Account.changePassword({ current, password });
    toast(demo ? tr('Listo. En la demostración no se guarda ninguna contraseña.', 'Done. The demo doesn’t save any password.') : tr('Contraseña cambiada. Se cerraron tus sesiones en otros dispositivos.', 'Password changed. You were signed out on your other devices.'));
}

// Cómo puede crear una contraseña quien no tiene: por correo si el sitio puede enviarlo, como en el campus. Si no,
// administración se crea un enlace y colaboración se la pide.
async function wayToCreate() {
    if (session.me.hasPassword !== false) return 'ask';
    if (await Account.canRecover().catch(() => false)) return 'mail';
    return can('users') ? 'link' : 'ask';
}

export async function openAccount(button) {
    const { me } = session;
    const way = await busy(button, wayToCreate);
    if (!way || session.me !== me) return;
    const box = dialog(accountPage({ user: me, way, demo }), { onSubmit: savePassword, onClose: () => forgetPasswords(own) });
    const own = box.querySelector('.adm-account-box');
    bindPasswordFields(own);
    const list = own.querySelector('#own-sessions');
    const load = async () => {
        try {
            list.innerHTML = ownSessions((await Account.sessions()).sessions);
        } catch (error) {
            if (error.status === 401) return sessionEnded();
            list.innerHTML = `<p class="adm-muted" role="status">${esc(error.message)}</p><button class="adm-btn ghost sm" type="button" data-sessions-again>${tr('Volver a intentarlo', 'Try again')}</button>`;
        }
    };
    const close = (pressed, action, done) => busy(pressed, async () => {
        await action();
        toast(done);
        await load();
        own.querySelector('#own-sessions-title').focus();
    });
    own.addEventListener('click', async (event) => {
        const pressed = event.target.closest('button');
        if (!pressed) return;
        if (pressed.matches('[data-sessions-again]')) return load();
        if (pressed.matches('[data-close-session]')) return close(pressed, () => Account.closeSession(pressed.closest('[data-id]').dataset.id), tr('Sesión cerrada.', 'Signed out there.'));
        if (pressed.matches('[data-close-others]')) {
            if (!(await confirmAction(tr('En esos dispositivos habrá que entrar de nuevo. Aquí sigues dentro.', 'You will have to sign in again on those devices. You stay signed in here.'), { label: tr('Cerrar las demás', 'Sign out the others'), danger: false, title: tr('¿Cerrar las demás sesiones?', 'Sign out the other sessions?') }))) return;
            return close(pressed, Account.closeOthers, tr('Se cerraron las demás sesiones.', 'The other sessions were signed out.'));
        }
        if (pressed.matches('[data-own-mail]')) return busy(pressed, async () => { toast((await Account.mailLink(me.email)).message, false, 'info'); });
        if (pressed.matches('[data-own-link]')) {
            return busy(pressed, async () => {
                const { resetLink, expiresInHours } = await Users.resetLink(me.id);
                showLink(tr('Elige tu contraseña', 'Choose your password'), tr(`Abre este enlace para elegirla. Vence en ${expiresInHours} horas y sirve una sola vez.`, `Open this link to choose it. It expires in ${expiresInHours} hours and works only once.`), resetLink);
            });
        }
    });
    load();
}
