// Página de acceso.
// Con servidor (desarrollo local y producción): cuentas reales. Iniciar sesión, crear cuenta, pedir un
// enlace con «¿Olvidaste tu contraseña?» (si el entorno puede entregarlo) y elegir la contraseña nueva. La contraseña viaja solo al servidor, que guarda su hash.
// Sin servidor (GitHub Pages): DEMOSTRACIÓN, el formulario no guarda ni envía la contraseña y la
// cuenta de demostración abre el campus.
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

const message = $('login-message');
const show = (text, isError = false) => {
    message.textContent = text;
    message.classList.toggle('is-error', isError);
};

if (!backend) {
    $('demo-login').addEventListener('click', () => {
        startDemoSession();
        location.href = './campus.html';
    });

    $('login-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const email = $('login-email');
        const password = $('login-password');
        const emailOk = email.value.trim() !== '' && email.checkValidity();
        const passwordOk = password.value.length >= 8;
        email.setAttribute('aria-invalid', String(!emailOk));
        password.setAttribute('aria-invalid', String(!passwordOk));
        if (!emailOk) { show(tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.'), true); email.focus(); return; }
        if (!passwordOk) { show(tr('La contraseña debe tener al menos 8 caracteres.', 'The password must be at least 8 characters long.'), true); password.focus(); return; }
        password.value = '';
        show(tr('Las cuentas todavía no están activas, así que no pudimos iniciar tu sesión. Tu contraseña no se guardó ni se envió. Puedes entrar con la cuenta de demostración.', 'Accounts are not active yet, so we could not sign you in. Your password was not stored or sent. You can enter with the demo account.'));
    });

    $('forgot-link').addEventListener('click', (event) => {
        event.preventDefault();
        show(tr('La recuperación de contraseña estará disponible cuando se activen las cuentas.', 'Password recovery will be available once accounts are active.'));
    });
    $('signup-link').addEventListener('click', (event) => {
        event.preventDefault();
        show(tr('La creación de cuentas estará disponible pronto. Mientras tanto puedes ver las clases de muestra sin registrarte.', 'Account creation will be available soon. Meanwhile you can watch the sample lessons without signing up.'));
    });

    onLanguage(() => setTitle(tr('Iniciar sesión', 'Sign in')));
} else {
    // Sin cuenta de demostración ni avisos de «cuentas inactivas».
    for (const selector of ['.checkout-preview-note', '#demo-login', '#demo-staff', '.signup-divider', '.auth-small']) document.querySelector(selector)?.setAttribute('hidden', '');
    $('login-remember')?.closest('label')?.setAttribute('hidden', '');
    const card = document.querySelector('.auth-card');
    const heading = card.querySelector('h1');
    const lead = card.querySelector('.auth-lead');
    const foot = card.querySelector('.auth-foot');
    let form = $('login-form');
    let mode = params.has('restablecer') ? 'reset' : location.hash === '#crear' ? 'signup' : 'login';

    const field = (id, label, attrs) => `<label class="field"><span>${label}</span><input id="${id}" ${attrs}></label>`;
    const passwordHint = tr('Al menos 10 caracteres, con letras y números.', 'At least 10 characters, with letters and numbers.');

    function render() {
        const titles = { login: tr('Iniciar sesión', 'Sign in'), signup: tr('Crear una cuenta', 'Create an account'), reset: tr('Elige una contraseña nueva', 'Choose a new password'), forgot: tr('Recupera tu contraseña', 'Recover your password') };
        heading.textContent = titles[mode];
        heading.removeAttribute('data-en');
        setTitle(titles[mode]);
        lead.textContent = mode === 'forgot' ? tr('Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.', 'Enter your account email and we will send you a link to choose a new password.') : mode === 'signup' ? tr('Con tu cuenta, tus cursos, tu progreso y tus recibos quedan guardados y los ves desde cualquier dispositivo.', 'With an account, your courses, progress and receipts are saved and available on any device.') : mode === 'reset' ? tr('Escribe la contraseña nueva para tu cuenta.', 'Enter the new password for your account.') : tr('Entra a tus cursos, tu progreso y tus compras.', 'Access your courses, your progress and your purchases.');
        lead.removeAttribute('data-en');
        const fresh = document.createElement('form');
        fresh.className = 'auth-form';
        fresh.id = 'login-form';
        fresh.noValidate = true;
        fresh.innerHTML = mode === 'forgot'
            ? field('login-email', tr('Correo electrónico', 'Email'), 'type="email" autocomplete="email" required')
            : mode === 'login'
            ? `${field('login-email', tr('Correo electrónico', 'Email'), 'type="email" autocomplete="username" required')}
               ${field('login-password', tr('Contraseña', 'Password'), 'type="password" autocomplete="current-password" required')}
               <div class="auth-row"><a href="#recuperar" id="forgot-link">${tr('¿Olvidaste tu contraseña?', 'Forgot your password?')}</a></div>`
            : mode === 'signup'
                ? `${field('signup-name', tr('Nombre completo', 'Full name'), 'type="text" autocomplete="name" required minlength="2" maxlength="80"')}
                   ${field('login-email', tr('Correo electrónico', 'Email'), 'type="email" autocomplete="email" required')}
                   ${field('login-password', tr('Contraseña', 'Password'), 'type="password" autocomplete="new-password" required minlength="10" aria-describedby="password-hint"')}
                   <p class="muted auth-small" id="password-hint">${passwordHint}</p>
                   <label class="check-field consent"><input id="signup-terms" type="checkbox" required> <span>${tr('Acepto las condiciones de uso y la política de privacidad.', 'I accept the terms of use and the privacy policy.')}</span></label>`
                : `${field('login-password', tr('Contraseña nueva', 'New password'), 'type="password" autocomplete="new-password" required minlength="10" aria-describedby="password-hint"')}
                   ${field('login-password-2', tr('Repite la contraseña', 'Repeat the password'), 'type="password" autocomplete="new-password" required minlength="10"')}
                   <p class="muted auth-small" id="password-hint">${passwordHint}</p>`;
        fresh.insertAdjacentHTML('beforeend', `<div class="form-message" id="login-message" role="status" aria-live="polite"></div>
            <button class="btn btn-primary" type="submit">${mode === 'forgot' ? tr('Enviar enlace', 'Send link') : mode === 'login' ? tr('Iniciar sesión', 'Sign in') : mode === 'signup' ? tr('Crear cuenta', 'Create account') : tr('Guardar contraseña', 'Save password')}</button>`);
        form.replaceWith(fresh);
        form = fresh;
        form.addEventListener('submit', submit);
        $('forgot-link')?.addEventListener('click', (event) => {
            event.preventDefault();
            if (accountFeatures.passwordRecovery) {
                mode = 'forgot';
                render();
                form.querySelector('input')?.focus();
                return;
            }
            const email = contactInfo.email;
            say(email
                ? tr(`Escríbenos a ${email} desde el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.`, `Email us at ${email} from your account address and we will send you a link to choose a new password.`)
                : tr('Usa el botón «Escríbenos» del pie de página con el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.', 'Use the “Write to us” button in the footer with your account email and we will send you a link to choose a new password.'));
        });
        foot.innerHTML = mode === 'login'
            ? `<span>${tr('¿No tienes cuenta?', 'Don’t have an account?')}</span> <a href="#crear" data-mode="signup">${tr('Crear una cuenta', 'Create an account')}</a>`
            : `<span>${tr('¿Ya tienes cuenta?', 'Already have an account?')}</span> <a href="#entrar" data-mode="login">${tr('Iniciar sesión', 'Sign in')}</a>`;
    }

    function say(text, isError = false) {
        const node = $('login-message');
        node.textContent = text;
        node.classList.toggle('is-error', isError);
    }

    async function submit(event) {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const email = $('login-email');
        const password = $('login-password');
        form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
        const invalid = (input, text) => { input.setAttribute('aria-invalid', 'true'); input.focus(); say(text, true); };
        if (email && !(email.value.trim() && email.checkValidity())) return invalid(email, tr('Escribe un correo con el formato nombre@dominio.com.', 'Enter an email in the format name@domain.com.'));
        if (mode === 'signup' && $('signup-name').value.trim().length < 2) return invalid($('signup-name'), tr('Escribe tu nombre completo.', 'Enter your full name.'));
        if (mode === 'forgot') return requestLink(email, button);
        if (mode !== 'login' && (password.value.length < 10 || !/[A-Za-zÀ-ÿ]/.test(password.value) || !/[0-9]/.test(password.value))) return invalid(password, passwordHint);
        if (mode === 'login' && !password.value) return invalid(password, tr('Escribe tu contraseña.', 'Enter your password.'));
        if (mode === 'reset' && password.value !== $('login-password-2').value) return invalid($('login-password-2'), tr('Las dos contraseñas no coinciden.', 'The two passwords do not match.'));
        if (mode === 'signup' && !$('signup-terms').checked) return invalid($('signup-terms'), tr('Debes aceptar las condiciones para crear la cuenta.', 'You must accept the terms to create the account.'));
        button.disabled = true;
        say(tr('Un momento…', 'One moment…'));
        try {
            if (mode === 'login') await api('POST', '/api/auth/login', { email: email.value, password: password.value });
            if (mode === 'signup') await api('POST', '/api/auth/register', { name: $('signup-name').value, email: email.value, password: password.value, acceptTerms: true, language: document.documentElement.lang === 'en' ? 'en' : 'es' });
            if (mode === 'reset') {
                await api('POST', '/api/auth/reset', { token: params.get('restablecer'), password: password.value });
                history.replaceState(null, '', './login.html');
                mode = 'login';
                render();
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

    foot.addEventListener('click', (event) => {
        const switcher = event.target.closest('[data-mode]');
        if (!switcher) return;
        event.preventDefault();
        mode = switcher.dataset.mode;
        history.replaceState(null, '', `${location.pathname}${location.search}${mode === 'signup' ? '#crear' : ''}`);
        render();
        form.querySelector('input')?.focus();
    });
    onLanguage(render);
}
