// Las flechas para hojear un cuaderno del campus: las usan «Mis salidas» y «Mis notas».
import { tr } from './ui.js';

// `at`: la página a la vista, desde 0. `more`: botones que van al lado (agregar o quitar una página).
export const turner = (at, total, label, { icon, more = '' }) => `<nav class="book-turn" aria-label="${tr('Hojas del cuaderno', 'Notebook pages')}"><button class="book-arrow" type="button" data-turn="-1"${at > 0 ? '' : ' disabled'} aria-label="${tr('Página anterior', 'Previous page')}">${icon('back')}</button>
        <span role="status">${label}</span><button class="book-arrow" type="button" data-turn="1"${at < total - 1 ? '' : ' disabled'} aria-label="${tr('Página siguiente', 'Next page')}">${icon('arrow')}</button>${more}</nav>`;
export const placeText = (at, total) => tr(`Página ${at + 1} de ${total}`, `Page ${at + 1} of ${total}`);
// Al pasar la hoja, el teclado sigue en la misma flecha o, si ya no hay más hacia ese lado, en la otra.
export function keepArrow(root, step) {
    const [same, other] = [step, -step].map((way) => root?.querySelector(`[data-turn="${way}"]`));
    (same?.disabled ? other : same)?.focus({ preventScroll: true });
}
