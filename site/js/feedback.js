// Formulario «Escríbenos»: preguntas que no están en las frecuentes, comentarios, quejas o pedidos
// de ayuda. Se usa en el panel de Ayuda de todas las páginas y en la sección de preguntas de la portada.
// Son tres pantallas de una pregunta (steps.js): qué quieres hacer, el mensaje y cómo responderte.
// DEMOSTRACIÓN: Solara todavía no tiene un canal para recibir mensajes. Mientras `feedback.endpoint`
// (data.js) sea null, el mensaje se valida y se guarda solo en este navegador, y se avisa que no se
// envió. Con un endpoint real (por ejemplo, un Worker propio) se envía por POST en JSON.
import { account, backend, feedback, mailboxes } from './data.js';
import { FEEDBACK_DRAFT } from './backend.js';
import { checkOnLeave, working } from './feel.js';
import { closeDone, focusDone, point, showDone, stepForm, summary } from './steps.js';

const storeKey = 'solara-demo-feedback';
const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'es');
const tr = (es, en) => (lang() === 'en' ? en : es);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
// Con servidor siempre se envía, aunque el catálogo no se haya podido cargar (de ahí sale el endpoint): si
// no, el formulario pasaría por una demostración y el mensaje se perdería.
const endpoint = () => feedback.endpoint ?? (backend ? '/api/feedback' : null);

const ICONS = {
    pregunta: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>',
    comentario: '<path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-8L6.5 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z"/><path d="M8 9h8M8 12.5h5"/>',
    queja: '<path d="M12 4 21 19.5H3Z"/><path d="M12 10v4M12 16.8h.01"/>',
    ayuda: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="m5.6 5.6 3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9"/>'
};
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
    ['cursos', tr('Cursos y clases', 'Courses and lessons')],
    ['campus', tr('Mi cuenta y campus', 'My account and campus')],
    ['pagos', tr('Pagos y precios', 'Payments and pricing')],
    ['programas', tr('Programas de campo', 'Field programs')],
    ['instituciones', tr('Escuelas e instituciones', 'Schools and institutions')],
    [PRIVACY_TOPIC, tr('Mis datos personales', 'My personal data')],
    ['otro', tr('Otro', 'Other')]
];

// HTML del formulario. `prefix` evita ids repetidos cuando hay más de uno en la página.
export function feedbackForm(prefix) {
    const list = kinds();
    return `<form class="feedback-form" data-feedback="${prefix}" novalidate>
        <fieldset class="st-step feedback-kinds" data-step data-auto role="radiogroup">
            <legend>${tr('¿Qué quieres hacer?', 'What would you like to do?')}</legend>
            <div class="st-cards">${list.map((kind, index) => `<label class="st-card feedback-kind"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[kind.id]}</svg><span>${esc(kind.label)}</span><input type="radio" name="kind" value="${kind.id}" ${index === 0 ? 'checked' : ''}></label>`).join('')}</div>
        </fieldset>
        <fieldset class="st-step" data-step>
            <legend>${tr('Cuéntanos con tus palabras', 'Tell us in your own words')}</legend>
            <p class="st-help feedback-hint" id="${prefix}-hint" aria-live="polite">${esc(list[0].hint)}</p>
            <div class="feedback-fields">
                <div class="feedback-topics" role="radiogroup" aria-labelledby="${prefix}-topic"><span id="${prefix}-topic">${tr('Tema (opcional)', 'Topic (optional)')}</span>
                    <div class="st-chips">${topics().map(([value, label]) => `<label class="st-chip"><input type="radio" name="topic" value="${value}"><span>${esc(label)}</span></label>`).join('')}</div>
                    <a class="feedback-org" href="./organizaciones.html#org-form" hidden>${tr('También hay un cuestionario corto para organizaciones', 'There is also a short questionnaire for organizations')}</a></div>
                <label class="feedback-field"><span>${tr('Tu mensaje', 'Your message')}</span>
                    <textarea name="message" id="${prefix}-message" rows="5" maxlength="1000" required aria-describedby="${prefix}-count ${prefix}-message-error" placeholder="${tr('Escribe con tus palabras…', 'Write in your own words…')}"></textarea>
                    <small class="feedback-count" id="${prefix}-count">0/1000</small>
                    <small class="feedback-error" id="${prefix}-message-error" hidden></small></label>
                <label class="feedback-field feedback-reference" hidden><span>${tr('Curso o pedido (opcional)', 'Course or order (optional)')}</span>
                    <input name="reference" type="text" maxlength="80" autocomplete="off" spellcheck="false" enterkeyhint="next" placeholder="${tr('Ej.:', 'E.g.')} ${endpoint() ? 'SOL-20261222-K7M2QX' : 'DEMO-0001'}"></label>
            </div>
        </fieldset>
        <fieldset class="st-step" data-step>
            <legend>${tr('¿Cómo te respondemos?', 'How should we reply?')}</legend>
            <div class="feedback-fields">
                <label class="feedback-field"><span>${tr('Correo para responderte', 'Email to reply to you')}</span><input name="email" id="${prefix}-email" type="email" inputmode="email" maxlength="120" autocomplete="email" autocapitalize="none" spellcheck="false" enterkeyhint="send" placeholder="${tr('nombre@correo.com', 'name@email.com')}" aria-describedby="${prefix}-email-error">
                    <small class="feedback-error" id="${prefix}-email-error" hidden></small></label>
                <label class="feedback-check"><input name="anonymous" type="checkbox"> ${tr('Enviar sin correo (no podremos responderte)', 'Send without email (we will not be able to reply)')}</label>
                <label class="feedback-field"><span>${tr('Nombre (opcional)', 'Name (optional)')}</span><input name="name" type="text" maxlength="60" autocomplete="name" autocapitalize="words" enterkeyhint="send" placeholder="${tr('Tu nombre', 'Your name')}"></label>
                <div class="feedback-review"></div>
                <p class="feedback-privacy">${endpoint()
                    ? `${tr('Usamos tus datos solo para responder este mensaje.', 'We use your details only to reply to this message.')} <a href="./privacidad.html">${tr('Política de privacidad', 'Privacy policy')}</a>`
                    : tr('Demostración: el mensaje se guarda solo en este navegador y todavía no se envía a Solara.', 'Demo: the message is saved only in this browser and is not sent to Solara yet.')}</p>
            </div>
        </fieldset>
        <button class="d-btn is-primary feedback-submit" type="submit">${esc(list[0].submit)}</button>
        <p class="feedback-status" role="status"></p>
        <p class="feedback-privacy feedback-mail">${tr('¿Prefieres el correo? Escribe a', 'Prefer email? Write to')} <a href="mailto:${mailboxes.support}">${mailboxes.support}</a>.</p>
    </form>`;
}

function showError(form, field, message) {
    const input = form.elements[field];
    const box = form.querySelector(`#${form.dataset.feedback}-${field}-error`);
    // Con el valor "true": un aria-invalid vacío equivale a que no hay error.
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    box.hidden = !message;
    box.textContent = message;
}

const CHECKED = ['message', 'email'];
// El texto del error de un campo, o '' si está bien.
function problem({ name, value, form }) {
    const text = value.trim();
    if (name === 'message' && text.length < 10) return tr('Escribe al menos 10 caracteres para que podamos entenderte.', 'Write at least 10 characters so we can understand you.');
    if (name !== 'email' || form.elements.anonymous.checked) return '';
    if (!text) return tr('Escribe tu correo o marca «Enviar sin correo».', 'Enter your email or tick “Send without email”.');
    return validEmail(text) ? '' : tr('Revisa el correo: debe verse como nombre@dominio.com.', 'Check the email: it should look like name@domain.com.');
}
// Revisa los campos de `where` (una pantalla o todo el formulario) y devuelve el primero con error.
function validate(form, where = form) {
    const inputs = CHECKED.map((name) => form.elements[name]).filter((input) => where.contains(input));
    for (const input of inputs) showError(form, input.name, problem(input));
    return inputs.find((input) => input.getAttribute('aria-invalid')) ?? null;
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
    const topic = form.elements.topic.value;
    const hint = topic === PRIVACY_TOPIC ? privacyHint() : topic === 'instituciones' ? orgHint() : kind.hint;
    // Un lector de pantalla lee la pista cada vez que se escribe en ella: solo se toca si es otra.
    const hintBox = form.querySelector('.feedback-hint');
    if (hintBox.textContent !== hint) hintBox.textContent = hint;
    form.querySelector('.feedback-org').hidden = topic !== 'instituciones' || Boolean(document.getElementById('org-form'));
    const button = form.querySelector('.feedback-submit');
    if (!button.matches('.is-working')) button.textContent = kind.submit;
    // El pedido solo se pregunta en una queja o un pedido de ayuda; si ya está escrito sigue a la vista, porque también se envía.
    form.querySelector('.feedback-reference').hidden = !['queja', 'ayuda'].includes(kind.id) && !form.elements.reference.value.trim();
    form.querySelector('.feedback-count').textContent = `${form.elements.message.value.length}/1000`;
    form.elements.email.disabled = form.elements.anonymous.checked;
}

// Lo respondido, en el idioma de ahora. Con `change`, cada renglón de las otras pantallas lleva «Cambiar».
function answers({ elements }, { change = false } = {}) {
    const step = (index) => (change ? index : undefined);
    return [
        [tr('Tipo de mensaje', 'Type of message'), kinds().find((kind) => kind.id === elements.kind.value)?.label, step(0)],
        [tr('Tema', 'Topic'), topics().find(([id]) => id === elements.topic.value)?.[1], step(1)],
        [tr('Tu mensaje', 'Your message'), elements.message.value.trim(), step(1)],
        [tr('Curso o pedido', 'Course or order'), elements.reference.value.trim(), step(1)],
        ...(change ? [] : [[tr('Respondemos a', 'We reply to'), elements.anonymous.checked ? '' : elements.email.value.trim()], [tr('Nombre', 'Name'), elements.name.value.trim()]])
    ];
}

// Lo escrito y sin enviar se conserva al pasar a otra página, mientras la pestaña siga abierta: se borra al enviarlo y al cerrar
// sesión. El nombre y el correo no se guardan.
const MESSAGE = ['kind', 'topic', 'reference', 'message'];
const drafts = () => { try { return JSON.parse(sessionStorage.getItem(FEEDBACK_DRAFT)) ?? {}; } catch { return {}; } };
export const readDraft = (id) => drafts()[id];
export function writeDraft(id, values) {
    const { [id]: old, ...rest } = drafts();
    const kept = values ? { ...rest, [id]: values } : rest;
    try {
        if (Object.keys(kept).length) sessionStorage.setItem(FEEDBACK_DRAFT, JSON.stringify(kept)); else sessionStorage.removeItem(FEEDBACK_DRAFT);
    } catch { /* sin almacenamiento dura lo que la página */ }
}
function keepDraft({ dataset, elements }) {
    const written = elements.message.value.trim() || elements.reference.value.trim();
    writeDraft(dataset.feedback, written && Object.fromEntries(MESSAGE.map((name) => [name, elements[name].value])));
}

// Por formulario: sus pantallas (`flow`), qué pasó al enviarlo (`sent`: 'demo' o 'sent'), si falló (`failed`) y, mientras se envía, cómo
// dejar el botón como estaba (`sending`). Al cambiar de idioma se vuelve a dibujar con todo esto.
const live = new Map();
const showSending = (form) => { live.get(form.dataset.feedback).sending = working(form.querySelector('.feedback-submit'), tr('Enviando…', 'Sending…')); };
function showFailed(form) {
    const status = form.querySelector('.feedback-status');
    status.dataset.tone = 'error';
    status.textContent = tr('No se pudo enviar. Lo que escribiste sigue aquí: inténtalo de nuevo en unos minutos.', 'It could not be sent. What you wrote is still here: please try again in a few minutes.');
}

function showSent(form) {
    const demo = live.get(form.dataset.feedback).sent === 'demo';
    showDone(form, {
        demo, rows: answers(form),
        title: demo ? tr('Mensaje guardado, sin enviar', 'Message saved, not sent') : tr('Recibimos tu mensaje', 'We received your message'),
        text: demo ? `${tr('Es una demostración: quedó guardado en este navegador y todavía no se envió a Solara. Para escribirnos de verdad, usa', 'This is a demo: it was saved in this browser and has not been sent to Solara yet. To really reach us, email')} ${mailboxes.support}.`
            : form.elements.anonymous.checked ? tr('Como no dejaste correo, no podremos responderte.', 'Since you left no email, we will not be able to reply.')
            : account.user ? tr('Te responderemos por correo o en el chat de tu campus.', 'We will reply by email or in your campus chat.')
            : tr('Te responderemos al correo que dejaste.', 'We will reply to the email you left.')
    });
}
// Otro mensaje: el formulario vuelve vacío a la primera pregunta.
function startAgain(form) {
    const state = live.get(form.dataset.feedback);
    state.sent = null;
    closeDone(form);
    form.reset();
    offerAccount(form);
    syncForm(form);
    state.flow.go(0);
}
// Con la sesión abierta, su nombre y su correo ya vienen puestos; se pueden cambiar.
function offerAccount({ elements }) {
    elements.name.value = account.user?.name ?? '';
    elements.email.value = account.user?.email ?? '';
}

// Dibuja `html` (con un feedbackForm) en `box` sin perder lo que la persona ya escribió, sus errores ni en qué pregunta iba: al
// cambiar de idioma se vuelve a dibujar el formulario completo, y al llegar de otra página se retoma lo que quedó sin enviar.
export function drawFeedback(box, html) {
    const before = box.querySelector('form[data-feedback]');
    box.innerHTML = html;
    const form = box.querySelector('form[data-feedback]');
    const id = form.dataset.feedback;
    const was = before && live.get(id);
    const kept = before ? null : readDraft(id);
    if (!before) offerAccount(form);
    if (before || kept) for (const name of before ? [...MESSAGE, 'name', 'email'] : MESSAGE) form.elements[name].value = before ? before.elements[name].value : kept[name] ?? '';
    if (before) form.elements.anonymous.checked = before.elements.anonymous.checked;
    syncForm(form);
    const flow = stepForm(form, {
        submit: form.querySelector('.feedback-submit'), start: was ? was.flow.at() : kept ? 1 : 0, check: (step) => validate(form, step),
        onStep: (step, index) => { if (index === 2) form.querySelector('.feedback-review').innerHTML = summary(answers(form, { change: true })); }
    });
    checkOnLeave(form, (input) => (CHECKED.includes(input.name) ? problem(input) : ''), (input, text) => showError(form, input.name, text));
    live.set(id, { ...was, flow });
    for (const input of before?.querySelectorAll('[aria-invalid]') ?? []) showError(form, input.name, problem(form.elements[input.name]));
    if (was?.sending) showSending(form);
    if (was?.failed) showFailed(form);
    if (was?.sent) showSent(form);
}

// Deja elegido un tema (por ejemplo, desde la política de privacidad) y abre donde se escribe el mensaje.
export function chooseTopic(form, topic) {
    if (live.get(form.dataset.feedback).sent) startAgain(form);
    form.elements.topic.value = topic;
    syncForm(form);
    live.get(form.dataset.feedback).flow.go(1, { focus: false });
}

// Un solo manejador para todos los formularios de la página (también los que se dibujan después).
document.addEventListener('change', (event) => {
    const form = event.target.closest('form[data-feedback]');
    if (!form) return;
    if (['kind', 'topic', 'anonymous'].includes(event.target.name)) syncForm(form);
    if (event.target.name === 'anonymous') {
        if (event.target.checked) showError(form, 'email', '');
        // El nombre de la cuenta lo pusimos nosotros: sin correo, se quita.
        const { name } = form.elements;
        if (event.target.checked && name.value === account.user?.name) name.value = '';
    }
    keepDraft(form);
});
document.addEventListener('input', (event) => {
    const form = event.target.closest('form[data-feedback]');
    if (!form) return;
    if (event.target.name === 'message') syncForm(form);
    if (event.target.matches('[aria-invalid]')) showError(form, event.target.name, problem(event.target));
    keepDraft(form);
});
document.addEventListener('click', ({ target }) => {
    const form = target.closest('[data-step-again]')?.closest('.st-done').previousElementSibling;
    if (form?.matches('form[data-feedback]')) startAgain(form);
});
document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-feedback]');
    if (!form) return;
    event.preventDefault();
    const id = form.dataset.feedback;
    if (live.get(id).sending) return;
    live.get(id).failed = false;
    form.querySelector('.feedback-status').textContent = '';
    const wrong = validate(form);
    if (wrong) { live.get(id).flow.show(wrong); point(wrong); return; }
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
    showSending(form);
    let result = null;
    try { result = await deliver(entry); } catch { /* se avisa abajo */ }
    live.get(id).sending();
    // Si mientras tanto se cambió de idioma, el formulario es otro: el mismo, dibujado de nuevo.
    const now = document.querySelector(`form[data-feedback="${id}"]`);
    Object.assign(live.get(id), { sending: null, sent: result, failed: !result });
    syncForm(now);
    if (!result) { showFailed(now); return; }
    writeDraft(id, null);
    showSent(now);
    focusDone(now);
});
