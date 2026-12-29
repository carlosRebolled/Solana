// Campus en el celular (640 px o menos): la barra de arriba con «volver» y el título al bajar, el menú a pantalla completa, la
// barra de abajo y lo que la pantalla necesita saber para acomodarse. Los estilos van en css/celular-*.css. En la tableta y la
// computadora no cambia nada: todo lo de aquí pregunta antes por el ancho, y lo que dibuja lleva la clase «solo-celular».
import { campusAddress } from './addresses.js';
import { $, tr, esc } from './ui.js';
import { calm } from './motion.js';
import './phone-keyboard.js';

// El mismo corte que las hojas css/celular-*.css. Al imprimir no se cumple: el papel usa el diseño de siempre.
const phone = matchMedia('screen and (max-width: 640px)');
export const isPhone = () => phone.matches;

const svg = (path) => `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const [BACK, NEXT] = [svg('<path d="m14.5 6-6 6 6 6"/>'), svg('<path d="m9.5 6 6 6-6 6"/>')];
const bar = () => document.querySelector('.campus-top');
const toTop = () => scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });

// Páginas que están dentro de una sección: la ficha de un curso, una salida y una tarea abierta.
const parentOf = ({ view, id }) => (view === 'tarea' ? 'tareas' : id && ['catalogo', 'salidas'].includes(view) ? view : '');

/** Barra de arriba, después de dibujar una sección. `names`: el nombre de cada sección. */
export function paintPhoneTop(route, names) {
    const [home, back] = [bar().querySelector('.campus-top-home'), $('campus-back')];
    watcher?.disconnect();
    if (!isPhone() || !back) return;
    const parent = parentOf(route);
    home.hidden = Boolean(parent);
    back.hidden = !parent;
    if (parent) {
        back.href = campusAddress(`#${parent}`);
        back.innerHTML = `${BACK}<span><span class="sr-only">${tr('Volver a', 'Back to')} </span>${esc(names[parent])}</span>`;
    }
    delete bar().dataset.titled;
    $('campus-top-title').textContent = '';
    if (route.view !== 'inicio') watchTitle(); // en Inicio queda la marca
}

// El título de la página pasa a la barra cuando ya no se ve (o si la sección no lo muestra, como el chat). Hay secciones que se
// vuelven a dibujar con lo que llega del servidor: si el título que se miraba ya no está en la página, se mira el nuevo.
let watcher = null;
let watched = null;
function watchTitle() {
    watcher?.disconnect();
    watched = $('view-title');
    if (!watched) return;
    const top = Math.round(parseFloat(getComputedStyle(bar()).top) || 0) + bar().offsetHeight;
    watcher = new IntersectionObserver((entries) => {
        const { target, isIntersecting, boundingClientRect: { height, bottom } } = entries[entries.length - 1];
        if (!target.isConnected) { watchTitle(); return; }
        $('campus-top-title').textContent = target.textContent.trim();
        bar().toggleAttribute('data-titled', height <= 2 || (!isIntersecting && bottom <= top + 1));
    }, { rootMargin: `-${top}px 0px 0px 0px` });
    watcher.observe(watched);
}

/** La cuenta, arriba del menú: el nombre lleva al perfil, y la racha y los créditos a sus secciones. */
export function paintPhoneMenu({ avatar, name, chips, current }) {
    const box = $('campus-side-user');
    if (box) box.innerHTML = `<a href="#profile"${current ? ' aria-current="page"' : ''}>${avatar}<span><strong>${esc(name)}</strong><small>${tr('Ver mi perfil', 'View my profile')}</small></span>${NEXT}</a><div class="campus-chips-row">${chips}</div>`;
}

/** El menú ocupa la pantalla: lo de atrás se queda quieto y fuera del teclado y del lector de pantalla. */
export function holdPage(open) {
    const hold = open && isPhone();
    document.querySelector('.campus-body').inert = hold;
    document.documentElement.classList.toggle('has-campus-menu', hold);
}

/**
 * Se prepara una vez. `setMenu(abierto)` abre y cierra el menú, `focusMenu` devuelve el foco al botón que lo abrió y
 * `resized` acomoda la página cuando la pantalla pasa a medida de celular o deja de tenerla (por ejemplo, al girarla).
 */
export function setupPhone({ setMenu, focusMenu, resized }) {
    const open = () => document.body.classList.contains('campus-menu-open');
    $('campus-side-close')?.addEventListener('click', () => { setMenu(false); focusMenu(); });
    document.addEventListener('click', (event) => {
        if (!isPhone()) return;
        // La Ayuda se abre encima del menú: el menú se cierra para no dejar dos cosas abiertas. (Va antes de lo siguiente porque
        // quien la abre, en ui.js, ya marcó el clic como atendido.)
        if (open() && event.target.closest('#campus-side [data-open-help]')) { setMenu(false); return; }
        if (event.defaultPrevented) return;
        // Tocar la sección en la que ya se está no cambia la dirección: cierra el menú o sube al principio.
        const link = event.target.closest('#campus-side a[href^="#"], #campus-tabbar a, .campus-top-home');
        if (!link || link.getAttribute('href') !== (location.hash || '#home')) return;
        if (open()) { setMenu(false); focusMenu(); }
        toTop();
    });
    // Con la página arriba del todo, la barra se funde con ella; al bajar se separa con una línea.
    const scrolled = () => {
        bar().toggleAttribute('data-scrolled', scrollY > 6);
        if (watched && !watched.isConnected && isPhone() && $('campus-main').dataset.view !== 'inicio') watchTitle();
    };
    addEventListener('scroll', scrolled, { passive: true });
    scrolled();
    // Safari solo muestra que algo se está tocando (:active) si la página escucha los toques.
    document.addEventListener('touchstart', () => {}, { passive: true });
    // La página llega hasta los bordes de la pantalla (lo fijo abajo suma el margen del teléfono), y la barra del navegador
    // toma el color del encabezado.
    const view = document.querySelector('meta[name="viewport"]');
    const color = Object.assign(document.createElement('meta'), { name: 'theme-color' });
    const dress = () => {
        view.content = `width=device-width, initial-scale=1${isPhone() ? ', viewport-fit=cover' : ''}`;
        if (!isPhone()) { color.remove(); return; }
        color.content = getComputedStyle(bar()).backgroundColor;
        document.head.append(color);
    };
    dress();
    document.addEventListener('solara:theme', () => setTimeout(dress, 500)); // cuando el color nuevo terminó de aparecer
    phone.addEventListener('change', () => { setMenu(false); dress(); resized(); });
}
