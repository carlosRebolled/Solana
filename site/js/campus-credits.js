// Créditos en el campus: la sección «Mis créditos», el saldo de la barra lateral y la opinión de los
// cursos terminados. Los datos vienen de rewards.js (servidor o, en la demostración, este navegador).
import { tr, esc } from './ui.js';
import { ask } from './ask.js';
import { rules, creditState, tasks, describe, creditsText, creditMoney, inviteCard, number, submitReview, setupInviteCopy } from './rewards.js';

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

// Saldo en la barra lateral, junto a la racha.
export function creditsChip() {
    if (!rules.enabled && !creditState().balance) return '';
    const { balance } = creditState();
    return `<a class="campus-credits" id="campus-credits" href="#creditos" title="${tr('Mis créditos', 'My credits')}">${icon('coin')} ${number(balance)}<span class="sr-only"> ${tr('créditos', 'credits')}</span></a>`;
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
            <section class="campus-box credits-balance" aria-labelledby="credits-balance-title">
                <h2 id="credits-balance-title" class="campus-eyebrow">${tr('Tu saldo', 'Your balance')}</h2>
                <p class="credits-amount"><strong id="credits-balance">${number(usable)}</strong> ${tr('créditos', 'credits')}</p>
                <p class="credits-value">${tr(`Equivalen a ${creditMoney(usable)} de descuento.`, `Worth ${creditMoney(usable)} in discounts.`)}</p>
                <p class="muted">${tr(`Al pagar, marca «Usar mis créditos». Cubren hasta el ${rules.maxPercent} % de un pedido.`, `At checkout, tick “Use my credits”. They cover up to ${rules.maxPercent}% of an order.`)}</p>
                <a class="btn btn-primary btn-small" href="#catalogo">${tr('Ver cursos', 'Browse courses')}</a>
                ${state.code ? `<dl class="credits-referrals"><div><dt>${tr('Amigos que se registraron', 'Friends who signed up')}</dt><dd>${number(state.invited)}</dd></div>
                    <div><dt>${tr('Amigos que compraron', 'Friends who bought')}</dt><dd>${number(state.rewarded)}</dd></div></dl>` : ''}
            </section>
            <section class="credits-invite" id="invitar" aria-labelledby="credits-invite-title">${inviteCard({ code: state.code, titleId: 'credits-invite-title' })}</section>
        </div>
        <section class="campus-box" aria-labelledby="credits-tasks-title">
            <div class="campus-section-head is-tight"><h2 id="credits-tasks-title">${tr('Cómo ganar créditos', 'How to earn credits')}</h2></div>
            <ul class="credit-tasks">${tasks(state).map(taskRow).join('')}</ul>
        </section>
        <section class="campus-box" aria-labelledby="credits-history-title">
            <div class="campus-section-head is-tight"><h2 id="credits-history-title">${tr('Movimientos', 'Activity')}</h2><span class="campus-count">${history.length}</span></div>
            ${history.length ? `<ol class="credit-history">${history.map((row) => `<li>
                    <span class="credit-history-text">${esc(describe(row))}<small>${esc(day(row.date))}</small></span>
                    <strong class="credit-history-amount" data-sign="${row.amount < 0 ? 'minus' : 'plus'}">${row.amount > 0 ? '+' : '−'}${number(Math.abs(row.amount))}</strong>
                </li>`).join('')}</ol>` : `<p class="campus-quiet">${tr('Aquí verás cada crédito que ganes o uses.', 'Every credit you earn or use shows up here.')}</p>`}
        </section>`;
}

// Debajo de cada certificado: botón para opinar (una vez por curso) o el agradecimiento.
export function reviewBlock(item) {
    if (creditState().reviewed?.includes(item.id)) return `<p class="cert-reviewed">${icon('check')} ${tr('Gracias por tu opinión.', 'Thanks for your review.')}</p>`;
    const reward = rules.enabled && rules.review > 0 ? tr(` y gana ${creditsText(rules.review)}`, ` and earn ${creditsText(rules.review)}`) : '';
    return `<button class="btn btn-outline" type="button" data-review="${esc(item.id)}" data-title="${esc(item.text.title)}">${icon('star')} ${tr('Opina sobre el curso', 'Review the course')}${reward}</button>`;
}

// Ventana para opinar. `done(earned)` se llama al enviarla.
function openReview(course, title, done) {
    document.getElementById('review-dialog')?.remove();
    const dialog = document.createElement('dialog');
    dialog.id = 'review-dialog';
    dialog.className = 'review-dialog';
    dialog.setAttribute('aria-labelledby', 'review-title');
    const stars = [1, 2, 3, 4, 5].map((value) => `<label class="review-star"><input type="radio" name="rating" value="${value}" ${value === 5 ? 'checked' : ''}>
        <span aria-hidden="true">★</span><span class="sr-only">${value} ${value === 1 ? tr('estrella', 'star') : tr('estrellas', 'stars')}</span></label>`).join('');
    dialog.innerHTML = `<form class="review-form" method="dialog" novalidate>
        <h2 id="review-title">${tr('¿Qué te pareció el curso?', 'What did you think of the course?')}</h2>
        <p class="muted">${esc(title)}</p>
        <fieldset class="review-stars"><legend>${tr('Tu calificación', 'Your rating')}</legend>${stars}</fieldset>
        <label class="review-label" for="review-text">${tr('Cuéntanos qué te sirvió y qué mejorarías', 'Tell us what helped and what you’d improve')}</label>
        <textarea id="review-text" rows="4" maxlength="1000" required aria-describedby="review-hint review-error"></textarea>
        <p class="profile-hint" id="review-hint">${tr('Al menos 10 caracteres. La leerá el equipo de Solara; no se publica con tu nombre sin preguntarte.', 'At least 10 characters. The Solara team will read it; it won’t be published with your name without asking you.')}</p>
        <p class="profile-error" id="review-error" role="alert" hidden></p>
        <div class="review-actions"><button class="btn btn-outline" type="button" data-review-cancel>${tr('Cancelar', 'Cancel')}</button>
            <button class="btn btn-primary" type="submit">${tr('Enviar opinión', 'Send review')}</button></div>
    </form>`;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    // Con algo escrito se pregunta antes de cerrar. Escape llega como tecla y como «cancel» (el botón Atrás de un celular).
    const leave = async () => {
        const sure = !dialog.querySelector('#review-text').value.trim() || await ask({
            icon: 'unsaved', title: tr('Todavía no envías tu opinión', 'You have not sent your review yet'), cancel: tr('Seguir escribiendo', 'Keep writing'),
            text: tr('Si cierras ahora, se pierde lo que escribiste.', 'If you close now, you will lose what you wrote.'),
            options: [{ value: true, label: tr('Cerrar sin enviar', 'Close without sending'), tone: 'danger' }]
        });
        if (sure) dialog.close();
    };
    dialog.querySelector('[data-review-cancel]').addEventListener('click', leave);
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); leave(); } });
    dialog.addEventListener('cancel', (event) => { if (event.target === dialog) { event.preventDefault(); leave(); } });
    dialog.querySelector('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = dialog.querySelector('#review-text');
        const error = dialog.querySelector('#review-error');
        const rating = Number(dialog.querySelector('input[name="rating"]:checked')?.value ?? 5);
        if (text.value.trim().length < 10) {
            error.hidden = false;
            error.textContent = tr('Escribe al menos 10 caracteres.', 'Write at least 10 characters.');
            text.setAttribute('aria-invalid', 'true');
            text.focus();
            return;
        }
        const button = dialog.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            const earned = await submitReview(course, rating, text.value.trim());
            dialog.close();
            done(earned);
        } catch (problem) {
            error.hidden = false;
            error.textContent = problem.message || tr('No se pudo enviar. Inténtalo de nuevo.', 'It couldn’t be sent. Try again.');
            button.disabled = false;
        }
    });
    dialog.showModal();
    dialog.querySelector('#review-text').focus();
}

// Oyentes del campus. `afterReview(earned)` vuelve a dibujar y avisa.
let wired = false;
export function setupCreditsUI(afterReview) {
    if (wired) return;
    wired = true;
    document.addEventListener('click', (event) => {
        const button = event.target.closest('[data-review]');
        if (button) openReview(button.dataset.review, button.dataset.title, afterReview);
    });
}

export const earnedToast = (earned) => ({ title: `+${creditsText(earned)}`, html: `<a href="#creditos">${tr('Ver mis créditos', 'View my credits')}</a>` });
