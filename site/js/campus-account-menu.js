// Menú de la cuenta del campus: se abre al tocar tu nombre, arriba a la derecha, con lo mismo que el de la página principal (ui.js).
// El nombre sigue siendo un enlace a «Mi perfil»: con Ctrl, Mayús o el botón del medio se abre en otra pestaña.
import { account } from './data.js';
import { $, tr, onLanguage } from './ui.js';

const menu = Object.assign(document.createElement('div'), { id: 'campus-account-menu', className: 'account-menu fx-drop', hidden: true });
menu.setAttribute('role', 'group');
const link = () => document.querySelector('#campus-user .campus-user-link');
const items = () => [...menu.querySelectorAll('a, button')];
const LINKS = [['#profile', 'Mi perfil', 'My profile'], ['#courses', 'Mis cursos', 'My courses'], ['#notifications', 'Notificaciones', 'Notifications'],
    ['#credits', 'Mis créditos', 'My credits'], ['#billing', 'Pagos y facturación', 'Payments and billing'], ['./', 'Página principal', 'Main page']];

/** Los atributos del enlace con el nombre. Se vuelve a dibujar con cada vista, también con el menú abierto. */
export const accountLinkState = () => `aria-expanded="${!menu.hidden}" aria-controls="${menu.id}"`;

function draw() {
    menu.setAttribute('aria-label', tr('Menú de la cuenta', 'Account menu'));
    const unread = account.unread ? ` <span class="account-menu-count"><span aria-hidden="true">${account.unread > 99 ? '99+' : account.unread}</span><span class="sr-only">${tr(`${account.unread} sin leer`, `${account.unread} unread`)}</span></span>` : '';
    menu.innerHTML = `<ul>${LINKS.map(([href, es, en]) => `<li><a href="${href}">${tr(es, en)}${href === '#notifications' ? unread : ''}</a></li>`).join('')}
        <li><button type="button" data-account-logout>${tr('Cerrar sesión', 'Sign out')}</button></li></ul>`;
}

function setOpen(open, { focus = true } = {}) {
    if (open !== menu.hidden) return;
    if (open) draw();
    menu.hidden = !open;
    link()?.setAttribute('aria-expanded', String(open));
    if (focus) (open ? items()[0] : link())?.focus();
}

export function setupAccountMenu() {
    $('campus-user').after(menu);
    onLanguage(() => { if (!menu.hidden) draw(); });
    const outside = (node) => !menu.contains(node) && !link()?.contains(node);
    document.addEventListener('click', (event) => {
        if (link()?.contains(event.target)) {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            setOpen(menu.hidden);
        } else if (event.target.closest('[data-account-logout]')) {
            // El mismo botón del menú de la izquierda: guarda lo pendiente y pregunta por los cambios sin guardar.
            setOpen(false);
            $('campus-logout').click();
        } else if (outside(event.target) || event.target.closest('a')) setOpen(false, { focus: false });
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { setOpen(false); return; }
        if (document.activeElement === link() && [' ', 'ArrowDown'].includes(event.key)) {
            event.preventDefault();
            if (menu.hidden) setOpen(true); else if (event.key === ' ') setOpen(false); else items()[0].focus();
            return;
        }
        if (!menu.contains(document.activeElement)) return;
        const all = items();
        const index = all.indexOf(document.activeElement);
        const next = { ArrowDown: (index + 1) % all.length, ArrowUp: (index - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        all[next].focus();
    });
    // Al salir con Tab se cierra. Tocar un espacio vacío del menú deja el foco en la página: eso no lo cierra.
    menu.addEventListener('focusout', () => requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active !== document.body && outside(active)) setOpen(false, { focus: false });
    }));
}
