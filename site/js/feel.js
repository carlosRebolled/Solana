// Respuestas pequeñas de la página: números que cambian, textos que se relevan, un campo que avisa y un botón que está trabajando.
// El texto nuevo se escribe de una vez, así un lector de pantalla y las pruebas leen siempre lo definitivo; lo que se anima es
// solo cómo se ve. Con «Detener animaciones» o menos movimiento en el sistema, no se mueve nada.
import { calm } from './motion.js';

const still = (node) => calm() || !node.animate || !node.getClientRects().length;

// Cambia un número: cada cifra entra un poco después de la anterior.
export function popNumber(node, text) {
    if (node.textContent === text) return;
    const before = node.textContent;
    node.textContent = text;
    if (!before || still(node)) return;
    const parts = [...text].map((char) => Object.assign(document.createElement('span'), { textContent: char }));
    for (const part of parts) part.style.cssText = 'display:inline-block;white-space:pre';
    // Juntas en un renglón: sueltas, el número se podría partir a la mitad.
    const row = document.createElement('span');
    row.style.whiteSpace = 'nowrap';
    row.append(...parts);
    node.replaceChildren(row);
    const digits = parts.filter((part) => /\d/.test(part.textContent));
    const moves = digits.map((part, index) => part.animate(
        [{ transform: 'translateY(.45em)', opacity: 0 }, { transform: 'translateY(-.06em)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }],
        { duration: 260, delay: index * 34, easing: 'ease-out', fill: 'backwards' }
    ).finished);
    // Al terminar queda el texto simple, salvo que ya se haya escrito otro.
    Promise.all(moves).catch(() => { /* se escribió otro número */ }).then(() => { if (row.parentNode === node) node.textContent = text; });
}

// Releva un texto por otro sin golpe.
export function swapText(node, text) {
    if (node.textContent === text) return;
    const before = node.textContent;
    node.textContent = text;
    if (!before || still(node)) return;
    node.animate([{ opacity: 0, transform: 'translateY(4px)', filter: 'blur(2px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 210, easing: 'ease-out' });
}

// Un «no» corto con el campo que tiene el error. El mensaje escrito sigue siendo lo que explica qué pasa.
export function shake(node) {
    if (!node || still(node)) return;
    node.animate([0, -5, 5, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340, easing: 'ease-in-out' });
}

// Un lector de pantalla no lee el texto nuevo de un botón apagado: se lo dice un renglón escondido, uno solo para toda la página. Espera medio
// segundo, así con una respuesta rápida solo se lee el resultado, y después se quita. Va dentro de la ventana abierta: lo de afuera no se lee.
let note;
let said;
let noteTimer;
const hush = () => { clearTimeout(noteTimer); note?.remove(); };
function sayWorking(button, text) {
    if (note?.isConnected && said === text) return; // el mismo botón, dibujado otra vez
    hush();
    said = text;
    note = document.createElement('span');
    note.setAttribute('aria-live', 'polite');
    note.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    (button.closest('dialog') ?? document.body).append(note);
    noteTimer = setTimeout(() => { note.textContent = text; noteTimer = setTimeout(hush, 4000); }, 500);
}

// Un botón que está trabajando: lo dice en el momento, con un círculo que gira, y no se puede volver a tocar.
// Devuelve la función que lo deja como estaba (también el foco): va siempre en un `finally`. Si el botón lleva un ícono, el texto que
// cambia es el de su [data-label] o, sin él, todo su contenido, que vuelve igual. `text` puede ser una función: si cambia el idioma mientras
// se espera, se escribe otra vez (y un botón con data-es y data-en vuelve en el idioma nuevo).
export function working(button, words) {
    if (button.getAttribute('aria-busy') === 'true') return () => {};
    const text = typeof words === 'function' ? words() : words;
    const label = button.querySelector('[data-label], #pay-label') ?? button;
    const before = [...label.childNodes];
    const writing = document.createTextNode(text);
    const wasOff = button.disabled;
    const focused = document.activeElement === button;
    button.style.minWidth = `${button.offsetWidth}px`; // el texto cambia sin que se mueva lo de al lado
    button.classList.add('is-working');
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    label.replaceChildren(writing);
    sayWorking(button, text);
    const again = () => { writing.data = words(); button.disabled = true; label.replaceChildren(writing); };
    if (typeof words === 'function') document.addEventListener('solara:language', again);
    return () => {
        document.removeEventListener('solara:language', again);
        if (said === text) hush();
        button.style.minWidth = '';
        button.classList.remove('is-working');
        button.removeAttribute('aria-busy');
        button.disabled = wasOff;
        if (writing.parentNode === label) label.replaceChildren(...before); // salvo que ya se haya escrito otro texto
        if (label.dataset.es) label.textContent = label.dataset[document.documentElement.lang === 'en' ? 'en' : 'es'];
        if (focused && document.activeElement === document.body) button.focus({ preventScroll: true });
    };
}

// El aviso que sale debajo de un campo empuja lo que sigue: si se salió tocando justo ahí, el toque caía en otro lugar y se perdía. Por eso
// espera a que se suelte y a que lo tocado haga lo suyo.
let pressed = false;
if (globalThis.document?.addEventListener) {
    document.addEventListener('pointerdown', () => { pressed = true; }, true);
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { pressed = false; }, true);
}
function afterPress(run) {
    if (!pressed) { setTimeout(run); return; }
    const later = () => { for (const type of ['pointerup', 'pointercancel']) document.removeEventListener(type, later); setTimeout(run); };
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, later);
}

// Al salir de un campo con algo escrito y mal se avisa ahí mismo, sin mover el foco; vacío no se reclama hasta enviar.
// `problem(input)` devuelve el texto del error, o '' si está bien; `show(input, texto)` lo pone junto al campo. Si mientras tanto el campo
// se corrigió, ya no está a la vista o ya tiene su aviso, no se dice nada.
export function checkOnLeave(root, problem, show) {
    root.addEventListener('change', ({ target }) => {
        if (!target.matches?.('input:not([type="checkbox"], [type="radio"]), textarea') || !target.value.trim() || !problem(target)) return;
        afterPress(() => {
            if (!target.checkVisibility() || target.getAttribute('aria-invalid') === 'true' || !target.value.trim()) return;
            const text = problem(target);
            if (text) { show(target, text); shake(target); }
        });
    });
}

// Vacía un campo: el texto se desvanece donde estaba y el campo queda listo, con el foco.
export function clearField(input) {
    if (input.value && !still(input)) {
        const box = input.getBoundingClientRect();
        const style = getComputedStyle(input);
        const ghost = Object.assign(document.createElement('span'), { textContent: input.value });
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.cssText = `position:fixed;z-index:99;top:${box.top}px;left:${box.left}px;box-sizing:border-box;width:${box.width}px;height:${box.height}px;padding:0 ${style.paddingRight} 0 ${style.paddingLeft};overflow:hidden;color:${style.color};font:${style.font};line-height:${box.height}px;white-space:pre;pointer-events:none`;
        (input.closest('dialog') ?? document.body).append(ghost);
        ghost.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(4px)' }], { duration: 180, easing: 'ease-out' }).finished.finally(() => ghost.remove());
    }
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
}
