// Formulario propio de «Organizaciones», de a una pregunta por pantalla (steps.js): qué tipo es, cuántas personas, qué les interesa, a
// quién responder y algo más. Llega al panel → Mensajes como los demás de «Escríbenos», con el tema «instituciones» y cada dato en su
// renglón. Los campos están en organizaciones.html.
import { account, mailboxes } from './data.js';
import { deliver, readDraft, writeDraft } from './feedback.js';
import { checkOnLeave, working } from './feel.js';
import { closeDone, focusDone, point, showDone, stepForm, summary } from './steps.js';

const form = document.getElementById('org-form');
const tr = (es, en) => (document.documentElement.lang === 'en' ? en : es);
const box = (id) => document.getElementById(id);
const value = (name) => form.elements[name].value.trim();
const chosen = (name) => [...form.querySelectorAll(`[name="${name}"]:checked`)];
// Solo el nombre de la respuesta: «Próximamente» se ve en la tarjeta, pero no va en el mensaje.
const chosenText = (name) => chosen(name).map((input) => input.closest('label').querySelector('[data-answer]').textContent.trim());

const CHECKS = {
    kind: () => (chosen('kind').length ? '' : tr('Elige el tipo de organización.', 'Choose the kind of organization.')),
    people: () => (chosen('people').length ? '' : tr('Elige cuántas personas son, aunque sea aproximado.', 'Choose how many people, even if it’s a rough number.')),
    interest: () => (chosen('interest').length ? '' : tr('Marca al menos una opción.', 'Tick at least one option.')),
    name: () => (value('name').length >= 2 ? '' : tr('Escribe tu nombre.', 'Enter your name.')),
    email: () => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value('email')) ? '' : tr('Escribe un correo como nombre@dominio.com.', 'Enter an email like name@domain.com.'))
};
// El error va en el campo o, en las preguntas con tarjetas, en la pregunta entera.
const holder = (name) => box(`org-${name}`) ?? form.elements[name];
const marked = (name) => Boolean(CHECKS[name]) && holder(name).hasAttribute('aria-invalid');

function showError(name, message) {
    if (message) holder(name).setAttribute('aria-invalid', 'true'); else holder(name).removeAttribute('aria-invalid');
    box(`org-${name}-error`).textContent = message;
}
// Revisa las preguntas de `where` (una pantalla o todo) y devuelve el primer campo con error.
function check(where = form) {
    const names = Object.keys(CHECKS).filter((name) => where.contains(holder(name)));
    for (const name of names) showError(name, CHECKS[name]());
    const first = names.find(marked);
    return first ? form.querySelector(`[name="${first}"]`) : null;
}

// Lo que lee el equipo: un dato por renglón, en el idioma de quien escribe.
export function orgMessage({ kind, people, interests, organization, note }) {
    return [`${tr('Tipo de organización', 'Kind of organization')}: ${kind}`, `${tr('Personas', 'People')}: ${people}`, `${tr('Les interesa', 'Interested in')}: ${interests.join(', ')}`,
        organization && `${tr('Organización', 'Organization')}: ${organization}`, note && `\n${note}`].filter(Boolean).join('\n');
}

// Lo respondido, en el idioma de ahora. Con `change`, cada renglón lleva «Cambiar».
function answers({ change = false } = {}) {
    const step = (index) => (change ? index : undefined);
    return [
        [tr('Tipo de organización', 'Kind of organization'), chosenText('kind')[0], step(0)], [tr('Personas', 'People'), chosenText('people')[0], step(1)],
        [tr('Les interesa', 'Interested in'), chosenText('interest').join(', '), step(2)], [tr('Respondemos a', 'We reply to'), `${value('name')}\n${value('email')}`, step(3)],
        [tr('Organización', 'Organization'), value('organization'), step(3)], ...(change ? [] : [[tr('Tu nota', 'Your note'), value('note')]])
    ];
}

// Lo respondido y sin enviar se retoma mientras la pestaña siga abierta, como en «Escríbenos». El nombre y el correo no se guardan.
const DRAFT = 'org';
function keepDraft() {
    const kept = { kind: value('kind'), people: value('people'), interest: chosen('interest').map((input) => input.value), organization: value('organization'), note: value('note') };
    writeDraft(DRAFT, Object.values(kept).some((entry) => entry.length) && kept);
}
function fill(kept = {}) {
    for (const name of ['kind', 'people', 'organization', 'note']) form.elements[name].value = kept[name] ?? '';
    for (const input of form.elements.interest) input.checked = kept.interest?.includes(input.value) ?? false;
    // Con la sesión abierta, su nombre y su correo ya vienen puestos; se pueden cambiar.
    form.elements.name.value = account.user?.name ?? '';
    form.elements.email.value = account.user?.email ?? '';
}

let sent = null; // al enviarlo, qué pasó: 'demo' o 'sent'
function showSent() {
    const demo = sent === 'demo';
    showDone(form, {
        demo, rows: answers(),
        title: demo ? tr('Mensaje guardado, sin enviar', 'Message saved, not sent') : tr('Recibimos tu mensaje', 'We received your message'),
        text: demo ? `${tr('Es una demostración: quedó guardado en este navegador y no se envió a Solara. Para escribirnos de verdad, usa', 'This is a demo: it was saved in this browser and was not sent to Solara. To really reach us, email')} ${mailboxes.support}.`
            : account.user ? tr('Te responderemos por correo o en el chat de tu campus.', 'We’ll reply by email or in your campus chat.')
            : tr('Te responderemos al correo que dejaste.', 'We’ll reply to the email you left.')
    });
}

if (form) {
    const button = form.querySelector('[type="submit"]');
    const status = box('org-status');
    const fail = (on) => { status.dataset.tone = 'error'; status.textContent = on ? tr('No se pudo enviar. Lo que respondiste sigue aquí: inténtalo de nuevo en unos minutos o escríbenos por correo.', 'It could not be sent. Your answers are still here: try again in a few minutes or email us.') : ''; };
    const kept = readDraft(DRAFT);
    fill(kept);
    // Se retoma en la primera pregunta sin responder; el nombre y el correo siempre se confirman.
    const start = kept ? ['kind', 'people', 'interest'].findIndex((name) => !chosen(name).length) : 0;
    const flow = stepForm(form, { check, submit: button, start: start < 0 ? 3 : start, onStep: (step, index) => { if (index === 4) box('org-review').innerHTML = summary(answers({ change: true })); } });
    checkOnLeave(form, ({ name }) => CHECKS[name]?.() ?? '', ({ name }, text) => showError(name, text));

    // Otro mensaje: el formulario vuelve vacío a la primera pregunta.
    function startAgain(options) {
        closeDone(form);
        sent = null;
        form.reset();
        fill();
        flow.go(0, options);
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (button.disabled) return;
        fail(false);
        const wrong = check();
        if (wrong) { flow.show(wrong); point(wrong); return; }
        const ready = working(button, tr('Enviando…', 'Sending…'));
        try {
            sent = await deliver({
                kind: 'pregunta', topic: 'instituciones', reference: null, name: value('name'), email: value('email'),
                message: orgMessage({ kind: chosenText('kind')[0], people: chosenText('people')[0], interests: chosenText('interest'), organization: value('organization'), note: value('note') }),
                page: 'organizaciones.html', language: tr('es', 'en'), at: new Date().toISOString()
            });
            writeDraft(DRAFT, null);
            showSent();
            focusDone(form);
        } catch {
            fail(true);
        } finally {
            ready();
            button.textContent = tr('Enviar', 'Send'); // por si el idioma cambió mientras se enviaba
        }
    });
    // Un campo marcado se vuelve a revisar mientras se corrige.
    const changed = ({ target }) => { if (marked(target.name)) showError(target.name, CHECKS[target.name]()); keepDraft(); };
    form.addEventListener('input', changed);
    form.addEventListener('change', changed);
    form.parentElement.addEventListener('click', ({ target }) => {
        if (target.closest('[data-step-again]')) startAgain();
    });
    // Los enlaces al formulario: si ya se envió uno, empieza otro. «Preguntar por las becas» llega con esa respuesta ya marcada.
    document.addEventListener('click', ({ target }) => {
        const link = target.closest('a[href$="#org-form"]');
        if (!link) return;
        if (sent) startAgain({ focus: false });
        const interest = link.dataset.orgInterest;
        if (!interest) return;
        form.querySelector(`[name="interest"][value="${interest}"]`).checked = true;
        if (marked('interest')) showError('interest', '');
        flow.draw();
        keepDraft();
    });
    document.addEventListener('solara:language', () => {
        for (const name of Object.keys(CHECKS)) if (marked(name)) showError(name, CHECKS[name]());
        if (status.textContent) fail(true);
        if (button.matches('.is-working')) button.textContent = tr('Enviando…', 'Sending…');
        flow.draw();
        if (sent) showSent();
    });
}
