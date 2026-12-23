// Modos de color: oscuro (el de siempre), negro, café y claro. El botón va a la derecha del encabezado,
// junto al carrito (junto al idioma donde no hay carrito, y en la barra del panel). Al presionarlo
// se abre un menú pequeño para escoger el modo. La elección se guarda en el navegador y
// theme-init.js la aplica antes de pintar la página. Los colores están en theme.css.
const KEY = 'solara-theme';
const root = () => document.documentElement;

export const THEMES = ['dark', 'black', 'brown', 'light'];
const valid = (theme) => (THEMES.includes(theme) ? theme : 'dark');
export const currentTheme = () => valid(root().dataset.theme);

// Sin animación si la persona pidió menos movimiento (en su sistema o en «Detener animaciones»).
export const calm = () => root().hasAttribute('data-a11y-calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Cambia el modo con una transición suave: los colores se funden en menos de medio segundo, sin
// bloquear la página (se puede tocar otro modo enseguida; cuenta el último). No se usa una animación
// en círculo (View Transitions) porque mientras dura la página no recibe clics.
let fadeTimer = null;
export function setTheme(theme) {
    const next = valid(theme);
    if (next !== currentTheme() && !calm()) {
        root().classList.add('theme-fading');
        clearTimeout(fadeTimer);
        fadeTimer = setTimeout(() => root().classList.remove('theme-fading'), 450);
    }
    root().dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* sin almacenamiento: dura hasta recargar */ }
    document.dispatchEvent(new CustomEvent('solara:theme', { detail: next }));
}

const svg = (body) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${body}</svg>`;
const ICONS = {
    dark: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
    black: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
    brown: svg('<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M11 3.5v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
    light: svg('<circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>')
};
const NAMES = { dark: ['Oscuro', 'Dark'], black: ['Negro', 'Black'], brown: ['Café', 'Brown'], light: ['Claro', 'Light'] };
const TITLE = ['Modo de color', 'Color mode'];

let pickText = (pair) => pair[0];
const button = () => document.getElementById('theme-toggle');
const menu = () => document.getElementById('theme-menu');

function closeMenu(focusButton = false) {
    const list = menu();
    if (!list || list.hidden) return;
    list.hidden = true;
    button()?.setAttribute('aria-expanded', 'false');
    if (focusButton) button()?.focus();
}

// El menú va al final de <body> (con posición fija bajo el botón) para no mover los botones del
// encabezado: el de accesibilidad sigue justo después de este.
function drawMenu() {
    let list = menu();
    if (!list) {
        list = document.createElement('div');
        list.id = 'theme-menu';
        list.className = 'theme-menu';
        list.setAttribute('role', 'menu');
        list.hidden = true;
        list.addEventListener('click', (event) => {
            const item = event.target.closest('[data-theme-option]');
            if (!item) return;
            setTheme(item.dataset.themeOption);
            closeMenu(true);
        });
        list.addEventListener('keydown', (event) => {
            const items = [...list.querySelectorAll('[role="menuitemradio"]')];
            const at = items.indexOf(document.activeElement);
            const moves = { ArrowDown: 1, ArrowUp: -1, Home: -at, End: items.length - 1 - at };
            if (event.key in moves) {
                event.preventDefault();
                items[(at + moves[event.key] + items.length) % items.length].focus();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu(true);
            } else if (event.key === 'Tab') closeMenu();
        });
        document.body.append(list);
    }
    const now = currentTheme();
    list.setAttribute('aria-label', pickText(TITLE));
    list.innerHTML = THEMES.map((theme) => `<button type="button" role="menuitemradio" aria-checked="${theme === now}" data-theme-option="${theme}">${ICONS[theme]}<span>${pickText(NAMES[theme])}</span></button>`).join('');
    return list;
}

function openMenu() {
    const list = drawMenu();
    const box = button().getBoundingClientRect();
    list.hidden = false;
    // Abre hacia abajo; si no cabe (por ejemplo, al pie de una barra lateral), hacia arriba. Si tampoco
    // cabe arriba, usa el lado con más espacio y se desplaza por dentro.
    list.style.maxHeight = '';
    const below = innerHeight - box.bottom - 16;
    const above = box.top - 16;
    const height = list.offsetHeight;
    const up = height > below && above > below;
    if (height > Math.max(below, above)) list.style.maxHeight = `${Math.max(below, above)}px`;
    list.style.top = `${Math.round(up ? box.top - 8 - list.offsetHeight : box.bottom + 8)}px`;
    list.style.left = `${Math.round(Math.max(8, Math.min(box.right - list.offsetWidth, innerWidth - list.offsetWidth - 8)))}px`;
    button().setAttribute('aria-expanded', 'true');
    (list.querySelector('[aria-checked="true"]') ?? list.querySelector('button')).focus();
}

// Pone (o actualiza) el botón justo después de `anchor`. `pick` elige el texto según el idioma.
export function renderThemeToggle(anchor, pick = (pair) => pair[0]) {
    if (!anchor) return null;
    pickText = pick;
    let toggle = button();
    if (!toggle) {
        toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.id = 'theme-toggle';
        toggle.className = 'theme-toggle';
        toggle.setAttribute('aria-haspopup', 'menu');
        toggle.setAttribute('aria-controls', 'theme-menu');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.addEventListener('click', () => (menu()?.hidden === false ? closeMenu() : openMenu()));
        anchor.after(toggle);
    }
    const now = currentTheme();
    const label = `${pick(TITLE)}: ${pick(NAMES[now])}`;
    toggle.innerHTML = ICONS[now];
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    if (menu()) drawMenu();
    return toggle;
}

// Se cierra al tocar fuera, al cambiar el tamaño de la ventana o al desplazarse.
document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest?.('#theme-menu, #theme-toggle')) closeMenu();
});
addEventListener('resize', () => closeMenu());
addEventListener('scroll', () => closeMenu(), { passive: true });

// Si se cambia el modo en otra pestaña, esta también cambia.
addEventListener('storage', ({ key, newValue }) => {
    if (key !== KEY) return;
    root().dataset.theme = valid(newValue);
    document.dispatchEvent(new CustomEvent('solara:theme', { detail: root().dataset.theme }));
});
