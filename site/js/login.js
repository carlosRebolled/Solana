// Página de acceso: iniciar sesión, recuperar la contraseña y elegir una nueva.
// Con servidor (desarrollo local y producción): cuentas reales. Iniciar sesión, crear cuenta, pedir un
// enlace con «¿Olvidaste tu contraseña?» (si el entorno puede entregarlo) y elegir la contraseña nueva. La contraseña viaja solo al servidor, que guarda su hash.
// Sin servidor (GitHub Pages): DEMOSTRACIÓN. La página se ve igual que con servidor; con cualquier correo
// y contraseña se entra a la cuenta de demostración (admin@demo.solara y colaborador@demo.solara abren el
// panel de demostración). La contraseña no se guarda ni se envía.
// Entrar con Behance, Google o Facebook, el QR de Instagram y (en la demostración) «Regístrate» todavía
// no existen: se muestran como «Próximamente» y no hacen nada.
import { pendingReferral, clearReferral } from './rewards.js';
import { $, tr, onLanguage, setTitle, getSession, startDemoSession } from './ui.js';
import { backend, contactInfo, accountFeatures } from './data.js';
import { api } from './backend.js';

const params = new URLSearchParams(location.search);
// Solo se vuelve a páginas de este mismo sitio (nunca a otra dirección).
const back = (() => {
    const value = params.get('volver') ?? '';
    return /^\.\/[a-z0-9-]+\.html([?#][\w\-=&%.#]*)?$/i.test(value) ? value : './campus.html';
})();

if (getSession() && !params.has('restablecer')) location.replace(back);

const demo = !backend;
const card = document.querySelector('.auth-card');
const heading = $('auth-title');
const lead = card.querySelector('.auth-lead');
const foot = card.querySelector('.auth-foot');
const backButton = $('auth-back');
// Estos textos los escribe este archivo en cada idioma (no el traductor general de data-en).
for (const node of [heading, lead, backButton]) node.removeAttribute('data-en');

let form = $('login-form');
let mode = params.has('restablecer') ? 'reset'
    : location.hash === '#recuperar' && (demo || accountFeatures.passwordRecovery) ? 'forgot'
    : location.hash === '#crear' && !demo ? 'signup'
    : 'login';

const passwordHint = () => tr('Al menos 10 caracteres, con letras y números.', 'At least 10 characters, with letters and numbers.');
const field = (id, label, attrs) => `<label class="auth-field"><span>${label}</span><input class="auth-input" id="${id}" ${attrs}></label>`;
// Campo de contraseña con el botón del ojo para mostrarla u ocultarla.
const passwordField = (id, label, attrs) => `<div class="auth-field"><label for="${id}">${label}</label><span class="auth-pass"><input class="auth-input" id="${id}" type="password" ${attrs}>
    <button class="auth-eye" type="button" data-toggle-password="${id}" aria-pressed="false" aria-label="${tr('Mostrar contraseña', 'Show password')}"></button></span></div>`;
const emailField = (autocomplete) => field('login-email', tr('Tu correo', 'Your email'), `type="email" autocomplete="${autocomplete}" required placeholder="${tr('nombre@correo.com', 'name@email.com')}"`);

function render() {
    const titles = { login: tr('Iniciar sesión', 'Sign in'), signup: tr('Crear una cuenta', 'Create an account'), reset: tr('Nueva contraseña', 'New password'), forgot: tr('Recuperar contraseña', 'Recover your password') };
    heading.textContent = titles[mode];
    setTitle(titles[mode]);
    lead.textContent = {
        login: tr('Accede a tus bitácoras, rutas y proyectos en cualquier momento — todo conectado en un solo lugar.', 'Access your logbooks, paths and projects at any time — all connected in one place.'),
        signup: tr('Con tu cuenta, tus cursos, tu progreso y tus recibos quedan guardados y los ves desde cualquier dispositivo.', 'With an account, your courses, progress and receipts are saved and available on any device.'),
        forgot: tr('Ingresa el correo asociado a tu cuenta de Solara y te enviaremos un enlace para restablecer tu acceso.', 'Enter the email linked to your Solara account and we will send you a link to restore your access.'),
        reset: tr('Crea una nueva contraseña de al menos 10 caracteres, con letras y números, para proteger tu cuenta.', 'Create a new password of at least 10 characters, with letters and numbers, to protect your account.')
    }[mode];
    backButton.hidden = mode === 'login' || mode === 'signup';
    backButton.textContent = mode === 'reset' ? tr('Volver', 'Back') : tr('Volver a iniciar sesión', 'Back to sign in');
    $('auth-social').hidden = !(mode === 'login' || mode === 'signup');

    const fresh = document.createElement('form');
    fresh.className = 'auth-form';
    fresh.id = 'login-form';
    fresh.noValidate = true;
    fresh.innerHTML = {
        login: `${emailField('username')}
            ${passwordField('login-password', tr('Contraseña', 'Password'), 'autocomplete="current-password" required placeholder="••••••••••••"')}
            <div class="auth-row">
                <a href="#recuperar" id="forgot-link">${tr('¿Olvidaste tu contraseña?', 'Forgot your password?')}</a></div>`,
        forgot: emailField('email'),
        signup: `${field('signup-name', tr('Nombre completo', 'Full name'), 'type="text" autocomplete="name" required minlength="2" maxlength="80"')}
            ${emailField('email')}
            ${passwordField('login-password', tr('Contraseña', 'Password'), 'autocomplete="new-password" required minlength="10" aria-describedby="password-hint"')}
            <p class="auth-hint" id="password-hint">${passwordHint()}</p>
            <label class="auth-check"><input id="signup-terms" type="checkbox" required> <span>${tr('Acepto las <a href="./condiciones.html" target="_blank" rel="noopener">condiciones de uso</a> y la <a href="./privacidad.html" target="_blank" rel="noopener">política de privacidad</a>.', 'I accept the <a href="./condiciones.html" target="_blank" rel="noopener">terms of use</a> and the <a href="./privacidad.html" target="_blank" rel="noopener">privacy policy</a>.')}</span></label>`,
        reset: `${passwordField('login-password', tr('Nueva contraseña', 'New password'), 'autocomplete="new-password" required minlength="10" aria-describedby="password-hint" placeholder="••••••••••••"')}
            ${passwordField('login-password-2', tr('Confirmar contraseña', 'Confirm password'), 'autocomplete="new-password" required minlength="10" placeholder="••••••••••••"')}
            <p class="auth-hint" id="password-hint">${passwordHint()}</p>`
    }[mode];
    const submitText = { login: tr('Comenzar', 'Get started'), forgot: tr('Enviar enlace de recuperación', 'Send recovery link'), signup: tr('Crear cuenta', 'Create account'), reset: tr('Guardar nueva contraseña', 'Save new password') }[mode];
    fresh.insertAdjacentHTML('beforeend', `<div class="form-message auth-message" id="login-message" role="status" aria-live="polite"></div>
        <button class="auth-submit" type="submit">${submitText}</button>`);
    // Si el formulario se vuelve a dibujar (idioma, sesión), no se pierde lo que la persona ya escribió.
    for (const input of form.querySelectorAll('input[id]')) {
        const twin = fresh.querySelector(`#${input.id}`);
        if (twin && twin.type === input.type) twin.type === 'checkbox' ? (twin.checked = input.checked) : (twin.value = input.value);
    }
    form.replaceWith(fresh);
    form = fresh;
    form.addEventListener('submit', submit);

    const link = (target, text) => `<a href="${target === 'signup' ? '#crear' : '#entrar'}" data-mode="${target}">${text}</a>`;
    foot.hidden = mode === 'reset';
    foot.innerHTML = mode === 'login'
        ? `<span>${tr('¿No tienes una cuenta?', 'Don’t have an account?')}</span> ${demo
            ? `<a href="#crear" id="signup-link">${tr('Regístrate', 'Sign up')}</a>`
            : link('signup', tr('Regístrate', 'Sign up'))}`
        : mode === 'forgot'
            ? `<span>${tr('¿Recordaste tu contraseña?', 'Remembered your password?')}</span> ${link('login', tr('Inicia sesión', 'Sign in'))}`
            : `<span>${tr('¿Ya tienes cuenta?', 'Already have an account?')}</span> ${link('login', tr('Inicia sesión', 'Sign in'))}`;
}

function say(text, isError = false) {
    const node = $('login-message');
    node.textContent = text;
    node.classList.toggle('is-error', isError);
}

function switchTo(next) {
    mode = next;
    if (next !== 'reset' && params.has('restablecer')) {
        params.delete('restablecer');
        history.replaceState(null, '', './login.html');
    } else {
        history.replaceState(null, '', `${location.pathname}${location.search}${next === 'signup' ? '#crear' : next === 'forgot' ? '#recuperar' : ''}`);
    }
    render();
    form.querySelector('input')?.focus();
}

async function submit(event) {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const email = $('login-email');
    const password = $('login-password');
    form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
    const invalid = (input, text) => { input.setAttribute('aria-invalid', 'true'); input.focus(); say(text, true); };
    if (email && !(email.value.trim() && email.checkValidity())) return invalid(email, tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.'));
    if (demo) return demoSubmit(password, invalid);
    if (mode === 'signup' && $('signup-name').value.trim().length < 2) return invalid($('signup-name'), tr('Escribe tu nombre completo.', 'Enter your full name.'));
    if (mode === 'forgot') return requestLink(email, button);
    if (mode !== 'login' && (password.value.length < 10 || !/[A-Za-zÀ-ÿ]/.test(password.value) || !/[0-9]/.test(password.value))) return invalid(password, passwordHint());
    if (mode === 'login' && !password.value) return invalid(password, tr('Escribe tu contraseña.', 'Enter your password.'));
    if (mode === 'reset' && password.value !== $('login-password-2').value) return invalid($('login-password-2'), tr('Las dos contraseñas no coinciden.', 'The two passwords do not match.'));
    if (mode === 'signup' && !$('signup-terms').checked) return invalid($('signup-terms'), tr('Debes aceptar las condiciones para crear la cuenta.', 'You must accept the terms to create the account.'));
    button.disabled = true;
    say(tr('Un momento…', 'One moment…'));
    try {
        if (mode === 'login') await api('POST', '/api/auth/login', { email: email.value, password: password.value });
        if (mode === 'signup') await api('POST', '/api/auth/register', { name: $('signup-name').value, email: email.value, password: password.value, acceptTerms: true, ref: pendingReferral() ?? undefined, language: document.documentElement.lang === 'en' ? 'en' : 'es' });
        if (mode === 'signup') clearReferral();
        if (mode === 'reset') {
            await api('POST', '/api/auth/reset', { token: params.get('restablecer'), password: password.value });
            switchTo('login');
            say(tr('Listo, tu contraseña cambió. Ya puedes iniciar sesión.', 'Done, your password was changed. You can sign in now.'));
            return;
        }
        password.value = '';
        location.replace(back);
    } catch (error) {
        say(error.message, true);
        button.disabled = false;
        if (error.details?.field === 'password' || error.status === 401) password?.focus();
    }
}

// Correos que en la demostración abren el panel de administración en vez del campus.
const demoStaff = { 'admin@demo.solara': 'admin', 'colaborador@demo.solara': 'editor' };

// DEMOSTRACIÓN: no hay cuentas; nada se guarda ni se envía.
function demoSubmit(password, invalid) {
    if (mode === 'login') {
        if (!password.value) return invalid(password, tr('Escribe tu contraseña.', 'Enter your password.'));
        password.value = '';
        const staff = demoStaff[$('login-email').value.trim().toLowerCase()];
        if (staff) return location.assign(`./admin.html?demo=${staff}`);
        startDemoSession();
        location.replace(back);
        return;
    }
    if (mode === 'forgot') {
        say(tr('La recuperación de contraseña estará disponible cuando se activen las cuentas. No se envió nada.', 'Password recovery will be available once accounts are active. Nothing was sent.'));
        return;
    }
    if (password && password.value.length < 8) return invalid(password, tr('La contraseña debe tener al menos 8 caracteres.', 'The password must be at least 8 characters long.'));
    for (const id of ['login-password', 'login-password-2']) if ($(id)) $(id).value = '';
    say(mode === 'reset'
        ? tr('Elegir una contraseña nueva estará disponible cuando se activen las cuentas. Tu contraseña no se guardó ni se envió.', 'Choosing a new password will be available once accounts are active. Your password was not stored or sent.')
        : tr('Crear cuentas estará disponible cuando se activen. Tu contraseña no se guardó ni se envió.', 'Creating accounts will be available once they are active. Your password was not stored or sent.'));
}

// Pide el enlace para elegir contraseña. El servidor responde lo mismo exista o no la cuenta.
async function requestLink(email, button) {
    button.disabled = true;
    say(tr('Un momento…', 'One moment…'));
    try {
        await api('POST', '/api/auth/forgot', { email: email.value });
        say(tr('Si el correo tiene una cuenta, te enviamos un enlace para elegir una contraseña nueva. Vence en 1 hora.', 'If the email has an account, we sent you a link to choose a new password. It expires in 1 hour.'));
    } catch (error) {
        say(error.message, true);
    } finally {
        button.disabled = false;
    }
}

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
        say(contact
            ? tr(`Escríbenos a ${contact} desde el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.`, `Email us at ${contact} from your account address and we will send you a link to choose a new password.`)
            : tr('Usa el botón «Escríbenos» del pie de página con el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.', 'Use the “Write to us” button in the footer with your account email and we will send you a link to choose a new password.'));
        return;
    }
    if (event.target.closest('#signup-link')) {
        event.preventDefault();
        say(tr('Próximamente: la creación de cuentas estará disponible pronto. Mientras tanto, entra con cualquier correo y contraseña para ver la cuenta de demostración.', 'Coming soon: account creation will be available soon. Meanwhile, sign in with any email and password to see the demo account.'));
        return;
    }
    const soon = event.target.closest('.auth-social-btn');
    if (soon) {
        say(tr(`Próximamente podrás entrar con ${soon.dataset.soon}. Por ahora usa tu correo.`, `Signing in with ${soon.dataset.soon} is coming soon. For now use your email.`));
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

onLanguage(render);
