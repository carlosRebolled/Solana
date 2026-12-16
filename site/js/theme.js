// Modo claro y modo oscuro: el botón sol/luna que va a la derecha del encabezado, junto al carrito
// (junto al idioma donde no hay carrito, y en la barra del panel). La elección se guarda en el
// navegador y theme-init.js la aplica antes de pintar la página. Los colores están en theme.css.
const KEY = 'solara-theme';
const root = () => document.documentElement;

export const currentTheme = () => (root().dataset.theme === 'light' ? 'light' : 'dark');

export function setTheme(theme) {
    root().dataset.theme = theme === 'light' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, root().dataset.theme); } catch { /* sin almacenamiento: dura hasta recargar */ }
    document.dispatchEvent(new CustomEvent('solara:theme', { detail: root().dataset.theme }));
}

const sun = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const moon = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

// Textos del botón: dice a qué modo se cambia. `labels` = [en modo oscuro, en modo claro].
const DEFAULT_LABELS = [['Cambiar a modo claro', 'Switch to light mode'], ['Cambiar a modo oscuro', 'Switch to dark mode']];

// Pone (o actualiza) el botón justo después de `anchor`. `pick` elige el texto según el idioma.
export function renderThemeToggle(anchor, pick = (pair) => pair[0], labels = DEFAULT_LABELS) {
    if (!anchor) return null;
    let button = document.getElementById('theme-toggle');
    if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.id = 'theme-toggle';
        button.className = 'theme-toggle';
        button.addEventListener('click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
        anchor.after(button);
    }
    const dark = currentTheme() === 'dark';
    const label = pick(labels[dark ? 0 : 1]);
    button.innerHTML = dark ? sun : moon;
    button.setAttribute('aria-label', label);
    button.title = label;
    return button;
}

// Si se cambia el modo en otra pestaña, esta también cambia.
addEventListener('storage', ({ key, newValue }) => {
    if (key !== KEY) return;
    root().dataset.theme = newValue === 'light' ? 'light' : 'dark';
    document.dispatchEvent(new CustomEvent('solara:theme', { detail: root().dataset.theme }));
});
