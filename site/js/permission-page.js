// El permiso de la madre, el padre o el tutor de una persona de 16 o 17 años (permission.html#<enlace>). Se abre desde el correo, sin
// cuenta: se lee, se firma escribiendo el nombre, y con el mismo enlace se ve o se retira después. Sin servidor es un ejemplo.
import { backend, api } from './backend.js';
import { $, tr, esc, lang, onLanguage } from './ui.js';
import { working } from './feel.js';
import { formErrors, formMessage, clearCorrected } from './field-error.js';
import { CONSENT_VERSION, RELATIONS, consentPlain, consentText } from './consent-text.js';

const root = $('permission');
const token = location.hash.slice(1);
const SAMPLE = { state: 'sent', person: 'Mia Solano', get organization() { return tr('Campamento Los Robles', 'Los Robles Camp'); }, guardian: 'Rosa Solano', version: CONSENT_VERSION };
let consent = null;
let failure = null; // lo que dijo el servidor si el enlace no sirve
let asking = false; // confirmando que no da o que retira el permiso

const day = (value) => new Intl.DateTimeFormat(lang() === 'en' ? 'en-US' : 'es-CR', { dateStyle: 'long' }).format(new Date(value));
const lines = (text) => esc(text).replace(/\n/g, '<br>');

async function load() {
    if (!backend) consent = SAMPLE;
    else if (!token) failure = tr('Abre el permiso desde el enlace que te llegó por correo.', 'Open the permission from the link you received by email.');
    else try { ({ consent } = await api('GET', `/api/consents/${encodeURIComponent(token)}`)); } catch (error) { failure = error.message; }
    render();
}

const STATES = {
    signed: () => ['is-good', tr('Gracias, tu permiso está firmado', 'Thank you, your permission is signed'), tr('Solara lo revisa antes de activar la cuenta. No tienes que hacer nada más.', 'Solara reviews it before activating the account. There is nothing else you need to do.')],
    approved: () => ['is-good', tr('Tu permiso está activo', 'Your permission is active'), tr('Solara lo aprobó y la cuenta ya puede usarse.', 'Solara approved it and the account can be used.')],
    rejected: () => ['is-bad', tr('Este permiso no está activo', 'This permission is not active'), tr('Solara no pudo aprobarlo. Si hace falta otro, te llegará un enlace nuevo.', 'Solara couldn’t approve it. If a new one is needed, you’ll receive a new link.')],
    declined: () => ['is-bad', tr('No diste tu permiso', 'You didn’t give permission'), tr('La cuenta sigue en espera y no puede usar los cursos. Si cambias de opinión, pídele que te lo envíe otra vez.', 'The account is still waiting and can’t use the courses. If you change your mind, ask them to send it to you again.')],
    revoked: () => ['is-bad', tr('Retiraste tu permiso', 'You withdrew your permission'), tr('La cuenta y los cursos ya están en pausa. Si cambias de opinión, pídele que te envíe otro permiso.', 'The account and courses are already paused. If you change your mind, ask them to send you a new permission.')],
    expired: () => ['is-bad', tr('Este enlace venció', 'This link has expired'), tr(`Pídele a ${esc(consent.person)} que te lo envíe otra vez desde su campus.`, `Ask ${esc(consent.person)} to send it to you again from their campus.`)],
    grown: () => ['is-good', tr('Este permiso ya no hace falta', 'This permission is no longer needed'), tr(`${esc(consent.person)} ya cumplió 18 años.`, `${esc(consent.person)} has turned 18.`)]
};

const facts = () => `<dl class="verify-facts"><div><dt>${tr('Para', 'For')}</dt><dd>${esc(consent.person)}</dd></div><div><dt>${tr('Organización', 'Organization')}</dt><dd>${esc(consent.organization)}</dd></div>
    ${consent.signedAt ? `<div><dt>${tr('Firmado por', 'Signed by')}</dt><dd>${esc(consent.signedName)} (${tr(...RELATIONS[consent.relation]).toLowerCase()})</dd></div><div><dt>${tr('Fecha', 'Date')}</dt><dd>${day(consent.signedAt)}</dd></div>` : ''}</dl>`;
const terms = () => `<div class="permission-text">${consentText({ person: consent.person, organization: consent.organization, language: lang() }).map(({ title, items }) => `<h2>${esc(title)}</h2><ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`).join('')}</div>`;

// Decir que no, o retirarlo: pide confirmar en el mismo lugar.
function refusal(signed) {
    const [open, sure, yes] = signed
        ? [tr('Retirar mi permiso', 'Withdraw my permission'), tr(`La cuenta de ${esc(consent.person)} y sus cursos se pausan ahora mismo. Su avance se conserva.`, `${esc(consent.person)}’s account and courses are paused right away. Their progress is kept.`), tr('Sí, retirarlo', 'Yes, withdraw it')]
        : [tr('No doy permiso', 'I don’t give permission'), tr(`${esc(consent.person)} no podrá usar la cuenta ni tomar los cursos.`, `${esc(consent.person)} won’t be able to use the account or take the courses.`), tr('Sí, no doy permiso', 'Yes, I don’t give permission')];
    return `<div class="permission-refuse">${asking ? `<p id="refuse-title">${sure}</p><div class="permission-buttons"><button class="d-btn is-primary" type="button" data-refuse="yes">${yes}</button><button class="d-btn is-ghost" type="button" data-refuse="no">${tr('Volver', 'Go back')}</button></div><p class="form-message" id="refuse-message" role="alert"></p>` : `<button class="permission-link" type="button" data-refuse="ask">${open}</button>`}</div>`;
}

const signForm = () => `<form class="permission-form" id="permission-form" novalidate><h2>${tr('Firma', 'Sign')}</h2>
    <div class="field"><label for="sign-name">${tr('Tu nombre completo', 'Your full name')}</label><input id="sign-name" name="name" type="text" autocomplete="name" maxlength="140" required aria-describedby="sign-help"><small id="sign-help">${tr('Escribirlo vale como tu firma.', 'Typing it counts as your signature.')}</small></div>
    <div class="field"><label for="sign-relation">${tr(`Tu relación con ${esc(consent.person)}`, `Your relationship to ${esc(consent.person)}`)}</label><select id="sign-relation" name="relation" required><option value="">${tr('Elige una opción', 'Choose one')}</option>${Object.entries(RELATIONS).map(([id, name]) => `<option value="${id}">${tr(...name)}</option>`).join('')}</select></div>
    <label class="check-field"><input id="sign-adult" name="adult" type="checkbox"> <span>${tr(`Tengo 18 años o más y puedo dar este permiso por ${esc(consent.person)}.`, `I am 18 or older and can give this permission for ${esc(consent.person)}.`)}</span></label>
    <label class="check-field"><input id="sign-accept" name="accept" type="checkbox"> <span>${tr('Leí el permiso y lo autorizo.', 'I have read the permission and agree to it.')}</span></label>
    <p class="form-message" id="sign-message" role="status" aria-live="polite"></p>
    <button class="d-btn is-primary" type="submit">${tr('Firmar y dar permiso', 'Sign and give permission')}</button></form>`;

function render() {
    const typed = Object.fromEntries([...root.querySelectorAll('#permission-form [id]')].filter((node) => 'value' in node).map((node) => [node.id, node.type === 'checkbox' ? node.checked : node.value]));
    if (failure) {
        root.innerHTML = `<header class="article-head"><div class="d-wrap article-wrap"><h1>${tr('No pudimos abrir el permiso', 'We couldn’t open the permission')}</h1><p class="article-intro">${esc(failure)}</p><p>${tr('¿Dudas? Escribe a', 'Questions? Email')} <a href="mailto:support@solarafieldschool.com">support@solarafieldschool.com</a>.</p></div></header>`;
        return;
    }
    if (!consent) { root.innerHTML = `<header class="article-head"><div class="d-wrap article-wrap"><h1>${tr('Permiso de la familia', 'Parent or guardian permission')}</h1><p role="status">${tr('Abriendo el permiso…', 'Opening the permission…')}</p></div></header>`; return; }
    const state = consent.grown ? 'grown' : consent.state;
    const status = STATES[state]?.();
    const live = ['signed', 'approved'].includes(state);
    root.innerHTML = `<header class="article-head"><div class="d-wrap article-wrap permission-wrap"><h1>${state === 'sent' ? tr(`Permiso para ${esc(consent.person)}`, `Permission for ${esc(consent.person)}`) : tr('Permiso de la familia', 'Parent or guardian permission')}</h1>
        ${status ? `<div class="verify-result ${status[0]}" id="permission-status" tabindex="-1" role="status"><h2>${status[1]}</h2><p>${status[2]}</p>${facts()}</div>`
        : `<p class="article-intro">${tr(`Hola, ${esc(consent.guardian)}. ${esc(consent.person)} quiere tomar cursos en línea con el equipo de ${esc(consent.organization)}. Como todavía no tiene 18 años, necesita tu permiso.`, `Hi ${esc(consent.guardian)}. ${esc(consent.person)} wants to take online courses with the ${esc(consent.organization)} team. Because they are not 18 yet, they need your permission.`)}</p>`}
        ${backend ? '' : `<p class="permission-note" role="note">${tr('Es un ejemplo con datos inventados: nada se guarda ni se envía.', 'This is an example with made-up data: nothing is saved or sent.')}</p>`}</div></header>
        <section class="article-reading"><div class="d-wrap article-wrap permission-wrap">${state === 'sent' ? `${terms()}${signForm()}${refusal(false)}`
        : `${consent.document ? `<details class="permission-copy"><summary>${tr('Ver lo que firmaste', 'See what you signed')}</summary><p>${lines(consent.document)}</p></details>` : ''}${live ? refusal(true) : ''}`}</div></section>`;
    for (const [id, value] of Object.entries(typed)) { const node = $(id); if (node) node[node.type === 'checkbox' ? 'checked' : 'value'] = value; }
}
function done() { asking = false; render(); $('permission-status')?.focus(); }

function problems(form) {
    const { name, relation, adult, accept } = form.elements;
    return [
        !name.value.trim().includes(' ') && [name, tr('Escribe tu nombre y tus apellidos.', 'Enter your first and last name.')],
        !relation.value && [relation, tr('Elige tu relación.', 'Choose your relationship.')],
        !adult.checked && [adult, tr('Confirma que tienes 18 años o más y que puedes dar este permiso.', 'Confirm that you are 18 or older and can give this permission.')],
        !accept.checked && [accept, tr('Marca que leíste el permiso y lo autorizas.', 'Tick the box to say you have read the permission and agree to it.')]
    ].filter(Boolean);
}
const send = (action, body) => api('POST', `/api/consents/${encodeURIComponent(token)}/${action}`, body);

root.addEventListener('input', (event) => { const form = event.target.closest('form'); if (form) clearCorrected(form, event.target); });
root.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type="submit"]');
    if (button.disabled || button.getAttribute('aria-busy') === 'true') return;
    const wrong = problems(form);
    if (wrong.length) return formErrors(form, wrong);
    const { name, relation } = form.elements;
    const body = { name: name.value.trim(), relation: relation.value, adult: true, accept: true, language: lang() };
    const ready = working(button, tr('Firmando…', 'Signing…'));
    try {
        consent = backend ? (await send('signature', body)).consent
            : { ...consent, state: 'signed', signedName: body.name, relation: body.relation, signedAt: new Date().toISOString(), document: consentPlain({ ...consent, language: lang() }) };
        done();
    } catch (error) { ready(); formMessage(form, error.message, true, form.elements[error.details?.field] ?? null); }
});
root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-refuse]');
    if (!button || button.getAttribute('aria-busy') === 'true') return;
    if (button.dataset.refuse !== 'yes') { asking = button.dataset.refuse === 'ask'; render(); root.querySelector(asking ? '[data-refuse="no"]' : '[data-refuse="ask"]').focus(); return; }
    const ready = working(button, tr('Guardando…', 'Saving…'));
    try {
        consent = backend ? (await send('withdrawal', {})).consent : { ...consent, state: consent.state === 'sent' ? 'declined' : 'revoked' };
        done();
    } catch (error) { ready(); $('refuse-message').textContent = error.message; }
});

onLanguage(() => render());
render();
load();
