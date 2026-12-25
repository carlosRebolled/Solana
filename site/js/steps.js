// Un formulario contado de a una pregunta por pantalla. Es el MISMO formulario: cada [data-step] (un <fieldset class="st-step"> con su
// <legend>) es una pantalla, los campos conservan su nombre y quien lo usa lo valida y lo envía como siempre. Sin JavaScript se ve
// entero. Los estilos (.st-…) están en theme.css, que carga en todas las páginas.
import { shake } from './feel.js';

const tr = (es, en) => (document.documentElement.lang === 'en' ? en : es);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Lo respondido, un dato por renglón: [nombre, respuesta, pantalla]. Con pantalla lleva «Cambiar»; lo vacío no sale.
export const summary = (rows) => `<dl class="st-sum">${rows.filter(([, text]) => text).map(([name, text, step]) => `<div><dt>${esc(name)}</dt><dd>${esc(text)}</dd>${step === undefined ? ''
    : `<dd><button class="st-change" type="button" data-step-to="${step}" aria-label="${esc(`${tr('Cambiar', 'Change')}: ${name}`)}">${tr('Cambiar', 'Change')}</button></dd>`}</div>`).join('')}</dl>`;

// Al enviarlo, la confirmación ocupa el lugar del formulario: qué pasó, qué se envió y cómo escribir otra vez. El formulario sigue detrás
// con lo respondido, para poder decirlo de nuevo en el otro idioma.
export function showDone(form, { title, text, rows, demo = false }) {
    closeDone(form);
    form.hidden = true;
    form.insertAdjacentHTML('afterend', `<div class="st-done">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/>${demo ? '<path d="M12 11v5M12 8h.01"/>' : '<path d="m8 12.3 2.7 2.7L16 9.5"/>'}</svg>
    <h3 tabindex="-1">${esc(title)}</h3><p>${esc(text)}</p>${summary(rows)}
    <button class="d-btn is-ghost" type="button" data-step-again>${tr('Enviar otro mensaje', 'Send another message')}</button></div>`);
}
export function closeDone(form) {
    form.parentElement.querySelector('.st-done')?.remove();
    form.hidden = false;
}
// Recién enviado, el foco va a la confirmación, para que se lea. Si no cabe entera, se ve desde arriba, con su título.
export function focusDone(form) {
    const done = form.nextElementSibling;
    done.querySelector('h3').focus({ preventScroll: true });
    const room = (done.closest('.help-panel')?.clientHeight ?? innerHeight) - parseFloat(getComputedStyle(done).scrollMarginTop);
    done.scrollIntoView({ block: done.offsetHeight > room ? 'start' : 'nearest' });
}

// Mueve lo que tiene el error (las tarjetas de una pregunta, todas juntas) y lleva el foco ahí.
export function point(input) {
    input.focus();
    shake(input.closest('.st-cards, .st-chips') ?? input);
}

/**
 * `check(step)` revisa solo esa pantalla, muestra sus errores y devuelve el primer campo con error (o null).
 * `submit` es el botón de enviar: se ve en la última. En una pantalla con `data-auto`, tocar una tarjeta (también la que ya estaba
 * elegida) pasa a la siguiente; con las flechas del teclado no, porque ahí recorrer no es elegir.
 * `onStep(step, index)` se llama al dibujar cada pantalla. Devuelve { go, at, show, draw }: `show(campo)` lleva a la pantalla de ese
 * campo sin mover el foco y `draw()` vuelve a escribir los textos al cambiar de idioma.
 */
let counts = 0; // para que cada contador tenga su propio id
export function stepForm(form, { check, submit, start = 0, onStep = () => {} }) {
    const steps = [...form.querySelectorAll('[data-step]')];
    const top = document.createElement('div');
    top.className = 'st-progress';
    top.innerHTML = '<p class="st-count"></p><div class="st-bar" aria-hidden="true"><i></i></div>';
    const count = top.querySelector('.st-count');
    count.id = `st-count-${++counts}`;
    const nav = document.createElement('div');
    nav.className = 'st-nav';
    nav.innerHTML = '<button class="d-btn is-ghost" type="button" data-step-back></button><button class="d-btn is-primary" type="button" data-step-next></button>';
    const [back, next] = nav.children;
    steps[0].before(top);
    submit.before(nav);
    nav.append(submit);
    form.classList.add('st-steps');
    // La pregunta recibe el foco: se lee con «Paso 2 de 5».
    for (const step of steps) { const title = step.querySelector('legend'); title.tabIndex = -1; title.setAttribute('aria-describedby', count.id); }
    let at = Math.min(start, steps.length - 1);
    let pointer = false;

    function draw() {
        steps.forEach((step, index) => { step.hidden = index !== at; });
        const last = at === steps.length - 1;
        count.textContent = tr(`Paso ${at + 1} de ${steps.length}`, `Step ${at + 1} of ${steps.length}`);
        top.querySelector('.st-bar i').style.transform = `scaleX(${(at + 1) / steps.length})`;
        back.textContent = tr('Atrás', 'Back');
        next.textContent = tr('Continuar', 'Continue');
        back.hidden = at === 0;
        next.hidden = last;
        submit.hidden = !last;
        onStep(steps[at], at);
    }
    function go(index, { focus = true } = {}) {
        const before = at;
        at = Math.max(0, Math.min(steps.length - 1, index));
        draw();
        for (const step of steps) step.classList.remove('is-next', 'is-back');
        if (at !== before) steps[at].classList.add(at > before ? 'is-next' : 'is-back');
        if (!focus) return;
        steps[at].querySelector('legend').focus({ preventScroll: true });
        top.scrollIntoView({ block: 'nearest' });
    }
    function forward() {
        const wrong = check(steps[at]);
        if (wrong) point(wrong); else go(at + 1);
    }
    next.addEventListener('click', forward);
    back.addEventListener('click', () => go(at - 1));
    // «Intro» en un campo pasa a la siguiente pregunta en vez de enviar a medias.
    form.addEventListener('keydown', (event) => {
        pointer = false;
        if (event.key !== 'Enter' || event.isComposing || !event.target.matches('input') || at === steps.length - 1) return;
        event.preventDefault();
        forward();
    });
    form.addEventListener('pointerdown', () => { pointer = true; });
    form.addEventListener('click', ({ target }) => {
        const to = target.closest('[data-step-to]');
        if (to) { go(Number(to.dataset.stepTo)); return; }
        if (target.type !== 'radio' || !pointer || !('auto' in steps[at].dataset) || !steps[at].contains(target)) return;
        pointer = false;
        const here = at;
        setTimeout(() => { if (at === here && form.isConnected) forward(); }, 180); // un momento, para ver cuál quedó elegida
    });
    draw();
    return { go, at: () => at, show: (input) => go(steps.findIndex((step) => step.contains(input)), { focus: false }), draw };
}
