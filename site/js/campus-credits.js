// Créditos en el campus: la sección «Mis créditos», el saldo de la barra lateral y la opinión de los
// cursos terminados. Los datos vienen de rewards.js (servidor o, en la demostración, este navegador).
import { tr, esc } from './ui.js';
import { ask } from './ask.js';
import { calm } from './motion.js';
import { isPhone } from './campus-celular.js';
import { shareLink, shareNotice } from './share-link.js';
import { rules, creditState, tasks, describe, creditsText, creditMoney, inviteCard, number, submitReview, accountName, setupInviteCopy, referralLink } from './rewards.js';
import { signName } from './home-content.js';
import { relay } from './campus-kit.js';
import { checkOnLeave, popNumber, shake, working } from './feel.js';
import { stepForm } from './steps.js';

const svg = (path) => `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICONS = {
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.8 2.5-1.8s2.5.7 2.5 1.8-1 1.6-2.5 1.9-2.5.9-2.5 1.9 1 1.9 2.5 1.9 2.5-.8 2.5-1.8"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c1-4 3.8-6 7-6s6 2 7 6"/><path d="M19 7v6M16 10h6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 10"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 13.8-1.5 7.2 5-3 5 3-1.5-7.2"/>',
    flame: '<path d="M12 22c4 0 7-2.8 7-7 0-3-1.7-5.4-3.5-7.2.2 2-1 3.7-2.5 4.2.4-3.3-1.4-6.5-4.5-9 0 3.6-3.5 6.2-3.5 11 0 4.2 3 8 7 8Z"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
    receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2Z"/><path d="M9 7h6M9 11h6M9 15h4"/>'
};
const icon = (name) => svg(ICONS[name] ?? '');
const day = (value) => (value ? new Intl.DateTimeFormat(tr('es-CR', 'en-US'), { dateStyle: 'medium' }).format(new Date(value)) : '');

// Saldo junto a la racha: arriba y, en el celular, en Inicio y en el menú. `main`: el de arriba, el único con id.
export function creditsChip({ main = false } = {}) {
    if (!rules.enabled && !creditState().balance) return '';
    const { balance } = creditState();
    return `<a class="campus-credits"${main ? ' id="campus-credits"' : ''} href="#creditos" title="${tr('Mis créditos', 'My credits')}">${icon('coin')} <span data-balance>${number(balance)}</span><span class="sr-only"> ${tr('créditos', 'credits')}</span></a>`;
}

// Al ganar créditos, el saldo que se ve pasa del de antes al de ahora. Al abrir una página no se mueve.
export function popCredits(earned) {
    const before = number(creditState().balance - earned);
    for (const node of document.querySelectorAll('.campus-credits [data-balance], #credits-balance')) relay(node, before, popNumber);
}

function taskRow(task) {
    const done = task.done > 0;
    const state = task.repeat
        ? (done ? tr(`Ganado ${task.done} ${task.done === 1 ? 'vez' : 'veces'}`, `Earned ${task.done} ${task.done === 1 ? 'time' : 'times'}`) : '')
        : (done ? tr('Hecho', 'Done') : '');
    return `<li class="credit-task" data-done="${done && !task.repeat}">
        <span class="credit-task-icon">${icon(task.icon)}</span>
        <span class="credit-task-text"><strong>${esc(task.title)}</strong><small>${esc(task.text)}</small></span>
        <span class="credit-task-amount">${task.credits ? `+${number(task.credits)}` : `${rules.purchasePercent} %`}${state ? `<small>${state}</small>` : ''}</span>
        ${done && !task.repeat ? `<span class="credit-task-go is-done">${icon('check')}<span class="sr-only">${tr('Hecho', 'Done')}</span></span>` : `<a class="credit-task-go" href="${task.href}">${tr('Ir', 'Go')}<span class="sr-only">: ${esc(task.title)}</span></a>`}
    </li>`;
}

// Los movimientos van debajo del saldo: los tres últimos a la vista y el resto, a un toque.
function historyBox(history) {
    const row = (entry) => `<li>
                    <span class="credit-history-text">${esc(describe(entry))}<small>${esc(day(entry.date))}</small></span>
                    <strong class="credit-history-amount" data-sign="${entry.amount < 0 ? 'minus' : 'plus'}">${entry.amount > 0 ? '+' : '−'}${number(Math.abs(entry.amount))}</strong>
                </li>`;
    const shown = history.length > 4 ? 3 : history.length;
    const rest = history.slice(shown);
    return `<section class="campus-box" aria-labelledby="credits-history-title">
            <div class="campus-section-head is-tight"><h2 id="credits-history-title">${tr('Movimientos', 'Activity')}</h2><span class="campus-count">${history.length}</span></div>
            ${history.length ? `<ol class="credit-history">${history.slice(0, shown).map(row).join('')}</ol>` : `<p class="campus-quiet">${tr('Aquí verás cada crédito que ganes o uses.', 'Every credit you earn or use shows up here.')}</p>`}
            ${rest.length ? `<details class="credit-more"><summary>${tr(`Ver ${rest.length} movimientos anteriores`, `Show ${rest.length} earlier movements`)}</summary><ol class="credit-history">${rest.map(row).join('')}</ol></details>` : ''}
        </section>`;
}

// En el celular el enlace se manda con el menú del teléfono (WhatsApp, correo, lo que tenga). En pantallas anchas se copia.
const shareButton = (code) => (code ? `<button class="btn btn-primary rw-share solo-celular" type="button" data-share-invite="${esc(referralLink(code))}">${tr('Compartir mi enlace', 'Share my link')}</button>` : '');

// Sección «Mis créditos».
export function creditsView() {
    setupInviteCopy();
    const state = creditState();
    const history = state.history ?? [];
    const usable = state.balance;
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Mis créditos', 'My credits')}</h1>
            <p class="campus-sub">${tr('Gana créditos aprendiendo e invitando amigos, y úsalos como descuento al pagar un curso. Son tuyos: no se pueden pasar a otra persona.', 'Earn credits by learning and inviting friends, and use them as a discount when you pay for a course. They’re yours: they can’t be transferred.')}</p></div>
        ${!rules.enabled ? `<p class="campus-notice" role="status">${tr('El programa de créditos está en pausa. Tus créditos se guardan y podrás usarlos cuando vuelva.', 'The credits program is paused. Your credits are kept and you can use them when it returns.')}</p>` : ''}
        ${state.demo ? `<p class="campus-notice">${tr('Demostración: los créditos se calculan en este navegador y no tienen valor real.', 'Demo: credits are calculated in this browser and have no real value.')}</p>` : ''}
        <div class="credits-top">
            <div class="credits-side"><section class="campus-box credits-balance" aria-labelledby="credits-balance-title">
                <h2 id="credits-balance-title" class="campus-eyebrow">${tr('Tu saldo', 'Your balance')}</h2>
                <p class="credits-amount"><strong id="credits-balance">${number(usable)}</strong> ${tr('créditos', 'credits')}</p>
                <p class="credits-value">${tr(`Equivalen a ${creditMoney(usable)} de descuento.`, `Worth ${creditMoney(usable)} in discounts.`)}</p>
                <p class="muted">${tr(`Al pagar, marca «Usar mis créditos». Cubren hasta el ${rules.maxPercent} % de un pedido.`, `At checkout, tick “Use my credits”. They cover up to ${rules.maxPercent}% of an order.`)}</p>
                <a class="btn btn-primary btn-small" href="#catalogo">${tr('Ver cursos', 'Browse courses')}</a>
                ${state.code ? `<dl class="credits-referrals"><div><dt>${tr('Amigos que se registraron', 'Friends who signed up')}</dt><dd>${number(state.invited)}</dd></div>
                    <div><dt>${tr('Amigos que compraron', 'Friends who bought')}</dt><dd>${number(state.rewarded)}</dd></div></dl>` : ''}
            </section>
            ${historyBox(history)}</div>
            <section class="credits-invite" id="invitar" aria-labelledby="credits-invite-title">${inviteCard({ code: state.code, titleId: 'credits-invite-title', footer: shareButton(state.code) })}</section>
        </div>
        <section class="campus-box" aria-labelledby="credits-tasks-title">
            <div class="campus-section-head is-tight"><h2 id="credits-tasks-title">${tr('Cómo ganar créditos', 'How to earn credits')}</h2></div>
            <ul class="credit-tasks">${tasks(state).map(taskRow).join('')}</ul>
        </section>`;
}

const reviewOf = (course) => creditState().reviews?.find((review) => review.course === course) ?? null;
const reviewNote = ({ publish, status }) => (status === 'published' ? tr('Se ve en la portada de Solara.', 'It is on Solara’s home page.')
    : !publish ? tr('Solo la lee el equipo de Solara.', 'Only the Solara team reads it.')
    : status === 'new' ? tr('Diste permiso para publicarla: Solara la revisa antes.', 'You gave permission to publish it: Solara reviews it first.') : tr('Diste permiso para publicarla. Ahora no se muestra en la portada.', 'You gave permission to publish it. It is not on the home page right now.'));

// Debajo de cada certificado: botón para opinar o, si ya opinó, el agradecimiento, qué pasa con su opinión y cómo cambiarla.
export function reviewBlock(item) {
    if (creditState().reviewed?.includes(item.id)) {
        const review = reviewOf(item.id);
        return `<div class="cert-review"><p class="cert-reviewed">${icon('check')} ${tr('Gracias por tu opinión.', 'Thanks for your review.')}</p>${review ? `<p class="cert-review-note">${reviewNote(review)}</p>` : ''}
            <button class="cert-review-edit" type="button" data-review="${esc(item.id)}" data-title="${esc(item.text.title)}">${review ? tr('Cambiar mi opinión o el permiso', 'Change my review or permission') : tr('Escribirla otra vez', 'Write it again')}</button></div>`;
    }
    const reward = rules.enabled && rules.review > 0 ? tr(` y gana ${creditsText(rules.review)}`, ` and earn ${creditsText(rules.review)}`) : '';
    return `<button class="btn btn-outline" type="button" data-review="${esc(item.id)}" data-title="${esc(item.text.title)}">${icon('star')} ${tr('Opina sobre el curso', 'Review the course')}${reward}</button>`;
}

// Ventana para opinar, de a una pregunta: estrellas, texto y permiso para publicarla. `done(earned)` se llama al enviarla.
function openReview(course, title, done) {
    document.getElementById('review-dialog')?.remove();
    const before = reviewOf(course);
    const [signature, name] = [before?.publish ? before.signature : 'full', accountName()];
    const dialog = document.createElement('dialog');
    dialog.id = 'review-dialog';
    dialog.className = 'review-dialog';
    dialog.setAttribute('aria-labelledby', 'review-title');
    const stars = [1, 2, 3, 4, 5].map((value) => `<label class="review-star"><input type="radio" name="rating" value="${value}" ${value === before?.rating ? 'checked' : ''}>
        <span aria-hidden="true">★</span><span class="sr-only">${value} ${value === 1 ? tr('estrella', 'star') : tr('estrellas', 'stars')}</span></label>`).join('');
    dialog.innerHTML = `<form class="review-form" method="dialog" novalidate>
        <div class="review-head"><p id="review-title"><small>${tr('Tu opinión del curso', 'Your course review')}</small> ${esc(title)}</p>
            <button class="review-cancel" type="button" data-review-cancel>${tr('Cancelar', 'Cancel')}</button></div>
        <fieldset class="st-step" data-step><legend>${tr('¿Qué te pareció el curso?', 'What did you think of the course?')}</legend>
            <div class="review-stars">${stars}</div></fieldset>
        <fieldset class="st-step" data-step><legend>${tr('¿Qué te sirvió y qué mejorarías?', 'What helped, and what would you improve?')}</legend>
            <textarea id="review-text" rows="5" maxlength="1000" required aria-label="${tr('Tu opinión', 'Your review')}" aria-describedby="review-hint review-error">${esc(before?.text ?? '')}</textarea>
            <p class="profile-hint" id="review-hint">${tr('Al menos 10 caracteres. La leerá el equipo de Solara.', 'At least 10 characters. The Solara team will read it.')}</p></fieldset>
        <fieldset class="st-step" data-step><legend>${tr('¿Podemos publicarla?', 'May we publish it?')}</legend>
        <label class="review-consent"><input type="checkbox" name="publish"${before?.publish ? ' checked' : ''}> <span>${tr('Solara puede publicar mi opinión en su página de inicio.', 'Solara may publish my review on its home page.')} <small>${tr('Opcional. Puedes cambiarlo cuando quieras.', 'Optional. You can change this any time.')}</small></span></label>
        <fieldset class="review-sign"${before?.publish ? '' : ' hidden'}><legend>${tr('Cómo quieres firmarla', 'How to sign it')}</legend>
            ${[['full', signName(name, 'full'), tr('Nombre completo y profesión', 'Full name and profession')], ['short', signName(name, 'short'), tr('Nombre e inicial', 'First name and initial')], ['none', tr('Estudiante de Solara', 'Solara student'), tr('Sin tu nombre', 'Without your name')]]
                .map(([value, sample, label]) => `<label><input type="radio" name="signature" value="${value}"${value === signature ? ' checked' : ''}> <span>${esc(sample)} <small>${label}</small></span></label>`).join('')}
        </fieldset></fieldset>
        <button class="d-btn is-primary" type="submit">${before ? tr('Guardar', 'Save') : tr('Enviar opinión', 'Send review')}</button>
    </form>`;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    const [consent, signing] = [dialog.querySelector('[name="publish"]'), dialog.querySelector('.review-sign')];
    consent.addEventListener('change', () => { signing.hidden = !consent.checked; });
    // Con algo escrito se pregunta antes de cerrar. Escape llega como tecla y como «cancel» (el botón Atrás de un celular).
    const leave = async () => {
        const sure = [before?.text ?? '', ''].includes(dialog.querySelector('#review-text').value.trim()) || await ask({
            icon: 'unsaved', title: tr('Todavía no envías tu opinión', 'You have not sent your review yet'), cancel: tr('Seguir escribiendo', 'Keep writing'),
            text: tr('Si cierras ahora, se pierde lo que escribiste.', 'If you close now, you will lose what you wrote.'),
            options: [{ value: true, label: tr('Cerrar sin enviar', 'Close without sending'), tone: 'danger' }]
        });
        if (sure) dialog.close();
    };
    dialog.querySelector('[data-review-cancel]').addEventListener('click', leave);
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); leave(); } });
    dialog.addEventListener('cancel', (event) => { if (event.target === dialog) { event.preventDefault(); leave(); } });
    const form = dialog.querySelector('form');
    const text = dialog.querySelector('#review-text');
    const starBox = dialog.querySelector('.review-stars');
    const error = Object.assign(document.createElement('p'), { id: 'review-error', className: 'profile-error', hidden: true });
    error.setAttribute('role', 'alert');
    text.after(error);
    const rated = () => Number(form.querySelector('[name="rating"]:checked')?.value ?? 0);
    // El mensaje va debajo de lo que falta. Sin mensaje, se borra.
    const say = (place, message) => {
        for (const node of [starBox, text]) node.removeAttribute('aria-invalid');
        if (message && place !== signing) place.setAttribute('aria-invalid', 'true');
        if (message) place.after(error);
        error.hidden = !message;
        error.textContent = message;
    };
    const missing = (place) => (place === starBox ? (rated() ? '' : tr('Elige cuántas estrellas le das.', 'Choose how many stars you give it.')) : text.value.trim().length < 10 ? tr('Escribe al menos 10 caracteres.', 'Write at least 10 characters.') : '');
    const problem = (place) => {
        const message = missing(place);
        say(place, message);
        return message;
    };
    const steps = stepForm(form, {
        submit: form.querySelector('[type="submit"]'),
        check: (step) => {
            if (step.contains(starBox)) { if (!problem(starBox)) return null; shake(starBox); return form.elements.rating[0]; }
            return step.contains(text) && problem(text) ? text : null;
        }
    });
    checkOnLeave(form, (input) => (input === text ? missing(text) : ''), say);
    // Al corregirlo, el mensaje se va.
    form.addEventListener('input', ({ target }) => { if (target.name === 'rating') say(starBox, ''); else if (target === text && text.hasAttribute('aria-invalid') && text.value.trim().length >= 10) say(text, ''); });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const wrong = [starBox, text].find(problem);
        if (wrong) { steps.show(wrong); (wrong === text ? text : form.elements.rating[0]).focus(); shake(wrong); return; }
        const ready = working(form.querySelector('[type="submit"]'), tr('Enviando…', 'Sending…'));
        try {
            const earned = await submitReview(course, rated(), text.value.trim(), { publish: consent.checked, signature: signing.querySelector(':checked')?.value });
            dialog.close();
            done(earned);
        } catch (failure) {
            say(signing, failure.message || tr('No se pudo enviar. Inténtalo de nuevo.', 'It couldn’t be sent. Try again.'));
        } finally { ready(); }
    });
    dialog.showModal();
    (form.querySelector('[name="rating"]:checked') ?? form.elements.rating[0]).focus();
}

// Oyentes del campus. `afterReview(earned)` vuelve a dibujar y avisa.
let wired = false;
export function setupCreditsUI(afterReview) {
    if (wired) return;
    wired = true;
    document.addEventListener('click', (event) => {
        const button = event.target.closest('[data-review]');
        if (button) openReview(button.dataset.review, button.dataset.title, afterReview);
        const share = event.target.closest('[data-share-invite]');
        if (share) sendInvite(share);
        // En el celular la invitación queda más arriba, en la misma página: la tarea «Invita a un amigo» lleva hasta ella.
        const card = isPhone() && event.target.closest('a[href="#creditos/invitar"]') && document.getElementById('invitar');
        if (!card) return;
        event.preventDefault();
        card.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
        const title = card.querySelector('h2');
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
    });
}

async function sendInvite(button) {
    const url = button.dataset.shareInvite;
    const result = await shareLink(url, tr('Te invito a Solara Field School', 'Join me at Solara Field School'));
    const status = button.closest('.rw-card')?.querySelector('.rw-copied');
    if (status) status.textContent = shareNotice(result, url, tr);
}

export const earnedToast = (earned) => ({ title: `+${creditsText(earned)}`, html: `<a href="#creditos">${tr('Ver mis créditos', 'View my credits')}</a>` });
