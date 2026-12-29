// Mi perfil, solo con servidor: «Datos de la cuenta» (nombre de los certificados, país, datos opcionales y
// novedades por correo) y «Contraseña». El resto del perfil (campus.js) es cómo se ve la persona en el campus.
// Son formularios aparte porque cada uno se guarda por su lado. Las reglas las revisa el servidor; aquí solo se
// avisa antes de enviar.
import { backend, account, accountFeatures, demoAccount, mailboxes } from './data.js';
import { api } from './backend.js';
import { $, tr, esc } from './ui.js';
import * as fields from './account-fields.js';
import { passwordMeter, matchNote, updateMeter, checkPassword } from './password-meter.js';
import { readProfile, saveProfile } from './profile.js';
import { setFieldError } from './field-error.js';
import { checkOnLeave, shake, working } from './feel.js';

const field = (id, label, input, hint = '') => `<div class="profile-field">
        <label for="${id}">${label}</label>${input}
        ${hint ? `<p class="profile-hint" id="${id}-hint">${hint}</p>` : ''}
        <p class="profile-error" id="${id}-error" hidden></p>
    </div>`;
const options = (list, selected) => list.map(([value, text]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(text)}</option>`).join('');
const optional = () => ` <span class="muted">· ${tr('opcional', 'optional')}</span>`;
const supportLink = () => `<a href="mailto:${mailboxes.support}">${mailboxes.support}</a>`;

function accountForm(user) {
    const phone = fields.splitPhone(user.phone, user.country);
    const phoneCountry = phone.iso ?? (fields.phoneCodes.some(([iso]) => iso === user.country) ? user.country : 'US');
    const text = (id, value, attrs) => `<input id="${id}" type="text" value="${esc(value ?? '')}" ${attrs}>`;
    return `<form class="campus-box profile-card" id="account-form" aria-labelledby="account-form-title" novalidate>
            <div class="profile-card-head"><h2 id="account-form-title">${tr('Datos de la cuenta', 'Account details')}</h2>
                <p class="profile-hint">${tr('Los datos de tu registro. Entras con', 'The details you signed up with. You sign in with')} <strong>${esc(user.email)}</strong>.</p></div>
            <div class="profile-row">
                ${field('account-first', tr('Nombre', 'First name'), text('account-first', user.firstName, 'autocomplete="given-name" autocapitalize="words" enterkeyhint="next" maxlength="60" required aria-describedby="account-name-hint"'))}
                ${field('account-last', tr('Apellidos', 'Last name'), text('account-last', user.lastName, 'autocomplete="family-name" autocapitalize="words" enterkeyhint="next" maxlength="80" required aria-describedby="account-name-hint"'))}
            </div>
            <p class="profile-hint" id="account-name-hint">${tr('Nombre para certificados:', 'Name for certificates:')} <strong id="account-certificate-name">${esc(user.name)}</strong>. ${tr('Sale en los que obtengas desde ahora; los ya emitidos no cambian. Si alguno tiene un error, escribe a', 'It is used on the ones you earn from now on; those already issued do not change. If one has a mistake, email')} ${supportLink()}.</p>
            <div class="profile-row">
                ${field('account-country', tr('País de residencia', 'Country of residence'), `<select id="account-country" autocomplete="country" required><option value="">${tr('Elige tu país', 'Choose your country')}</option>${options(fields.countries.map(([code, es, en]) => [code, tr(es, en)]), user.country)}</select>`)}
                ${field('account-education', `${tr('Último nivel educativo', 'Highest level of education')}${optional()}`, `<select id="account-education"><option value="">${tr('Prefiero no decirlo', 'Prefer not to say')}</option>${options(fields.educationLevels.map(([code, es, en]) => [code, tr(es, en)]), user.education)}</select>`)}
            </div>
            <div class="profile-row">
                ${field('account-phone', `${tr('Teléfono o WhatsApp', 'Phone or WhatsApp')}${optional()}`, `<span class="profile-phone"><select id="account-phone-code" aria-label="${tr('País del teléfono', 'Phone country')}">${options(fields.phoneCodes.map(([iso, dial, es, en]) => [iso, `${fields.flag(iso)} +${dial} · ${tr(es, en)}`]), phoneCountry)}</select>
                    <input id="account-phone" type="tel" value="${esc(phone.number)}" autocomplete="tel-national" inputmode="tel" maxlength="20" placeholder="${tr('Número', 'Number')}"></span>`)}
                ${field('account-profession', `${tr('Profesión u ocupación', 'Profession or occupation')}${optional()}`, text('account-profession', user.profession, 'autocomplete="organization-title" maxlength="80"'))}
            </div>
            <div class="profile-field">
                <label class="profile-check"><input id="account-marketing" type="checkbox" aria-describedby="account-marketing-hint" ${user.marketing ? 'checked' : ''}> <span>${tr('Quiero recibir por correo y en el campus novedades, cursos nuevos y promociones.', 'I want to receive news, new courses and offers by email and in the campus.')}</span></label>
                <p class="profile-hint" id="account-marketing-hint">${tr('Para darte de baja, quita la marca y guarda, o escribe a', 'To unsubscribe, untick the box and save, or email')} ${supportLink()}. ${tr('Los correos sobre tu cuenta y tus pagos te llegan igual.', 'You still get emails about your account and payments.')}</p>
            </div>
            <div class="profile-actions">
                <button class="btn btn-primary" type="submit">${tr('Guardar datos de la cuenta', 'Save account details')}</button>
                <p class="profile-status" id="account-status" role="status"></p>
            </div>
        </form>`;
}

// Quien entra con Google, Microsoft o Apple no tiene contraseña: no se le pide una «actual» que no existe.
function passwordForm(user) {
    const input = (id, attrs) => `<input id="${id}" type="password" maxlength="200" required ${attrs}>`;
    const link = accountFeatures.passwordRecovery
        ? `<button class="link-btn" type="button" id="password-link">${user.hasPassword === false ? tr('Enviarme un enlace para crear una contraseña', 'Email me a link to create a password') : tr('¿Olvidaste tu contraseña? Enviarme un enlace', 'Forgot your password? Email me a link')}</button>`
        : `<span class="profile-hint">${user.hasPassword === false ? tr('Si quieres una contraseña, escribe a', 'If you want a password, email') : tr('¿Olvidaste tu contraseña? Escribe a', 'Forgot your password? Email')} ${supportLink()}.</span>`;
    const title = `<h2 id="password-form-title">${tr('Contraseña', 'Password')}</h2>`;
    if (user.hasPassword === false) {
        return `<section class="campus-box profile-card" id="password-none" aria-labelledby="password-form-title">
            <div class="profile-card-head">${title}<p class="profile-hint">${tr('Entras con Google, Microsoft o Apple, así que tu cuenta no tiene contraseña.', 'You sign in with Google, Microsoft or Apple, so your account has no password.')}</p></div>
            <p>${link}</p><p class="profile-status" id="password-status" role="status"></p>
        </section>`;
    }
    return `<form class="campus-box profile-card" id="password-form" aria-labelledby="password-form-title" novalidate>
            <div class="profile-card-head">${title}<p class="profile-hint">${tr('Al cambiarla se cierran las sesiones abiertas en otros dispositivos. En este sigues dentro.', 'Changing it signs you out on your other devices. You stay signed in on this one.')}</p></div>
            <input type="text" autocomplete="username" value="${esc(user.email)}" hidden>
            ${field('password-current', tr('Contraseña actual', 'Current password'), input('password-current', 'autocomplete="current-password"'))}
            ${field('password-new', tr('Contraseña nueva', 'New password'), input('password-new', 'autocomplete="new-password" aria-describedby="password-hint"'))}
            ${passwordMeter()}
            ${field('password-repeat', tr('Repite la contraseña nueva', 'Repeat the new password'), input('password-repeat', 'autocomplete="new-password"'))}
            ${matchNote()}
            <div class="profile-actions">
                <button class="btn btn-primary" type="submit">${tr('Cambiar contraseña', 'Change password')}</button>
                ${link}
                <p class="profile-status" id="password-status" role="status"></p>
            </div>
        </form>`;
}

export const accountSections = () => (backend && account.user ? `<div class="profile-form">${accountForm(account.user)}${passwordForm(account.user)}</div>` : '');

// Pone o quita el error de un campo.
function showProblem(id, text) {
    const box = $(`${id}-error`);
    box.hidden = !text;
    box.textContent = text || '';
    setFieldError($(id), box.id, Boolean(text));
}
// Marca los campos con problema ({ id: texto }), quita la marca de los demás y lleva al primero.
function showProblems(form, problems) {
    const bad = Object.keys(problems).filter((id) => problems[id]);
    for (const box of form.querySelectorAll('.profile-error')) {
        const id = box.id.replace(/-error$/, '');
        showProblem(id, problems[id]);
    }
    if (bad.length) { $(bad[0]).focus(); shake($(bad[0])); }
    return bad.length > 0;
}

// Lo que se revisa antes de enviar, y también al salir de un campo.
const value = (id) => $(id).value.trim();
const phoneIssue = () => fields.phoneProblem($('account-phone-code').value, value('account-phone'));
const checks = {
    'account-form': {
        'account-first': () => value('account-first').length < 2 && tr('Escribe tu nombre.', 'Enter your first name.'),
        'account-last': () => value('account-last').length < 2 && tr('Escribe tus apellidos.', 'Enter your last name.'),
        'account-country': () => !value('account-country') && tr('Elige tu país de residencia.', 'Choose your country of residence.'),
        'account-phone': () => phoneIssue() && tr(...phoneIssue())
    },
    'password-form': {
        'password-current': () => !$('password-current').value && tr('Escribe tu contraseña actual.', 'Enter your current password.'),
        'password-new': () => !checkPassword($('password-new').value).ok && tr('Al menos 10 caracteres, con letras y números.', 'At least 10 characters, with letters and numbers.'),
        'password-repeat': () => $('password-repeat').value !== $('password-new').value && tr('Las dos contraseñas no coinciden.', 'The two passwords do not match.')
    }
};
const hasProblems = (form) => showProblems(form, Object.fromEntries(Object.entries(checks[form.id]).map(([id, check]) => [id, check()])));

// Envía un formulario: el botón dice que está guardando y, si el servidor lo rechaza, se dice por qué (junto al campo
// cuando el error es de uno). Devuelve la respuesta, o null si falló.
const saving = new Map(); // formulario que se está guardando → cómo soltar su botón
const hold = ({ id }) => saving.set(id, working($(id).querySelector('[type="submit"]'), tr('Guardando…', 'Saving…')));
async function send(form, status, call, fieldOf) {
    if (saving.has(form.id)) return null;
    hold(form);
    $(status).textContent = '';
    try {
        return await call() ?? {};
    } catch (error) {
        const id = fieldOf(error);
        if (!$(form.id)) return null; // ya está en otra parte del campus
        $(status).textContent = id ? tr('No se guardó: revisa el campo marcado.', 'Not saved: check the highlighted field.') : error.message;
        if (id) showProblems($(form.id), { [id]: error.message });
        return null;
    } finally {
        saving.get(form.id)();
        saving.delete(form.id);
    }
}

// Si algún campo quedó distinto de como se dibujó. Escribir y volver a dejarlo igual, o que el navegador lo rellene con lo mismo, no
// es un cambio.
const plainText = (text) => text.replace(/\r\n?/g, '\n');
export const formChanged = (form) => [...form.elements].some((input) => {
    if (input.matches('[type="file"], button, fieldset')) return false;
    if (input.matches('[type="radio"], [type="checkbox"]')) return input.checked !== input.defaultChecked;
    if (input.matches('select')) return input.selectedIndex !== Math.max(0, [...input.options].findIndex((option) => option.defaultSelected));
    return plainText(input.value) !== plainText(input.defaultValue);
});
// Una contraseña a medias es la nueva. La actual sola no cuenta: muchos navegadores la rellenan al abrir el perfil.
const passwordStarted = () => ['password-new', 'password-repeat'].some((id) => $(id)?.value);
/** Los formularios que de verdad tienen algo que se perdería al salir. */
export const unsavedForms = (drafts) => [...drafts].filter((id) => id !== 'password-form' || passwordStarted());

// `drafts`: formularios con cambios sin guardar (los comparte campus.js para avisar antes de salir).
// `redraw`: vuelve a dibujar el perfil. `toast`: aviso breve.
export function setupAccountUI({ drafts, redraw, toast }) {
    if (!backend) return;

    async function saveAccount(form) {
        if (hasProblems(form)) return;
        const before = { ...account.user };
        const ids = { firstName: 'account-first', lastName: 'account-last', country: 'account-country', phone: 'account-phone', profession: 'account-profession', education: 'account-education' };
        const result = await send(form, 'account-status', () => api('PUT', '/api/me/details', {
            firstName: value('account-first'), lastName: value('account-last'), country: value('account-country'),
            phone: fields.joinPhone($('account-phone-code').value, value('account-phone')),
            profession: value('account-profession'), education: value('account-education'), marketing: $('account-marketing').checked
        }), (error) => ids[error.details?.field]);
        if (!result) return;
        Object.assign(account.user, result.user);
        demoAccount.name = [account.user.name, account.user.name];
        demoAccount.country = account.user.country ?? '';
        // El saludo y el país del campus siguen a la cuenta, salvo que la persona ya hubiera elegido otros.
        const profile = readProfile();
        if (profile.updated && (profile.name === before.name || profile.country === before.country)) {
            saveProfile({ ...profile, name: profile.name === before.name ? account.user.name : profile.name, country: profile.country === before.country ? demoAccount.country : profile.country });
        }
        drafts.delete('account-form');
        redraw();
        $('account-form').querySelector('[type="submit"]').focus();
        toast(tr('Datos de la cuenta guardados.', 'Account details saved.'), { tone: 'done' });
    }

    async function changePassword(form) {
        if (hasProblems(form)) return;
        const [current, password] = ['password-current', 'password-new'].map((id) => $(id).value);
        const result = await send(form, 'password-status', () => api('POST', '/api/me/password', { current, password }),
            (error) => (error.details?.field === 'password' ? 'password-new' : error.status === 401 ? 'password-current' : null));
        if (!result) return;
        drafts.delete('password-form');
        redraw();
        $('password-form').querySelector('[type="submit"]').focus();
        toast(tr('Contraseña cambiada. Se cerraron las sesiones de tus otros dispositivos.', 'Password changed. You were signed out on your other devices.'), { tone: 'done' });
    }

    document.addEventListener('submit', (event) => {
        const save = { 'account-form': saveAccount, 'password-form': changePassword }[event.target.id];
        if (!save) return;
        event.preventDefault();
        save(event.target);
    });

    // Al cambiar de idioma el perfil se dibuja otra vez: lo que se está guardando sigue ocupado y los errores vuelven, en el idioma nuevo.
    document.addEventListener('solara:language', () => {
        const wrong = [...document.querySelectorAll('#account-form [aria-invalid="true"], #password-form [aria-invalid="true"]')].map(({ id, form }) => [id, form.id, $(`${id}-error`).textContent]);
        setTimeout(() => {
            for (const id of saving.keys()) if ($(id)) hold({ id });
            for (const [id, form, text] of wrong) if ($(id)) showProblem(id, checks[form][id]?.() || text);
        });
    });

    checkOnLeave(document, ({ id, form }) => checks[form?.id]?.[id]?.() || '', ({ id }, text) => showProblem(id, text));

    document.addEventListener('input', (event) => {
        const form = event.target.closest('#account-form, #password-form');
        if (!form) return;
        // Al corregir un campo se quita su error; en el teléfono vale también cambiar el país.
        for (const wrong of event.target.closest('.profile-field')?.querySelectorAll('[aria-invalid]') ?? []) showProblem(wrong.id, '');
        const own = form.id === 'account-form';
        const dirty = own ? formChanged(form) : passwordStarted();
        // La contraseña actual también se conserva si el perfil se vuelve a dibujar, aunque sola no sea un cambio.
        if (dirty || (!own && $('password-current').value)) drafts.add(form.id); else drafts.delete(form.id);
        form.querySelector('.profile-status').textContent = dirty ? tr('Tienes cambios sin guardar.', 'You have unsaved changes.') : '';
        if (form.id === 'password-form') updateMeter($('password-new'), $('password-repeat'));
        else $('account-certificate-name').textContent = `${$('account-first').value.trim()} ${$('account-last').value.trim()}`.trim() || account.user.name;
    });

    // Enlace para elegir otra contraseña. En login.html no sirve: con sesión, esa página devuelve al campus.
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('#password-link');
        if (!button || button.disabled) return;
        const ready = working(button, tr('Enviando el enlace…', 'Sending the link…'));
        const status = $('password-status');
        status.textContent = '';
        try {
            await api('POST', '/api/auth/forgot', { email: account.user.email });
            status.textContent = tr(`Te enviamos un enlace a ${account.user.email} para elegir una contraseña nueva. Vence en 1 hora.`, `We sent a link to ${account.user.email} so you can choose a new password. It expires in 1 hour.`);
        } catch (error) {
            status.textContent = error.message;
        } finally {
            ready();
        }
    });
}
