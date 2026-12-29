// Menú lateral: mientras quede algo más abajo se ve una flecha encima del pie fijo («Configuración» y «Cerrar sesión»).
// El menú ya se recorre entero con el teclado, así que la flecha es solo para quien usa el ratón o el dedo.
import { $ } from './ui.js';
import { calm } from './motion.js';

export function setupSideMenu() {
    const side = $('campus-side');
    const foot = side?.querySelector('.campus-side-foot');
    if (!foot) return;
    const more = document.createElement('div');
    more.className = 'campus-side-more';
    more.hidden = true;
    more.innerHTML = '<button type="button" tabindex="-1" aria-hidden="true"><svg class="cp-icon" viewBox="0 0 24 24"><path d="m6 9.5 6 6 6-6"/></svg></button>';
    foot.before(more);
    const check = () => {
        side.style.setProperty('--side-foot-h', `${foot.offsetHeight}px`);
        more.hidden = side.scrollHeight - side.clientHeight - side.scrollTop < 12;
    };
    more.firstElementChild.addEventListener('click', () => side.scrollBy({ top: side.clientHeight * 0.6, behavior: calm() ? 'auto' : 'smooth' }));
    side.addEventListener('scroll', check, { passive: true });
    const watch = new ResizeObserver(check);
    for (const node of [side, foot, ...side.querySelectorAll('.campus-nav'), side.querySelector('.campus-side-courses')]) if (node) watch.observe(node);
    check();
}
