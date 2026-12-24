// Formulario propio de «Organizaciones»: qué tipo es, cuántas personas y qué les interesa. Llega al panel → Mensajes como los demás
// de «Escríbenos», con el tema «instituciones» y cada dato en su renglón. Los campos están en organizaciones.html.
import { account } from './data.js';
import { deliver } from './feedback.js';

const form = document.getElementById('org-form');
const tr = (es, en) => (document.documentElement.lang === 'en' ? en : es);
const box = (id) => document.getElementById(id);
const value = (name) => form.elements[name].value.trim();
const chosen = () => [...form.querySelectorAll('[name="interest"]:checked')];
const optionText = (name) => form.elements[name].selectedOptions[0].textContent.trim();

const CHECKS = [
    ['kind', () => value('kind'), () => tr('Elige el tipo de organización.', 'Choose the kind of organization.')],
    ['people', () => value('people'), () => tr('Elige cuántas personas son, aunque sea aproximado.', 'Choose how many people, even if it’s a rough number.')],
    ['interest', () => chosen().length, () => tr('Marca al menos una opción.', 'Tick at least one option.')],
    ['name', () => value('name').length >= 2, () => tr('Escribe tu nombre.', 'Enter your name.')],
    ['email', () => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value('email')), () => tr('Escribe un correo como nombre@dominio.com.', 'Enter an email like name@domain.com.')]
];
const firstOf = (name) => (name === 'interest' ? form.querySelector('[name="interest"]') : form.elements[name]);

function showError(name, message) {
    const target = name === 'interest' ? box('org-interests') : form.elements[name];
    if (message) target.setAttribute('aria-invalid', 'true'); else target.removeAttribute('aria-invalid');
    box(`org-${name}-error`).textContent = message;
}
function check() {
    const failed = CHECKS.filter(([, valid]) => !valid());
    for (const [name, valid, text] of CHECKS) showError(name, valid() ? '' : text());
    return failed[0]?.[0];
}

// Lo que lee el equipo: un dato por renglón, en el idioma de quien escribe.
export function orgMessage({ kind, people, interests, organization, note }) {
    return [`${tr('Tipo de organización', 'Kind of organization')}: ${kind}`, `${tr('Personas', 'People')}: ${people}`, `${tr('Les interesa', 'Interested in')}: ${interests.join(', ')}`,
        organization && `${tr('Organización', 'Organization')}: ${organization}`, note && `\n${note}`].filter(Boolean).join('\n');
}

let answer = null; // lo último que se dijo, para repetirlo en el otro idioma
function say(tone, text) {
    answer = text;
    const status = box('org-status');
    if (tone) status.dataset.tone = tone; else delete status.dataset.tone;
    status.textContent = text?.() ?? '';
}

form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const failed = check();
    if (failed) { say('error', () => tr('Revisa los campos marcados.', 'Check the highlighted fields.')); firstOf(failed).focus(); return; }
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    try {
        const result = await deliver({
            kind: 'pregunta', topic: 'instituciones', reference: null, name: value('name'), email: value('email'),
            message: orgMessage({ kind: optionText('kind'), people: optionText('people'), interests: chosen().map((input) => input.parentElement.textContent.trim()), organization: value('organization'), note: value('note') }),
            page: 'organizaciones.html', language: tr('es', 'en'), at: new Date().toISOString()
        });
        const again = Boolean(account.user);
        form.reset();
        say('done', result === 'demo'
            ? () => tr('Es una demostración: quedó guardado en este navegador y no se envió a Solara. Para escribirnos de verdad, usa el correo.', 'This is a demo: it was saved in this browser and was not sent to Solara. To really reach us, use the email.')
            : again ? () => tr('Recibimos tu mensaje. Te responderemos por correo o en el chat de tu campus.', 'We received your message. We’ll reply by email or in your campus chat.')
            : () => tr('Recibimos tu mensaje. Te responderemos al correo que dejaste.', 'We received your message. We’ll reply to the email you left.'));
        box('org-status').focus();
    } catch {
        say('error', () => tr('No se pudo enviar. Inténtalo de nuevo en unos minutos o escríbenos por correo.', 'It could not be sent. Try again in a few minutes or email us.'));
    } finally {
        button.disabled = false;
    }
});
// Un campo marcado se vuelve a revisar mientras se corrige.
const recheck = ({ target }) => { if (form.querySelector(target.name === 'interest' ? '#org-interests[aria-invalid]' : `[name="${target.name}"][aria-invalid]`)) { const [name, valid, text] = CHECKS.find(([id]) => id === target.name); showError(name, valid() ? '' : text()); } };
form?.addEventListener('input', recheck);
form?.addEventListener('change', recheck);
if (form) document.addEventListener('solara:language', () => {
    if (form.querySelector('[aria-invalid]')) check();
    if (answer) box('org-status').textContent = answer();
});
