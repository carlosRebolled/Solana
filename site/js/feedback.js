// Formulario «Escríbenos»: preguntas que no están en las frecuentes, comentarios, quejas o pedidos
// de ayuda. Se usa en el panel de Ayuda de todas las páginas y en la sección de preguntas de la portada.
// DEMOSTRACIÓN: Solara todavía no tiene un canal para recibir mensajes. Mientras `feedback.endpoint`
// (data.js) sea null, el mensaje se valida y se guarda solo en este navegador, y se avisa que no se
// envió. Con un endpoint real (por ejemplo, un Worker propio) se envía por POST en JSON.
import { account, backend, feedback, mailboxes } from './data.js';
import { FEEDBACK_DRAFT } from './backend.js';

const storeKey = 'solara-demo-feedback';
const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'es');
const tr = (es, en) => (lang() === 'en' ? en : es);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
// Con servidor siempre se envía, aunque el catálogo no se haya podido cargar (de ahí sale el endpoint): si
// no, el formulario pasaría por una demostración y el mensaje se perdería.
const endpoint = () => feedback.endpoint ?? (backend ? '/api/feedback' : null);

const kinds = () => [
    { id: 'pregunta', label: tr('Tengo una pregunta', 'I have a question'), hint: tr('Pregunta lo que no encontraste en las preguntas frecuentes.', 'Ask anything you did not find in the FAQ.'), submit: tr('Enviar pregunta', 'Send question') },
    { id: 'comentario', label: tr('Quiero dejar un comentario', 'I want to leave a comment'), hint: tr('Cuéntanos qué te gustó o qué mejorarías.', 'Tell us what you liked or what you would improve.'), submit: tr('Enviar comentario', 'Send comment') },
    { id: 'queja', label: tr('Quiero presentar una queja', 'I want to make a complaint'), hint: tr('Explica qué pasó y, si aplica, en qué curso o pedido. Lo revisamos con prioridad.', 'Explain what happened and, if relevant, which course or order. We review it first.'), submit: tr('Enviar queja', 'Send complaint') },
    { id: 'ayuda', label: tr('Necesito ayuda', 'I need help'), hint: tr('Describe el problema: qué intentabas hacer y qué viste en la pantalla.', 'Describe the problem: what you were trying to do and what you saw on screen.'), submit: tr('Pedir ayuda', 'Ask for help') }
];
// Tema de las solicitudes sobre datos personales (política de privacidad → «Tus derechos»). El panel →
// Mensajes muestra este valor tal cual.
export const PRIVACY_TOPIC = 'datos personales';
const orgHint = () => tr('Cuéntanos qué tipo de organización es, cuántas personas son y qué les interesa.', 'Tell us the kind of organization, how many people and what interests you.');
// En la demostración el mensaje no sale del navegador: ahí se da el correo, que sí llega.
const privacyHint = () => (endpoint()
    ? tr('Dinos si quieres ver, corregir o borrar tus datos, y pon el correo de tu cuenta. Respondemos en un máximo de cinco días hábiles.', 'Tell us whether you want to see, correct or delete your data, and enter your account email. We answer within five business days at most.')
    : tr(`En esta demostración el mensaje no se envía. Para ver, corregir o borrar tus datos, escribe a ${mailboxes.privacy}. Respondemos en un máximo de cinco días hábiles.`, `In this demo the message is not sent. To see, correct or delete your data, email ${mailboxes.privacy}. We answer within five business days at most.`));
const topics = () => [
    ['', tr('Elige un tema (opcional)', 'Choose a topic (optional)')],
    ['cursos', tr('Cursos y clases', 'Courses and lessons')],
    ['campus', tr('Mi cuenta y campus', 'My account and campus')],
    ['pagos', tr('Pagos y precios', 'Payments and pricing')],
    ['programas', tr('Programas de campo', 'Field programs')],
    ['instituciones', tr('Escuelas e instituciones', 'Schools and institutions')],
    [PRIVACY_TOPIC, tr('Mis datos personales', 'My personal data')],
    ['otro', tr('Otro', 'Other')]
];

// HTML del formulario. `prefix` evita ids repetidos cuando hay más de uno en la página.
export function feedbackForm(prefix, { compact = false } = {}) {
    const list = kinds();
    return `<form class="feedback-form${compact ? ' is-compact' : ''}" data-feedback="${prefix}" novalidate>
        <fieldset class="feedback-kinds">
            <legend>${tr('¿Qué quieres hacer?', 'What would you like to do?')}</legend>
            ${list.map((kind, index) => `<label class="feedback-kind"><input type="radio" name="kind" value="${kind.id}" ${index === 0 ? 'checked' : ''}><span>${esc(kind.label)}</span></label>`).join('')}
        </fieldset>
        <p class="feedback-hint" id="${prefix}-hint" aria-live="polite">${esc(list[0].hint)}</p>
        <div class="feedback-row">
            <label class="feedback-field"><span>${tr('Tema', 'Topic')}</span>
                <select name="topic">${topics().map(([value, label]) => `<option value="${value}">${esc(label)}</option>`).join('')}</select></label>
            <label class="feedback-field feedback-reference" hidden><span>${tr('Curso o pedido (opcional)', 'Course or order (optional)')}</span>
                <input name="reference" type="text" maxlength="80" autocomplete="off" placeholder="${tr('Ej.:', 'E.g.')} ${endpoint() ? 'SOL-20261222-K7M2QX' : 'DEMO-0001'}"></label>
        </div>
        <label class="feedback-field"><span>${tr('Tu mensaje', 'Your message')}</span>
            <textarea name="message" id="${prefix}-message" rows="${compact ? 4 : 5}" maxlength="1000" required aria-describedby="${prefix}-count ${prefix}-message-error" placeholder="${tr('Escribe con tus palabras…', 'Write in your own words…')}"></textarea>
            <small class="feedback-count" id="${prefix}-count">0/1000</small>
            <small class="feedback-error" id="${prefix}-message-error" hidden></small></label>
        <div class="feedback-row">
            <label class="feedback-field"><span>${tr('Nombre (opcional)', 'Name (optional)')}</span><input name="name" type="text" maxlength="60" autocomplete="name" autocapitalize="words" placeholder="${tr('Tu nombre', 'Your name')}"></label>
            <label class="feedback-field"><span>${tr('Correo para responderte', 'Email to reply to you')}</span><input name="email" id="${prefix}-email" type="email" maxlength="120" autocomplete="email" placeholder="${tr('nombre@correo.com', 'name@email.com')}" aria-describedby="${prefix}-email-error">
                <small class="feedback-error" id="${prefix}-email-error" hidden></small></label>
        </div>
        <label class="feedback-check"><input name="anonymous" type="checkbox"> ${tr('Enviar sin correo (no podremos responderte)', 'Send without email (we will not be able to reply)')}</label>
        <div class="feedback-actions">
            <button class="feedback-submit" type="submit">${esc(list[0].submit)}</button>
            <p class="feedback-status" role="status"></p>
        </div>
        <p class="feedback-privacy feedback-mail">${tr('¿Prefieres el correo? Escribe a', 'Prefer email? Write to')} <a href="mailto:${mailboxes.support}">${mailboxes.support}</a>.</p>
        <p class="feedback-privacy">${endpoint()
            ? `${tr('Usamos tus datos solo para responder este mensaje.', 'We use your details only to reply to this message.')} <a href="./privacidad.html">${tr('Política de privacidad', 'Privacy policy')}</a>`
            : tr('Demostración: el mensaje se guarda solo en este navegador y todavía no se envía a Solara.', 'Demo: the message is saved only in this browser and is not sent to Solara yet.')}</p>
    </form>`;
}

function showError(form, field, message) {
    const input = form.elements[field];
    const box = form.querySelector(`#${form.dataset.feedback}-${field}-error`);
    // Con el valor "true": un aria-invalid vacío equivale a que no hay error.
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    box.hidden = !message;
    box.textContent = message ?? '';
}

function validate(form) {
    const message = form.elements.message.value.trim();
    const email = form.elements.email.value.trim();
    const anonymous = form.elements.anonymous.checked;
    const errors = {};
    if (message.length < 10) errors.message = tr('Escribe al menos 10 caracteres para que podamos entenderte.', 'Write at least 10 characters so we can understand you.');
    if (!anonymous && !email) errors.email = tr('Escribe tu correo o marca «Enviar sin correo».', 'Enter your email or tick “Send without email”.');
    else if (!anonymous && !validEmail(email)) errors.email = tr('Revisa el correo: debe verse como nombre@dominio.com.', 'Check the email: it should look like name@domain.com.');
    showError(form, 'message', errors.message);
    showError(form, 'email', errors.email);
    return errors;
}

// También lo usa el formulario de Organizaciones (org-form.js).
export async function deliver(entry) {
    if (endpoint()) {
        // X-Solara: el servidor rechaza los envíos de otros sitios que no llevan esta cabecera.
        const response = await fetch(endpoint(), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Solara': '1' }, body: JSON.stringify(entry) });
        if (!response.ok) throw new Error(String(response.status));
        return 'sent';
    }
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(storeKey)) ?? []; } catch { saved = []; }
    localStorage.setItem(storeKey, JSON.stringify([...saved, entry].slice(-20)));
    return 'demo';
}

// Lo que depende de lo elegido o escrito: la pista, el botón, el campo del pedido, el contador y el correo.
function syncForm(form) {
    const kind = kinds().find((item) => item.id === form.elements.kind.value) ?? kinds()[0];
    const hint = form.elements.topic.value === PRIVACY_TOPIC ? privacyHint() : form.elements.topic.value === 'instituciones' ? orgHint() : kind.hint;
    // Un lector de pantalla lee la pista cada vez que se escribe en ella: solo se toca si es otra.
    const hintBox = form.querySelector('.feedback-hint');
    if (hintBox.textContent !== hint) hintBox.textContent = hint;
    form.querySelector('.feedback-submit').textContent = kind.submit;
    form.querySelector('.feedback-reference').hidden = !['queja', 'ayuda'].includes(kind.id);
    form.querySelector('.feedback-count').textContent = `${form.elements.message.value.length}/1000`;
    form.elements.email.disabled = form.elements.anonymous.checked;
}

// Lo escrito y sin enviar se conserva al pasar a otra página, mientras la pestaña siga abierta: se borra al enviarlo y al cerrar
// sesión. El nombre y el correo no se guardan.
const MESSAGE = ['kind', 'topic', 'reference', 'message'];
const drafts = () => { try { return JSON.parse(sessionStorage.getItem(FEEDBACK_DRAFT)) ?? {}; } catch { return {}; } };
function keepDraft({ dataset: { feedback: id }, elements }) {
    const { [id]: old, ...rest } = drafts();
    const written = elements.message.value.trim() || elements.reference.value.trim();
    const kept = written ? { ...rest, [id]: Object.fromEntries(MESSAGE.map((name) => [name, elements[name].value])) } : rest;
    try {
        if (Object.keys(kept).length) sessionStorage.setItem(FEEDBACK_DRAFT, JSON.stringify(kept)); else sessionStorage.removeItem(FEEDBACK_DRAFT);
    } catch { /* sin almacenamiento dura lo que la página */ }
}

// Dibuja `html` (con un feedbackForm) en `box` sin perder lo que la persona ya escribió ni sus errores: al cambiar de idioma se
// vuelve a dibujar el formulario completo, y al llegar de otra página se retoma lo que quedó sin enviar.
export function drawFeedback(box, html) {
    const before = box.querySelector('form[data-feedback]');
    box.innerHTML = html;
    const form = box.querySelector('form[data-feedback]');
    const kept = before ? null : drafts()[form.dataset.feedback];
    if (!before && !kept) return;
    for (const name of before ? [...MESSAGE, 'name', 'email'] : MESSAGE) form.elements[name].value = before ? before.elements[name].value : kept[name] ?? '';
    if (before) form.elements.anonymous.checked = before.elements.anonymous.checked;
    syncForm(form);
    if (before?.querySelector('[aria-invalid]')) validate(form);
}

// Deja elegido un tema (por ejemplo, desde la política de privacidad).
export function chooseTopic(form, topic) {
    form.elements.topic.value = topic;
    syncForm(form);
}

// Un solo manejador para todos los formularios de la página (también los que se dibujan después).
document.addEventListener('change', (event) => {
    const form = event.target.closest('form[data-feedback]');
    if (!form) return;
    if (['kind', 'topic', 'anonymous'].includes(event.target.name)) syncForm(form);
    if (event.target.name === 'anonymous' && event.target.checked) showError(form, 'email', null);
    keepDraft(form);
});
document.addEventListener('input', (event) => {
    const form = event.target.closest('form[data-feedback]');
    if (!form) return;
    if (event.target.name === 'message') syncForm(form);
    if (event.target.matches('[aria-invalid]')) validate(form);
    keepDraft(form);
});
document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-feedback]');
    if (!form) return;
    event.preventDefault();
    const status = form.querySelector('.feedback-status');
    const errors = validate(form);
    const first = Object.keys(errors)[0];
    if (first) {
        status.textContent = tr('Revisa los campos marcados.', 'Check the highlighted fields.');
        status.dataset.tone = 'error';
        form.elements[first].focus();
        return;
    }
    const data = new FormData(form);
    const entry = {
        kind: data.get('kind'),
        topic: data.get('topic') || null,
        reference: String(data.get('reference') ?? '').trim() || null,
        message: String(data.get('message')).trim(),
        name: String(data.get('name') ?? '').trim() || null,
        email: form.elements.anonymous.checked ? null : String(data.get('email') ?? '').trim(),
        page: location.pathname.split('/').pop() || 'index.html',
        language: lang(),
        at: new Date().toISOString()
    };
    const button = form.querySelector('.feedback-submit');
    button.disabled = true;
    try {
        const result = await deliver(entry);
        form.reset();
        syncForm(form);
        keepDraft(form);
        status.dataset.tone = 'done';
        status.textContent = result === 'demo'
            ? tr('✓ Mensaje listo. Es una demostración: quedó guardado en este navegador y todavía no se envió a Solara.', '✓ Message ready. This is a demo: it was saved in this browser and has not been sent to Solara yet.')
            : entry.email && account.user ? tr('✓ Recibimos tu mensaje. Te responderemos por correo o en el chat de tu campus.', '✓ We received your message. We will reply by email or in your campus chat.')
            : entry.email ? tr('✓ Recibimos tu mensaje. Te responderemos al correo que dejaste.', '✓ We received your message. We will reply to the email you left.')
            : tr('✓ Recibimos tu mensaje. Como no dejaste correo, no podremos responderte.', '✓ We received your message. Since you left no email, we will not be able to reply.');
    } catch {
        status.dataset.tone = 'error';
        status.textContent = tr('No se pudo enviar. Inténtalo de nuevo en unos minutos.', 'It could not be sent. Please try again in a few minutes.');
    } finally {
        button.disabled = false;
    }
});
