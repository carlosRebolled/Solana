// Avisos emergentes del campus y del panel. Cada uno lleva su ícono, una línea con el tiempo que le queda y una equis
// para cerrarlo. Se detienen mientras se leen (ratón encima, teclado adentro o la pestaña en segundo plano).
const ICONS = {
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    done: '<circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.7 2.7L16 9.6"/>',
    badge: '<circle cx="12" cy="9" r="5.5"/><path d="m8.6 13.6-1.3 7 4.7-2.6 4.7 2.6-1.3-7"/>',
    credits: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.4-1-1.4-1.6-2.8-1.6-1.6 0-2.8.8-2.8 2.1 0 3 5.8 1.4 5.8 4.4 0 1.4-1.3 2.3-3 2.3-1.5 0-2.7-.7-3.1-1.8M12 6v12"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    error: '<path d="M12 4 2.8 19.5h18.4Z"/><path d="M12 10v4.5M12 17h.01"/>'
};
const MAX = 3;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Muestra un aviso en `box`. `html` y `title` ya van escapados por quien llama.
 * `tone`: info, done, badge, credits, bell o error. `key`: si ya hay un aviso con esa clave se actualiza en vez de
 * repetirse. `seconds`: cuánto dura (si no se dice, según lo largo del texto). `className`: la clase de cada aviso.
 */
export function showToast(box, { html = '', title = '', tone = 'info', key = '', seconds = 0, className = 'campus-toast', closeLabel = 'Cerrar' }) {
    if (!box) return null;
    const mark = key || `${title}|${html}`;
    const same = [...box.children].find((node) => node.dataset.key === mark && !node.dataset.leaving);
    const node = same ?? document.createElement('div');
    node.className = className;
    node.dataset.tone = tone;
    node.dataset.key = mark;
    // Sin espacios entre las partes: el texto del aviso es solo el mensaje.
    node.innerHTML = [`<span class="toast-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[tone] ?? ICONS.info}</svg></span>`,
        `<div class="toast-body">${title ? `<strong class="toast-title">${title}</strong>` : ''}${html ? `<span>${html}</span>` : ''}</div>`,
        `<button class="toast-close" type="button" aria-label="${closeLabel}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>`,
        '<i class="toast-time" aria-hidden="true"></i>'].join('');
    node.timer?.cancel();

    const close = () => {
        if (node.dataset.leaving) return;
        node.dataset.leaving = 'true';
        node.timer?.cancel();
        if (calm()) { node.remove(); return; }
        node.animate([{ opacity: 1, height: `${node.offsetHeight}px` }, { opacity: 0, height: '0px', paddingBlock: '0px', marginBlock: '-5px' }], { duration: 220, easing: 'ease-in' }).onfinish = () => node.remove();
    };
    // La misma línea que se acorta es el reloj: así lo que se ve y lo que falta son siempre lo mismo.
    const words = node.querySelector('.toast-body').textContent.length;
    node.timer = node.querySelector('.toast-time').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: (seconds || Math.min(14, Math.max(5, words * 0.07))) * 1000, fill: 'forwards' });
    node.timer.onfinish = close;
    node.closeToast = close;
    if (same) { if (!calm()) node.animate([{ transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 220 }); return node; }

    node.addEventListener('click', (event) => { if (event.target.closest('.toast-close, a[href]')) close(); });
    // En el teléfono también se quita deslizándolo hacia un lado.
    let from = null;
    node.addEventListener('pointerdown', (event) => { if (event.pointerType === 'touch') from = event.clientX; });
    node.addEventListener('pointermove', (event) => { if (from !== null) node.style.transform = `translateX(${event.clientX - from}px)`; });
    for (const type of ['pointerup', 'pointercancel']) node.addEventListener(type, (event) => { if (from === null) return; const moved = Math.abs(event.clientX - from); from = null; node.style.transform = ''; if (type === 'pointerup' && moved > 80) close(); });
    watch(box);
    place(box);
    box.append(node);
    if (!calm()) node.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    [...box.children].filter((item) => !item.dataset.leaving).slice(0, -MAX).forEach((item) => item.remove());
    hold(box);
    return node;
}

// Con una ventana abierta la pila pasa adentro: si no, quedaría tapada, sin poder tocarla y sin que se lea en voz alta.
function place(box) {
    const dialog = [...document.querySelectorAll('dialog:modal')].at(-1);
    if (box.parentElement === (dialog ?? document.body)) return;
    (dialog ?? document.body).append(box);
    dialog?.addEventListener('close', () => { if (box.parentElement === dialog) place(box); }, { once: true });
}

// Detiene o sigue el reloj de todos los avisos de la pila a la vez.
const reading = (box) => document.hidden || box.matches(':hover') || box.contains(document.activeElement);
function hold(box) {
    const stop = reading(box);
    for (const node of box.children) { if (node.dataset.leaving || !node.timer) continue; if (stop) node.timer.pause(); else if (node.timer.playState === 'paused') node.timer.play(); }
}
function watch(box) {
    if (box.dataset.watched) return;
    box.dataset.watched = 'true';
    const later = () => setTimeout(() => hold(box), 0);
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) box.addEventListener(type, later);
    document.addEventListener('visibilitychange', later);
}
