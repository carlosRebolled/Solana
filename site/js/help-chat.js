// Panel de Ayuda en todas las páginas: abre directo el formulario «Escríbenos» (preguntas propias,
// comentarios, quejas o pedidos de ayuda). Las preguntas frecuentes están en la portada.
import { feedbackForm, drawFeedback, chooseTopic } from './feedback.js';

const widget = document.createElement('div');
widget.className = 'help-chat';
widget.innerHTML = `
    <section class="help-panel fx-drop" id="solara-help-panel" aria-labelledby="solara-help-title" hidden>
        <header class="help-header">
            <h2 id="solara-help-title"></h2>
            <button class="help-close" type="button"></button>
        </header>
        <div class="help-body" id="help-pane-write"></div>
    </section>
    <button class="help-bubble" type="button" aria-expanded="false" aria-controls="solara-help-panel">
        <span class="help-icon" aria-hidden="true"></span><span class="help-label"></span>
    </button>`;
document.body.append(widget);

const bubble = widget.querySelector('.help-bubble');
const panel = widget.querySelector('.help-panel');
const close = widget.querySelector('.help-close');
let language = 'es';
const tr = (es, en) => (language === 'en' ? en : es);

// El panel cabe entre la barra superior fija y el botón «Ayuda»: así se ve completo (con su título)
// y no tapa los botones de la barra. Se recalcula al abrir, al cambiar el tamaño y al desplazarse.
function fitPanel() {
    if (panel.hidden) return;
    // La primera barra que se ve: en el aula, la del campus está oculta y no mide nada.
    const bar = [...document.querySelectorAll('.d-top, .campus-top, .aula-bar')].find((node) => node.getClientRects().length);
    const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
    // En el campus el botón flotante no se muestra: el panel llega hasta donde termina su caja.
    const box = bubble.getBoundingClientRect();
    const bottom = box.height ? box.top : panel.getBoundingClientRect().bottom + 12;
    panel.style.maxHeight = `${Math.max(220, Math.floor(bottom - top - 20))}px`;
}
addEventListener('resize', fitPanel);
addEventListener('scroll', fitPanel, { passive: true });

let opener = null; // el enlace que la abrió: al cerrarla, el foco vuelve ahí y no al botón «Ayuda»
function setOpen(open) {
    panel.hidden = !open;
    fitPanel();
    bubble.setAttribute('aria-expanded', String(open));
    (open ? close : opener?.getClientRects().length ? opener : bubble).focus();
    if (!open) opener = null;
}

bubble.addEventListener('click', () => setOpen(panel.hidden));
close.addEventListener('click', () => setOpen(false));
widget.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
        event.preventDefault();
        setOpen(false);
    }
});

// En un celular, mientras se escribe en un campo de la página, el botón queda solo con su ícono para no taparlo
// (styles.css). El nombre vuelve un momento después de salir del campo: si volviera enseguida, el botón crecería
// justo al tocar lo que tiene al lado (por ejemplo, «Aplicar» en el pago) y se quedaría con ese toque.
const isField = (node) => node.matches('main :is(input:not([type="checkbox"], [type="radio"]), select, textarea)');
let grow = 0;
document.addEventListener('focusin', ({ target }) => {
    if (!isField(target)) return;
    clearTimeout(grow);
    widget.classList.add('is-small');
});
document.addEventListener('focusout', ({ target }) => {
    if (isField(target)) grow = setTimeout(() => widget.classList.remove('is-small'), 500);
});

// «Ayuda» se ve entero al llegar a la página. Al bajar, o si taparía un texto o un botón, queda solo su ícono pegado al borde
// (styles.css). En el campus el botón es otro y no cambia.
if (!document.body.classList.contains('campus-ui')) {
    let width = 0; // el ancho del botón entero
    const covers = () => {
        const right = innerWidth - 16;
        const top = bubble.getBoundingClientRect().top;
        return [0, 0.5, 1].some((x) => [4, 22, 40].some((y) => document.elementsFromPoint(right - x * width, top + y)
            .find((node) => !widget.contains(node))?.matches('main :is(p, li, dt, dd, label, span, strong, small, a, button, input, select, textarea, summary, h1, h2, h3, canvas)')));
    };
    const shrink = () => {
        if (!widget.matches('.is-down, .is-small')) width = bubble.offsetWidth || width;
        widget.classList.toggle('is-down', scrollY > 240 || covers());
    };
    addEventListener('scroll', shrink, { passive: true });
    new ResizeObserver(shrink).observe(document.body); // llegó el contenido, cambió la letra o el ancho
}

// Abre el panel de ayuda desde otros botones de la página.
export function openHelp() {
    if (panel.hidden) setOpen(true);
    // Va a la pregunta en la que se quedó o, si ya se envió, a la confirmación.
    panel.querySelector('.st-done h3, .feedback-form:not([hidden]) .st-step:not([hidden]) :is(input:checked, textarea, input[type="email"])')?.focus();
}

// «Escríbenos» en cualquier parte de la página (data-open-help), con un tema ya elegido si lo trae (data-help-topic). Sin este archivo, el
// enlace lleva a «Escríbenos» de la portada.
document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-open-help]');
    if (!link) return;
    event.preventDefault();
    if (link.dataset.helpTopic) chooseTopic(panel.querySelector('form[data-feedback]'), link.dataset.helpTopic);
    openHelp();
    opener = link;
});

export function renderHelpChat(locale) {
    language = locale;
    widget.querySelector('.help-label').textContent = tr('Ayuda', 'Help');
    widget.querySelector('#solara-help-title').textContent = tr('Escríbenos', 'Write to us');
    close.textContent = tr('Cerrar', 'Close');
    drawFeedback(widget.querySelector('#help-pane-write'), feedbackForm('help'));
}
