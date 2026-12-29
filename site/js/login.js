// Página de acceso: iniciar sesión, recuperar la contraseña y elegir una nueva.
// Con servidor (desarrollo local y producción): cuentas reales. Iniciar sesión, crear cuenta, pedir un
// enlace con «¿Olvidaste tu contraseña?» (si el entorno puede entregarlo) y elegir la contraseña nueva. La contraseña viaja solo al servidor, que guarda su hash.
// Sin servidor (GitHub Pages): DEMOSTRACIÓN. La página se ve igual que con servidor; con cualquier correo
// y contraseña se entra a la cuenta de demostración (admin@demo.solara y colaborador@demo.solara abren el
// panel de demostración). La contraseña no se guarda ni se envía.
// Inicio rápido con Google, Microsoft o Apple: solo los que el servidor tiene activos (sus claves puestas);
// de los demás, y de todos en la demostración, una frase dice que vienen pronto. Si a la cuenta le faltan datos
// obligatorios (políticas 1.0), «Completa tus datos» (#complete-profile) los pide antes de seguir.
// El QR de Instagram y (en la demostración) «Regístrate» todavía no existen: «Próximamente».
import { pendingReferral, clearReferral } from './rewards.js';
import { $, tr, esc, onLanguage, setTitle, getSession, startDemoSession, endSession } from './ui.js';
import { passwordMeter, matchNote, updateMeter, checkPassword } from './password-meter.js';
import { backend, contactInfo, accountFeatures } from './data.js';
import { api, account } from './backend.js';
import { countries, educationLevels, phoneCodes, phoneOptions, phoneDigits, phoneProblem, splitPhone, joinPhone } from './account-fields.js';
import { formMessage, formErrors, fieldNote, clearCorrected } from './field-error.js';
import { checkOnLeave, swapText, working } from './feel.js';
import './login-stamp.js';

const params = new URLSearchParams(location.search);
// Solo se vuelve a páginas de este mismo sitio (nunca a otra dirección). La misma regla está en safeReturn del
// servidor (server/src/requests/people.js), que la usa el inicio rápido.
const back = (() => {
    const value = params.get('next') ?? '';
    return /^\.\/[a-z0-9-]+\.html([?#][\w\-=&%.#/+]*)?$/i.test(value) ? value : './campus.html';
})();

const demo = !backend;
// Llegó con una invitación al equipo de una organización (#organization/<enlace>, no el identificador de una suya): se dice de quién
// es y se empieza por crear la cuenta, que es lo que casi siempre falta.
const inviteToken = demo ? null : back.match(/#organization\/(?![0-9a-f]{8}-[0-9a-f]{4}-)([\w-]{20,40})$/)?.[1];
let team = '';
let minors = false; // si esa organización recibe a personas de 16 y 17 años, se pide la fecha en vez de confirmar los 18
// Algo que la persona debe saber antes de seguir. Si hay un formulario por llenar, se lee encima; si no, va solo
// con el botón «Continuar» (modo «ready»).
const explanations = {
    // El inicio rápido vuelve con ?notice=password cuando anuló la contraseña de una cuenta con el correo sin confirmar.
    password: () => tr('Esta cuenta tenía una contraseña, pero su correo nunca se había confirmado. Para protegerla, esa contraseña dejó de servir. Sigue entrando con el mismo botón que acabas de usar. Si además quieres una contraseña, crea una nueva con «¿Olvidaste tu contraseña?».', 'This account had a password, but its email had never been confirmed. To protect it, that password no longer works. Keep signing in with the same button you just used. If you also want a password, create a new one with “Forgot your password?”.'),
    changed: () => tr('Tu contraseña nueva ya sirve y entraste a tu cuenta. En tus otros dispositivos hay que volver a iniciar sesión.', 'Your new password works and you are signed in. You will need to sign in again on your other devices.'),
    referral: () => tr('Tu cuenta está lista, pero el código de invitación no es válido: los créditos de esa invitación no se aplicarán.', 'Your account is ready, but the invitation code is not valid: the credits from that invitation will not apply.')
};
let explanation = demo ? null : ['password', 'referral'].find((name) => name === params.get('notice')) ?? null;

// Con sesión se vuelve a la página de antes, salvo para elegir contraseña, completar los datos o leer el aviso.
if (getSession() && !params.has('reset') && location.hash !== '#complete-profile' && !explanation) location.replace(back);

const card = document.querySelector('.auth-card');
const heading = $('auth-title');
const lead = card.querySelector('.auth-lead');
const foot = card.querySelector('.auth-foot');
const backButton = $('auth-back');
const tabs = $('auth-tabs');
// Estos textos los escribe este archivo en cada idioma (no el traductor general de data-en).
for (const node of [heading, lead, backButton]) node.removeAttribute('data-en');

let form = $('login-form');
let mode = location.hash === '#complete-profile' && !demo && account.user ? 'complete'
    : params.has('reset') ? 'reset'
    : explanation && account.user ? 'ready'
    : location.hash === '#reset-password' && (demo || accountFeatures.passwordRecovery) ? 'forgot'
    : location.hash === '#sign-up' || (inviteToken && !location.hash) ? 'signup'
    : 'login';

const passwordHint = () => tr('Al menos 10 caracteres, con letras y números.', 'At least 10 characters, with letters and numbers.');
const field = (id, label, attrs) => `<div class="auth-field"><label for="${id}">${label}</label><input class="auth-input" id="${id}" ${attrs}></div>`;
// Campo de contraseña con el botón del ojo para mostrarla u ocultarla.
const passwordField = (id, label, attrs) => `<div class="auth-field"><label for="${id}">${label}</label><span class="auth-pass"><input class="auth-input" id="${id}" type="password" ${attrs}>
    <button class="auth-eye" type="button" data-toggle-password="${id}" aria-pressed="false" aria-label="${tr('Mostrar contraseña', 'Show password')}"></button></span></div>`;
// Lista desplegable; la primera opción vacía obliga a elegir (o deja el campo opcional en blanco).
const selectField = (id, label, options, { required = false, placeholder, selected, attrs = '' }) => `<label class="auth-field"><span>${label}</span><select class="auth-input" id="${id}" ${required ? 'required' : ''} ${attrs}>
    <option value="">${placeholder}</option>${options.map(([value, es, en]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${tr(es, en)}</option>`).join('')}</select></label>`;
const emailField = (autocomplete) => field('login-email', tr('Tu correo', 'Your email'), `type="email" inputmode="email" autocomplete="${autocomplete}" autocapitalize="none" spellcheck="false" enterkeyhint="${mode === 'forgot' ? 'send' : 'next'}" required placeholder="${tr('nombre@correo.com', 'name@email.com')}"`);

// Campos de «Crear cuenta» y «Completa tus datos» (políticas 1.0).
const nameFields = () => `<div class="auth-pair">${field('signup-first', tr('Nombre', 'First name'), 'type="text" autocomplete="given-name" autocapitalize="words" enterkeyhint="next" required minlength="2" maxlength="60"')}
    ${field('signup-last', tr('Apellidos', 'Last name'), 'type="text" autocomplete="family-name" autocapitalize="words" enterkeyhint="next" required minlength="2" maxlength="80"')}</div>`;
// Teléfono: país con bandera y código (+506, +52…) y aparte el número.
const phoneField = () => `<div class="auth-field"><label for="signup-phone">${tr('Teléfono o WhatsApp', 'Phone or WhatsApp')}</label>
    <span class="auth-phone"><select class="auth-input" id="signup-phone-code" aria-label="${tr('País del teléfono', 'Phone country')}">${phoneOptions('US', tr)}</select>
    <input class="auth-input" id="signup-phone" type="tel" autocomplete="tel-national" inputmode="tel" enterkeyhint="next" maxlength="20"></span></div>`;
const phoneValue = () => joinPhone($('signup-phone-code').value, $('signup-phone').value);
// El campo dice cuántos dígitos lleva el número en el país elegido.
const showPhoneDigits = () => { if ($('signup-phone')) $('signup-phone').placeholder = tr(...phoneDigits($('signup-phone-code').value)); };
// Empieza en Estados Unidos (decisión del equipo): se dice que se puede cambiar.
const countryField = () => `${selectField('signup-country', tr('País de residencia', 'Country of residence'), countries, { required: true, placeholder: tr('Elige tu país', 'Choose your country'), selected: 'US', attrs: 'autocomplete="country" aria-describedby="country-hint"' })}
    <p class="auth-hint" id="country-hint">${tr('Cámbialo si vives en otro país.', 'Change it if you live in another country.')}</p>`;
// Lo opcional va plegado, para que se vea que lo necesario es poco. Se envía igual, abierto o cerrado.
const optionalFields = () => `<details class="auth-optional"><summary>${tr('Agregar teléfono, profesión y estudios (opcional)', 'Add phone, profession and education (optional)')}</summary>
    <div class="auth-optional-fields"><p class="auth-hint">${tr('Nos ayuda a conocerte y mejorar los cursos.', 'It helps us know you and improve the courses.')}</p>
    ${phoneField()}
    ${field('signup-profession', tr('Profesión u ocupación', 'Profession or occupation'), 'type="text" autocomplete="organization-title" autocapitalize="sentences" enterkeyhint="done" maxlength="80"')}
    ${selectField('signup-education', tr('Último nivel educativo', 'Highest level of education'), educationLevels, { placeholder: tr('Prefiero no decirlo', 'Prefer not to say') })}</div>
</details>`;
const birthField = () => `${field('signup-birth', tr('Fecha de nacimiento', 'Date of birth'), `type="date" autocomplete="bday" required max="${new Date().toLocaleDateString('en-CA')}" aria-describedby="birth-hint"`)}
    <p class="auth-hint" id="birth-hint">${tr('Si tienes 16 o 17 años, después te pedimos el correo de tu madre, padre o tutor para que dé su permiso. Si ya cumpliste 18, no guardamos la fecha.', 'If you are 16 or 17, we then ask for your parent or guardian’s email so they can give permission. If you are 18 or older, we don’t keep the date.')}</p>`;
const consentFields = ({ adult, terms }) => `${adult && minors ? birthField() : ''}${adult && !minors ? `<label class="auth-check"><input id="signup-adult" type="checkbox" required> <span>${tr('Confirmo que soy mayor de 18 años.', 'I confirm I am 18 or older.')}</span></label>` : ''}
    ${terms ? `<label class="auth-check"><input id="signup-terms" type="checkbox" required> <span>${tr('Acepto las <a href="./terms.html" target="_blank" rel="noopener">condiciones de uso</a> y la <a href="./privacy.html" target="_blank" rel="noopener">política de privacidad</a>.', 'I accept the <a href="./terms.html" target="_blank" rel="noopener">terms of use</a> and the <a href="./privacy.html" target="_blank" rel="noopener">privacy policy</a>.')}</span></label>` : ''}
    <label class="auth-check"><input id="signup-marketing" type="checkbox"> <span>${tr('Quiero recibir por correo y en el campus novedades, cursos nuevos y promociones. Puedo darme de baja cuando quiera.', 'I want to receive news, new courses and offers by email and in the campus. I can unsubscribe at any time.')}</span></label>`;

// «Completa tus datos» empieza con lo que la cuenta ya tiene.
let prefilled = false;
function prefill() {
    if (prefilled) return;
    prefilled = true;
    const user = account.user;
    const phone = splitPhone(user.phone, user.country);
    const values = { 'signup-first': user.firstName, 'signup-last': user.lastName, 'signup-country': user.country, 'signup-phone-code': phone.iso ?? (phoneCodes.some(([iso]) => iso === user.country) ? user.country : null), 'signup-phone': phone.number, 'signup-profession': user.profession, 'signup-education': user.education };
    for (const [id, value] of Object.entries(values)) if ($(id) && value) $(id).value = value;
    // La parte del correo que se usó como nombre provisional no se ofrece como nombre.
    if (user.missing?.includes('name') && user.firstName === user.email.split('@')[0]) $('signup-first').value = '';
    $('signup-marketing').checked = Boolean(user.marketing);
    form.querySelector('.auth-optional').open = Boolean(user.phone || user.profession || user.education);
}

// Inicio rápido: Google, Microsoft y Apple.
const QUICK = [
    ['google', 'Google', '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"/><path fill="#34A853" d="M3.5 7.4l3.2 2.3C7.6 7.9 9.6 6.6 12 6.6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"/><path fill="#FBBC05" d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.6-1.7-5.4-4l-3.2 2.5c1.6 3.1 4.8 5.2 8.6 5.2z"/><path fill="#4285F4" d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.3-1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 3-4 3-7.8z"/></svg>'],
    ['microsoft', 'Microsoft', '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F25022" d="M2 2h9.5v9.5H2z"/><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z"/><path fill="#00A4EF" d="M2 12.5h9.5V22H2z"/><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z"/></svg>'],
    ['apple', 'Apple', '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 12.62c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.59 1.1 8.75.73 1.05 1.6 2.24 2.74 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.41 1.2-2.47-.03-.01-2.29-.88-2.3-3.51zM14.19 6.17c.6-.73 1.01-1.75.9-2.76-.87.03-1.92.58-2.54 1.31-.56.65-1.05 1.69-.92 2.68.97.08 1.96-.49 2.56-1.23z"/></svg>']
];
const listNames = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${tr('o', 'or')} ${names.at(-1)}`);

function quickHref(id) {
    const query = new URLSearchParams({ next: back, lang: document.documentElement.lang === 'en' ? 'en' : 'es' });
    const ref = pendingReferral();
    if (ref) query.set('ref', ref);
    return `/api/auth/oauth/${id}?${query}`;
}

// Botones, solo los que ya sirven; de los demás, una frase. Al crear la cuenta van antes de los campos, porque los ahorran.
function renderQuickSignIn() {
    const active = demo ? [] : accountFeatures.quickSignIn ?? [];
    const first = mode === 'signup' && active.length > 0;
    const divider = (text) => `<span class="auth-divider">${text}</span>`;
    const links = QUICK.filter(([id]) => active.includes(id)).map(([id, name, icon]) => `<a class="auth-social-btn" href="${esc(quickHref(id))}" data-quick="${id}" aria-label="${tr('Continuar con', 'Continue with')} ${name}">${icon}<span><span class="solo-celular">${tr('Continuar con', 'Continue with')} </span>${name}</span></a>`).join('');
    const soon = QUICK.filter(([id]) => !active.includes(id)).map(([, name]) => name);
    const box = $('auth-social');
    box.innerHTML = `${links ? `${divider(first ? tr('continúa con', 'continue with') : tr('o continúa con', 'or continue with'))}<div class="auth-social-row">${links}</div>` : ''}
        <p class="d-soon-note auth-soon-note">${soon.length
        ? tr(`Próximamente podrás entrar con ${listNames(soon)}.`, `Signing in with ${listNames(soon)} is coming soon.`)
        : tr('Sin contraseña: si es tu primera vez, se crea tu cuenta y después te pedimos los datos que falten.', 'No password needed: if it is your first time, your account is created and we then ask for any missing details.')}</p>
        ${first ? divider(tr('o con tu correo', 'or with your email')) : ''}`;
    if (first) form.before(box); else form.after(box);
}

// Lo que el formulario conserva al volver a dibujarse en otro idioma: el mensaje que se ve, si está enviando y si ya se pidió el enlace.
let said = null;
let sending = null;
let sent = false;
let ready = () => {};
// Mientras se envía, el botón lo dice y no se acepta otro envío.
function startSending(text) {
    sending = text;
    ready = working(form.querySelector('[type="submit"]'), text());
}
function stopSending() {
    sending = null;
    ready();
}

// Motivos con los que el servidor devuelve un inicio rápido que no se completó (?error=).
function quickError(reason) {
    const texts = {
        unavailable: tr('Ese inicio rápido todavía no está activo. Entra con tu correo y contraseña.', 'That quick sign-in is not active yet. Sign in with your email and password.'),
        cancelled: tr('Cancelaste el inicio de sesión. Puedes intentarlo de nuevo o entrar con tu correo.', 'You canceled the sign-in. You can try again or use your email.'),
        expired: tr('El inicio de sesión venció o empezó en otra ventana. Vuelve a intentarlo.', 'The sign-in expired or started in another window. Please try again.'),
        email_unverified: tr('Ya hay una cuenta con ese correo, pero el servicio no confirmó que el correo es tuyo. Inicia sesión con tu contraseña.', 'There is already an account with that email, but the service did not confirm the email is yours. Sign in with your password.'),
        no_email: tr('El servicio no compartió tu correo. Permite compartirlo o crea la cuenta con tu correo y una contraseña.', 'The service did not share your email. Allow it, or create the account with your email and a password.'),
        disabled: tr('Esta cuenta está desactivada. Escríbenos si crees que es un error.', 'This account is disabled. Write to us if you think this is a mistake.')
    };
    return texts[reason] ?? tr('No se pudo completar el inicio de sesión. Vuelve a intentarlo en unos minutos.', 'The sign-in could not be completed. Please try again in a few minutes.');
}

// Los mensajes que se ven, para volver a escribirlos en el idioma nuevo.
function visibleMessages() {
    const main = form.querySelector('#login-message')?.textContent ? said : null;
    const notes = [...form.querySelectorAll('[aria-invalid]')].filter((input) => input.id !== main?.field).map((input) => [input.id, $(`${input.id}-error`).textContent]);
    return () => {
        const again = (id, text) => problem($(id)) || text; // lo que dijo el servidor se queda como llegó
        if (main) say(main.field ? again(main.field, main.text) : main.text, main.isError, $(main.field), { focus: false });
        for (const [id, text] of notes) fieldNote(form, $(id), again(id, text));
    };
}

function showTeam() {
    card.querySelector('.auth-team')?.remove();
    if (team && ['login', 'signup'].includes(mode)) lead.insertAdjacentHTML('afterend', `<p class="auth-demo-note auth-team" role="note">${tr(`<strong>${esc(team)}</strong> te invitó a su equipo. Crea tu cuenta, o entra si ya tienes una, para unirte.`, `<strong>${esc(team)}</strong> invited you to their team. Create your account, or sign in if you have one, to join.`)}</p>`);
}
if (inviteToken) api('GET', `/api/organizations/invitations/${encodeURIComponent(inviteToken)}`).then(({ invitation }) => {
    team = invitation.name;
    minors = Boolean(invitation.minors);
    if (minors && ['signup', 'complete'].includes(mode)) render(); else showTeam();
}).catch(() => { /* el campus dirá por qué no sirve */ });

// `moved`: se llegó desde otro de estos formularios, y el título se releva con suavidad.
function render(moved = false) {
    const rewrite = moved ? null : visibleMessages();
    const titles = { login: tr('Iniciar sesión', 'Sign in'), signup: tr('Crear una cuenta', 'Create an account'), reset: tr('Nueva contraseña', 'New password'), forgot: tr('Recuperar contraseña', 'Recover your password'), complete: tr('Completa tus datos', 'Complete your details'), ready: { referral: tr('Cuenta creada', 'Account created'), changed: tr('Contraseña cambiada', 'Password changed') }[explanation] ?? tr('Ya entraste a tu cuenta', 'You are signed in') };
    if (moved) swapText(heading, titles[mode]); else heading.textContent = titles[mode];
    setTitle(titles[mode]);
    lead.textContent = {
        login: tr('Tus cursos, notas y certificados en un solo lugar.', 'Your courses, notes and certificates in one place.'),
        signup: tr('Con tu cuenta, tus cursos, tu progreso y tus recibos quedan guardados y los ves desde cualquier dispositivo.', 'With an account, your courses, progress and receipts are saved and available on any device.'),
        forgot: tr('Ingresa el correo asociado a tu cuenta de Solara y te enviaremos un enlace para restablecer tu acceso.', 'Enter the email linked to your Solara account and we will send you a link to restore your access.'),
        reset: tr('Crea una nueva contraseña de al menos 10 caracteres, con letras y números, para proteger tu cuenta.', 'Create a new password of at least 10 characters, with letters and numbers, to protect your account.'),
        complete: tr('Antes de seguir necesitamos estos datos, como piden nuestras condiciones. Lo opcional puedes dejarlo en blanco.', 'Before you continue we need these details, as our terms require. You can leave the optional ones blank.'),
        ready: explanations[explanation]?.()
    }[mode];
    showTeam();
    // En el celular, al registrarse, una frase más corta.
    if (mode === 'signup') lead.innerHTML = `<span class="solo-amplio">${lead.textContent}</span><span class="solo-celular">${tr('Tus cursos, tu progreso y tus recibos, en cualquier dispositivo.', 'Your courses, progress and receipts, on any device.')}</span>`;
    backButton.hidden = ['login', 'signup', 'complete', 'ready'].includes(mode);
    backButton.textContent = mode === 'reset' ? tr('Volver', 'Back') : tr('Volver a iniciar sesión', 'Back to sign in');
    $('auth-social').hidden = !(mode === 'login' || mode === 'signup');
    tabs.hidden = !(mode === 'login' || mode === 'signup');
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.tab === mode));
    card.dataset.view = mode;

    const fresh = document.createElement('form');
    fresh.className = 'auth-form';
    fresh.id = 'login-form';
    fresh.noValidate = true;
    fresh.innerHTML = {
        login: `${demo ? `<p class="auth-demo-note" role="note">${tr('Demostración: entra con cualquier correo y contraseña.', 'Demo: sign in with any email and password.')}</p>` : ''}${emailField('username')}
            ${passwordField('login-password', tr('Contraseña', 'Password'), `autocomplete="current-password" enterkeyhint="go" required placeholder="${tr('Tu contraseña', 'Your password')}"`)}
            <div class="auth-row">
                <a href="#reset-password" id="forgot-link">${tr('¿Olvidaste tu contraseña?', 'Forgot your password?')}</a></div>`,
        forgot: emailField('email'),
        // Datos según las políticas: nombre, apellidos, correo y país son obligatorios; teléfono,
        // profesión y nivel educativo son opcionales. Mayoría de edad y condiciones, obligatorias;
        // las novedades, una casilla aparte que empieza sin marcar.
        signup: `${demo ? `<p class="auth-demo-note" role="note">${tr('Demostración: puedes ver y llenar el formulario, pero aquí no se crea ninguna cuenta ni se guarda nada.', 'Demo: you can see and fill in the form, but no account is created and nothing is saved here.')} <a href="#entrar" data-demo>${tr('Ver el campus de demostración', 'See the demo campus')}</a></p>` : ''}${nameFields()}
            ${emailField('email')}
            ${countryField()}
            ${passwordField('login-password', tr('Contraseña', 'Password'), 'autocomplete="new-password" enterkeyhint="done" required minlength="10" aria-describedby="password-hint"')}
            ${passwordMeter()}
            ${optionalFields()}
            ${consentFields({ adult: true, terms: true })}`,
        // Inicio rápido o cuenta anterior a las condiciones 1.0: solo lo que falta (y lo opcional).
        complete: `<p class="auth-hint auth-who">${tr('Cuenta', 'Account')}: <strong>${esc(account.user?.email ?? '')}</strong></p>
            ${nameFields()}
            ${countryField()}
            ${optionalFields()}
            ${consentFields({ adult: account.user?.missing?.includes('adult'), terms: account.user?.missing?.includes('terms') })}`,
        reset: `${passwordField('login-password', tr('Nueva contraseña', 'New password'), 'autocomplete="new-password" enterkeyhint="next" required minlength="10" aria-describedby="password-hint"')}
            ${passwordField('login-password-2', tr('Confirmar contraseña', 'Confirm password'), 'autocomplete="new-password" enterkeyhint="go" required minlength="10"')}
            ${passwordMeter()}${matchNote()}`,
        ready: ''
    }[mode];
    if (explanation && mode !== 'ready') fresh.insertAdjacentHTML('afterbegin', `<p class="auth-demo-note" role="note">${explanations[explanation]()}</p>`);
    const submitText = { login: tr('Iniciar sesión', 'Sign in'), forgot: sent ? resendText() : tr('Enviar enlace de recuperación', 'Send recovery link'), signup: tr('Crear cuenta', 'Create account'), reset: tr('Guardar nueva contraseña', 'Save new password'), complete: tr('Guardar y continuar', 'Save and continue'), ready: tr('Continuar', 'Continue') }[mode];
    if (sent) fresh.dataset.sent = '';
    fresh.insertAdjacentHTML('beforeend', `<div class="form-message auth-message" id="login-message" role="status" aria-live="polite"></div>
        <button class="auth-submit" type="submit">${submitText}</button>`);
    // Si el formulario se vuelve a dibujar (idioma, sesión), no se pierde lo que la persona ya escribió.
    for (const input of form.querySelectorAll('input[id], select[id]')) {
        const twin = fresh.querySelector(`#${input.id}`);
        // También la contraseña que se está mostrando (vuelve a quedar oculta).
        if (twin) twin.type === 'checkbox' ? (twin.checked = input.checked) : (twin.value = input.value);
    }
    if (form.querySelector('.auth-optional')?.open && fresh.querySelector('.auth-optional')) fresh.querySelector('.auth-optional').open = true;
    form.replaceWith(fresh);
    form = fresh;
    renderQuickSignIn();
    form.addEventListener('submit', submit);
    if (mode === 'complete') prefill();
    showPhoneDigits();
    updateMeter($('login-password'), $('login-password-2')); // la contraseña ya escrita sigue contando
    rewrite?.();
    if (sending) startSending(sending);

    const link = (target, text) => `<a href="${target === 'signup' ? '#sign-up' : '#entrar'}" data-mode="${target}">${text}</a>`;
    foot.hidden = mode === 'reset' || ['referral', 'changed'].includes(explanation);
    foot.innerHTML = mode === 'complete' || mode === 'ready'
        ? `<span>${tr('¿No es tu cuenta?', 'Not your account?')}</span> <a href="#entrar" id="complete-logout">${tr('Cerrar sesión', 'Sign out')}</a>`
        : mode === 'login'
        ? `<span>${tr('¿No tienes una cuenta?', 'Don’t have an account?')}</span> ${link('signup', tr('Regístrate', 'Sign up'))}`
        : mode === 'forgot'
            ? `<span>${tr('¿Recordaste tu contraseña?', 'Remembered your password?')}</span> ${link('login', tr('Inicia sesión', 'Sign in'))}`
            : `<span>${tr('¿Ya tienes cuenta?', 'Already have an account?')}</span> ${link('login', tr('Inicia sesión', 'Sign in'))}`;
}

// El primer error y los avisos generales van en #login-message; cada uno de los demás, en su propio texto junto a su campo (field-error.js).
// `text` es una función si lo escribe esta página: así también cambia de idioma.
const say = (text, isError = false, input = null, options) => {
    said = { text, isError, field: input?.id ?? '' };
    formMessage(form, typeof text === 'function' ? text() : text, isError, input, options);
    showSubmit();
};

// Qué le falta a un campo, o '' si está bien. La misma regla al salir de él y al enviar.
function problem(input) {
    const value = input.value.trim();
    switch (input.id) {
        case 'signup-first': return value.length < 2 ? tr('Escribe tu nombre.', 'Enter your first name.') : '';
        case 'signup-last': return value.length < 2 ? tr('Escribe tus apellidos.', 'Enter your last name.') : '';
        case 'login-email': return value && input.checkValidity() ? '' : tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.');
        case 'signup-country': return value ? '' : tr('Elige tu país de residencia.', 'Choose your country of residence.');
        case 'signup-phone': { const wrong = phoneProblem($('signup-phone-code').value, value); return wrong ? tr(...wrong) : ''; }
        // Al entrar no se juzga la contraseña: puede ser anterior a las reglas de hoy.
        case 'login-password':
            if (mode === 'login') return input.value ? '' : tr('Escribe tu contraseña.', 'Enter your password.');
            return checkPassword(input.value).ok ? '' : passwordHint();
        case 'login-password-2': return input.value && input.value === $('login-password').value ? '' : tr('Las dos contraseñas no coinciden.', 'The two passwords do not match.');
        case 'signup-birth': return value ? '' : tr('Escribe tu fecha de nacimiento.', 'Enter your date of birth.');
        case 'signup-adult':
            if (input.checked) return '';
            return mode === 'signup' ? tr('Para crear una cuenta debes ser mayor de 18 años.', 'You must be 18 or older to create an account.') : tr('Para usar tu cuenta debes ser mayor de 18 años.', 'You must be 18 or older to use your account.');
        case 'signup-terms':
            if (input.checked) return '';
            return mode === 'signup' ? tr('Debes aceptar las condiciones para crear la cuenta.', 'You must accept the terms to create the account.') : tr('Debes aceptar las condiciones para usar tu cuenta.', 'You must accept the terms to use your account.');
        default: return '';
    }
}

// Al enviar se marcan a la vez todos los campos con problema, y se va al primero.
function hasProblems() {
    const wrong = [...form.querySelectorAll('input[id], select[id]')].map((input) => [input, problem(input)]).filter(([, text]) => text);
    if (!wrong.length) return false;
    said = { text: wrong[0][1], isError: true, field: wrong[0][0].id };
    formErrors(form, wrong);
    showSubmit();
    return true;
}

// Campo del formulario que corresponde a cada dato que revisa el servidor (error.details.field).
const serverFields = { firstName: 'signup-first', lastName: 'signup-last', country: 'signup-country', phone: 'signup-phone', profession: 'signup-profession', education: 'signup-education', adult: 'signup-adult', birthDate: 'signup-birth', acceptTerms: 'signup-terms', email: 'login-email', password: 'login-password' };
function showFailure(error) {
    // Al crear la cuenta, el único choque posible es un correo que ya tiene cuenta.
    const field = error.details?.field ?? (mode === 'signup' && error.status === 409 ? 'email' : '');
    say(error.message, true, $(serverFields[field] ?? ''));
    if (mode === 'login' && error.status === 401) $('login-password').focus();
}

function switchTo(next, why = null, focus = true) {
    mode = next;
    sent = false;
    explanation = why;
    if (next !== 'reset' && params.has('reset')) {
        params.delete('reset');
        history.replaceState(null, '', './login.html');
    } else {
        history.replaceState(null, '', `${location.pathname}${location.search}${{ signup: '#sign-up', forgot: '#reset-password', complete: '#complete-profile' }[next] ?? ''}`);
    }
    render(true);
    // En el celular se llega desde el final de un formulario largo, y Safari no sube solo hasta el campo.
    if (matchMedia('(max-width: 640px)').matches && heading.getBoundingClientRect().top < 0) scrollTo({ top: 0, behavior: 'instant' });
    if (!focus) return;
    if (mode !== 'ready') return form.querySelector('input')?.focus();
    // Sin campos, se empieza por el título para que el lector de pantalla lea la explicación.
    heading.tabIndex = -1;
    heading.focus();
}

// La mayoría de edad confirmada o, con la invitación de una organización, la fecha de nacimiento.
const ageAnswer = () => ($('signup-birth') ? { birthDate: $('signup-birth').value, invitation: inviteToken } : $('signup-adult') ? { adult: true } : {});

async function submit(event) {
    event.preventDefault();
    if (sending) return;
    if (mode === 'ready') return location.replace(back);
    const email = $('login-email');
    const password = $('login-password');
    if (hasProblems()) return;
    if (demo) return demoSubmit(password);
    if (mode === 'complete') return saveDetails();
    if (mode === 'forgot') return requestLink(email);
    say('');
    const asked = mode; // mientras se espera se puede pasar a otro formulario
    startSending(() => ({ login: tr('Entrando…', 'Signing in…'), signup: tr('Creando tu cuenta…', 'Creating your account…'), reset: tr('Guardando…', 'Saving…') })[asked]);
    try {
        let result = null;
        if (asked === 'login') result = await api('POST', '/api/auth/login', { email: email.value, password: password.value });
        if (asked === 'signup') {
            result = await api('POST', '/api/auth/register', {
                firstName: $('signup-first').value, lastName: $('signup-last').value, email: email.value, password: password.value,
                country: $('signup-country').value, phone: phoneValue(), profession: $('signup-profession').value, education: $('signup-education').value,
                ...ageAnswer(), acceptTerms: true, marketing: $('signup-marketing').checked,
                ref: pendingReferral() ?? undefined, language: document.documentElement.lang === 'en' ? 'en' : 'es'
            });
        }
        if (asked === 'signup') clearReferral();
        if (asked === 'reset') {
            result = await api('POST', '/api/auth/reset', { token: params.get('reset'), password: password.value });
            // La cuenta está desactivada: la contraseña cambió, pero no entra.
            if (!result.user) {
                stopSending();
                switchTo('login');
                say(() => tr('Listo, tu contraseña cambió. Ya puedes iniciar sesión.', 'Done, your password was changed. You can sign in now.'));
                return;
            }
        }
        password.value = '';
        // Lo que se dice antes de cambiar de página: la contraseña cambió, o el código de invitación no existe (la cuenta
        // sí se creó).
        const why = asked === 'reset' ? 'changed' : result?.referralApplied === false ? 'referral' : null;
        const incomplete = result?.user?.missing?.length;
        if (!why && !incomplete) return location.replace(back); // el botón sigue ocupado hasta que cambia la página
        stopSending();
        account.user = result.user;
        // Cuenta anterior a las condiciones 1.0: primero completa lo que falta.
        switchTo(incomplete ? 'complete' : 'ready', why);
    } catch (error) {
        stopSending();
        if (mode === asked) showFailure(error);
    }
}

// «Completa tus datos»: guarda y sigue a la página de antes.
async function saveDetails() {
    say('');
    startSending(() => tr('Guardando…', 'Saving…'));
    try {
        await api('PUT', '/api/me/details', {
            firstName: $('signup-first').value, lastName: $('signup-last').value, country: $('signup-country').value,
            phone: phoneValue(), profession: $('signup-profession').value, education: $('signup-education').value,
            marketing: $('signup-marketing').checked, ...ageAnswer(), ...($('signup-terms') ? { acceptTerms: true } : {})
        });
        location.replace(back);
    } catch (error) {
        stopSending();
        showFailure(error);
    }
}

// Correos que en la demostración abren el panel de administración en vez del campus.
const demoStaff = { 'admin@demo.solara': 'admin', 'colaborador@demo.solara': 'editor' };

// DEMOSTRACIÓN: no hay cuentas; nada se guarda ni se envía.
function demoSubmit(password) {
    if (mode === 'login') {
        password.value = '';
        const staff = demoStaff[$('login-email').value.trim().toLowerCase()];
        if (staff) return location.assign(`./admin.html?demo=${staff}`);
        startDemoSession();
        location.replace(back);
        return;
    }
    if (mode === 'forgot') {
        say(() => tr('La recuperación de contraseña estará disponible cuando se activen las cuentas. No se envió nada.', 'Password recovery will be available once accounts are active. Nothing was sent.'));
        return;
    }
    for (const id of ['login-password', 'login-password-2']) if ($(id)) $(id).value = '';
    const chosen = mode === 'reset';
    say(() => chosen
        ? tr('Elegir una contraseña nueva estará disponible cuando se activen las cuentas. Tu contraseña no se guardó ni se envió.', 'Choosing a new password will be available once accounts are active. Your password was not stored or sent.')
        : tr('Todo está bien escrito. Es una demostración: no se creó ninguna cuenta y no se guardó ni se envió nada. Para ver el campus, entra con la cuenta de demostración.', 'Everything looks right. This is a demo: no account was created and nothing was saved or sent. To see the campus, sign in with the demo account.'));
}

// En el celular, después del aviso (que lleva un sobre), el botón ofrece enviar otro (css/celular-login.css).
const resendText = () => `<span class="solo-amplio">${tr('Enviar enlace de recuperación', 'Send recovery link')}</span><span class="solo-celular">${tr('Enviar otro enlace', 'Send another link')}</span>`;
// Pide el enlace para elegir contraseña. El servidor responde lo mismo exista o no la cuenta.
async function requestLink(email) {
    sent = false;
    delete form.dataset.sent;
    say('');
    startSending(() => tr('Enviando…', 'Sending…'));
    try {
        await api('POST', '/api/auth/forgot', { email: email.value });
        stopSending();
        if (mode !== 'forgot') return;
        say(() => tr('Si el correo tiene una cuenta, te enviamos un enlace para elegir una contraseña nueva. Vence en 1 hora.', 'If the email has an account, we sent you a link to choose a new password. It expires in 1 hour.'));
        sent = true;
        form.dataset.sent = '';
        form.querySelector('[type="submit"]').innerHTML = resendText();
    } catch (error) {
        stopSending();
        if (mode === 'forgot') showFailure(error);
    }
}

// Al elegir el país de residencia, el teléfono toma su código si todavía no se escribió el número.
card.addEventListener('change', (event) => {
    if (event.target.id === 'signup-country' && !$('signup-phone').value.trim() && phoneCodes.some(([iso]) => iso === event.target.value)) $('signup-phone-code').value = event.target.value;
    showPhoneDigits();
});

// Al corregir un campo se quita su error. Con la contraseña nueva: su indicador y si las dos coinciden.
card.addEventListener('input', (event) => {
    clearCorrected(form, event.target);
    if (!['login-password', 'login-password-2'].includes(event.target.id) || mode === 'login') return;
    updateMeter($('login-password'), $('login-password-2'));
});

// Al salir de un campo con algo mal escrito se dice ahí mismo.
checkOnLeave(card, problem, (input, text) => fieldNote(form, input, text, true));

card.addEventListener('click', (event) => {
    const eye = event.target.closest('[data-toggle-password]');
    if (eye) {
        const input = $(eye.dataset.togglePassword);
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        eye.setAttribute('aria-pressed', String(show));
        return;
    }
    if (event.target.closest('#forgot-link')) {
        event.preventDefault();
        if (demo || accountFeatures.passwordRecovery) return switchTo('forgot');
        const contact = contactInfo.email;
        say(() => contact
            ? tr(`Escríbenos a ${contact} desde el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.`, `Email us at ${contact} from your account address and we will send you a link to choose a new password.`)
            : tr('Usa el botón «Escríbenos» del pie de página con el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.', 'Use the “Write to us” button in the footer with your account email and we will send you a link to choose a new password.'));
        return;
    }
    if (event.target.closest('#complete-logout')) {
        event.preventDefault();
        // Si el servidor no confirmó el cierre, la sesión sigue abierta: se dice y no se cambia de página.
        endSession().then((closed) => { if (closed) location.replace('./login.html'); }, (error) => say(error.message, true));
        return;
    }
    if (event.target.closest('[data-demo]')) {
        event.preventDefault();
        startDemoSession();
        location.replace(back);
        return;
    }
    // En el celular, las dos pestañas de arriba: sin llevar el foco al primer campo, para que el teclado no tape el formulario nuevo.
    const tab = event.target.closest('[data-tab]');
    if (tab) {
        if (tab.dataset.tab !== mode) switchTo(tab.dataset.tab, null, false);
        return;
    }
    const switcher = event.target.closest('[data-mode]');
    if (switcher) {
        event.preventDefault();
        switchTo(switcher.dataset.mode);
        return;
    }
    if (event.target.closest('#auth-back')) switchTo('login');
});

// Celular: con el teclado abierto, la página sube lo justo para ver, junto con el campo, el botón principal. Si no caben los dos,
// lo que va debajo del campo (su error o los requisitos de la contraseña) y, si tampoco, el campo entero.
const root = document.documentElement;
function showSubmit() {
    const field = document.activeElement?.closest('#login-form .auth-field');
    if (!field || !root.hasAttribute('data-keyboard')) return;
    let help = field;
    while (help.nextElementSibling?.matches('.auth-message:not(:empty), .pw-meter')) help = help.nextElementSibling;
    const view = window.visualViewport;
    const [start, tall] = view ? [view.offsetTop, view.height] : [0, innerHeight];
    // Mientras se escribe, arriba solo queda fijo el aviso de la demostración: el encabezado sube con la página.
    const top = Math.max(start, parseFloat(root.style.getPropertyValue('--env-banner-h')) || 0);
    const move = [form.querySelector('[type="submit"]'), help, field].map((node) => node.getBoundingClientRect().bottom + 8 - (start + tall)).find((distance) => field.getBoundingClientRect().top - distance >= top);
    if (move > 0) scrollBy({ top: move, behavior: 'instant' });
}
// Un momento después: el teléfono primero acerca el campo por su cuenta.
let showing = 0;
const showSubmitSoon = () => { clearTimeout(showing); showing = setTimeout(showSubmit, 90); };
new MutationObserver(showSubmitSoon).observe(root, { attributes: true, attributeFilter: ['data-keyboard'] });
window.visualViewport?.addEventListener('resize', showSubmitSoon);
for (const type of ['focusin', 'input']) card.addEventListener(type, showSubmitSoon);
// La tecla «siguiente» pasa al otro campo y «listo» cierra el teclado; sin esto, las dos enviarían el formulario a medias.
card.addEventListener('keydown', (event) => {
    const hint = event.target.getAttribute('enterkeyhint');
    if (event.key !== 'Enter' || event.isComposing || !root.hasAttribute('data-keyboard') || !['next', 'done'].includes(hint)) return;
    event.preventDefault();
    const fields = [...form.querySelectorAll('input.auth-input')].filter((input) => input.checkVisibility()); // los plegados no
    const next = hint === 'next' && fields[fields.indexOf(event.target) + 1];
    if (next) next.focus(); else event.target.blur();
});

onLanguage(() => render());

// Vuelta de un inicio rápido que no se completó: se explica el motivo.
if (params.has('error')) {
    const reason = params.get('error');
    say(() => quickError(reason), true);
}
// Los avisos salen una sola vez: al recargar la página, la dirección ya no los trae.
if (params.has('error') || params.has('notice')) {
    params.delete('error');
    params.delete('notice');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
}
