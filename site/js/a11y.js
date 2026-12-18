// Ajustes de accesibilidad: el botón con la figura de una persona que va junto al botón de modo
// claro/oscuro, y la ventana donde cada quien elige cómo quiere ver la página (texto grande, alto
// contraste, blanco y negro, daltonismo, lectura fácil, modo enfoque para TDAH, sin animaciones…).
// La elección se guarda en el navegador («solara-a11y») y theme-init.js la aplica antes de pintar
// como atributos <html data-a11y-…>. Los estilos de cada ajuste están en a11y.css.
const KEY = 'solara-a11y';
// Tamaño del texto a la medida (control deslizante de «Configuración»), en % de lo normal. «Grande» y
// «Muy grande» equivalen a 120 y 140. Normal (100) es lo más pequeño posible.
export const SCALE = { min: 100, max: 175, step: 5 };
export const TEXT_SCALE = { normal: 100, large: 120, xlarge: 140 };
const validScale = (value) => Number.isInteger(value) && value > SCALE.min && value <= SCALE.max && value % SCALE.step === 0;
const root = () => document.documentElement;

// Cada ajuste: `choices` = elegir uno (el primero es el normal); sin `choices` = sí o no.
export const SETTINGS = [
    { group: ['Texto', 'Text'], items: [
        { key: 'text', label: ['Tamaño del texto', 'Text size'], choices: [['normal', ['Normal', 'Normal']], ['large', ['Grande', 'Large']], ['xlarge', ['Muy grande', 'Extra large']]] },
        { key: 'readable', label: ['Lectura fácil (dislexia)', 'Easy reading (dyslexia)'], hint: ['Letra sencilla y más espacio entre letras, palabras y líneas.', 'Plain font and more space between letters, words and lines.'] },
        { key: 'links', label: ['Resaltar enlaces y botones', 'Highlight links and buttons'], hint: ['Subraya los enlaces y marca el borde de los botones.', 'Underlines links and outlines buttons.'] }
    ] },
    { group: ['Colores', 'Colors'], items: [
        { key: 'colors', label: ['Colores de la página', 'Page colors'], choices: [['normal', ['Normales', 'Normal']], ['contrast', ['Alto contraste', 'High contrast']], ['gray', ['Blanco y negro', 'Black and white']]] },
        { key: 'vision', label: ['Daltonismo: ¿qué color te cuesta distinguir?', 'Color blindness: which color is hard to tell apart?'], hint: ['Ajusta los colores para que se diferencien mejor.', 'Adjusts colors so they are easier to tell apart.'], choices: [['normal', ['Ninguno', 'None']], ['protan', ['Rojo', 'Red']], ['deutan', ['Verde', 'Green']], ['tritan', ['Azul y amarillo', 'Blue and yellow']]] }
    ] },
    { group: ['Concentración y movimiento', 'Focus and motion'], items: [
        { key: 'mask', label: ['Modo enfoque (TDAH)', 'Focus mode (ADHD)'], hint: ['Oscurece la página y deja a la vista solo la franja que estás leyendo. También detiene las animaciones.', 'Dims the page and leaves only the strip you are reading in view. It also stops animations.'] },
        { key: 'guide', label: ['Guía de lectura', 'Reading guide'], hint: ['Una línea que sigue al ratón para no perder el renglón.', 'A line that follows the mouse so you do not lose your place.'] },
        { key: 'calm', label: ['Detener animaciones', 'Stop animations'], hint: ['Quita los movimientos y pausa los videos que empiezan solos. Útil si el movimiento te marea o tienes epilepsia.', 'Removes motion and pauses videos that play on their own. Helpful if motion makes you dizzy or you have epilepsy.'] }
    ] },
    { group: ['Navegación', 'Navigation'], items: [
        { key: 'cursor', label: ['Cursor grande', 'Large cursor'] },
        { key: 'focus', label: ['Marcar bien dónde está el teclado', 'Strong keyboard focus'], hint: ['Un recuadro grueso en lo que está activo al moverte con la tecla Tab.', 'A thick outline on the active item when you move with the Tab key.'] }
    ] }
];

// Perfiles: cada uno es un conjunto fijo de ajustes que suelen ayudar en ese caso. Se usa uno a la
// vez: elegirlo deja exactamente sus ajustes (y todo lo demás en normal).
export const PROFILES = [
    { id: 'vision', label: ['Baja visión', 'Low vision'], set: { text: 'large', colors: 'contrast', links: true, cursor: true, focus: true } },
    { id: 'adhd', label: ['TDAH', 'ADHD'], set: { mask: true, calm: true } },
    { id: 'dyslexia', label: ['Dislexia', 'Dyslexia'], set: { readable: true, guide: true } },
    { id: 'motion', label: ['Epilepsia o mareo', 'Epilepsy or motion sickness'], set: { calm: true } },
    { id: 'keyboard', label: ['Uso con teclado', 'Keyboard use'], set: { focus: true, links: true } }
];

const ITEMS = SETTINGS.flatMap((section) => section.items);
const DEFAULT = (item) => (item.choices ? 'normal' : false);

// Un perfil está activo solo si los ajustes son exactamente los suyos. Si la persona cambia algo a
// mano, ningún perfil queda activo: pasan a ser sus ajustes propios.
export function profileActive(profile, settings) {
    const current = cleanSettings(settings);
    const keys = Object.keys(current);
    return keys.length === Object.keys(profile.set).length && keys.every((key) => current[key] === profile.set[key]);
}

export const activeProfile = (settings) => PROFILES.find((profile) => profileActive(profile, settings)) ?? null;

// Botón de perfil: si no está activo, deja exactamente sus ajustes; si ya lo está, lo quita todo.
export const toggleProfile = (profile, settings) => (profileActive(profile, settings) ? {} : { ...profile.set });

// Deja solo ajustes conocidos y con valores válidos (lo guardado puede venir de otra versión).
export function cleanSettings(raw) {
    const clean = {};
    for (const item of ITEMS) {
        const value = raw?.[item.key];
        if (item.choices ? item.choices.some(([id]) => id === value) && value !== 'normal' : value === true) clean[item.key] = value;
    }
    // Un tamaño a la medida reemplaza a «Grande» o «Muy grande» (una sola fuente del tamaño).
    if (validScale(raw?.scale)) {
        clean.scale = raw.scale;
        delete clean.text;
    }
    return clean;
}

export function readSettings() {
    try { return cleanSettings(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {}; }
}

// Pasa los ajustes a <html> (lo mismo que hace theme-init.js al cargar) y prende o apaga lo que
// necesita JavaScript: la máscara de lectura, la guía y la pausa de videos.
export function applySettings(settings) {
    const known = new Set(ITEMS.map((item) => `data-a11y-${item.key}`).concat('data-a11y-scale'));
    for (const name of root().getAttributeNames()) if (name.startsWith('data-a11y-') && !known.has(name)) root().removeAttribute(name);
    for (const item of ITEMS) {
        const value = settings[item.key] ?? DEFAULT(item);
        const name = `data-a11y-${item.key}`;
        if (value === true) root().setAttribute(name, '');
        else if (value && value !== 'normal') root().setAttribute(name, value);
        else root().removeAttribute(name);
    }
    if (settings.scale) {
        root().setAttribute('data-a11y-scale', '');
        root().style.setProperty('--a11y-scale', String(settings.scale / 100));
    } else {
        root().removeAttribute('data-a11y-scale');
        root().style.removeProperty('--a11y-scale');
    }
    if (settings.vision) ensureColorFilters();
    syncReadingTools(settings);
    if (settings.calm || settings.mask) document.querySelectorAll('video[autoplay]').forEach((video) => video.pause());
}

export function saveSettings(settings) {
    const clean = cleanSettings(settings);
    try {
        if (Object.keys(clean).length) localStorage.setItem(KEY, JSON.stringify(clean));
        else localStorage.removeItem(KEY);
    } catch { /* sin almacenamiento: dura hasta recargar */ }
    applySettings(clean);
    document.dispatchEvent(new CustomEvent('solara:a11y', { detail: clean }));
    return clean;
}

// Corrección de color para daltonismo (método de Fidaner: la diferencia que la persona no percibe
// se pasa a los canales que sí distingue). Se usa con `filter: url(#a11y-protan)` en a11y.css.
const MATRICES = {
    protan: '1 0 0 0 0 0.479 0.477 0.044 0 0 0.597 -0.689 1.091 0 0 0 0 0 1 0',
    deutan: '1 0 0 0 0 0.163 0.725 0.112 0 0 0.455 -0.645 1.191 0 0 0 0 0 1 0',
    tritan: '0.741 -0.407 0.666 0 0 0.075 0.585 0.34 0 0 0 0 1 0 0 0 0 0 1 0'
};

function ensureColorFilters() {
    if (document.getElementById('a11y-filters')) return;
    const filters = Object.entries(MATRICES).map(([id, values]) => `<filter id="a11y-${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${values}"/></filter>`).join('');
    root().insertAdjacentHTML('beforeend', `<svg id="a11y-filters" aria-hidden="true" focusable="false" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">${filters}</svg>`);
}

// Máscara de lectura (modo enfoque) y guía de lectura: siguen al ratón y, con el teclado, al
// elemento activo. Van fuera de <body> para que el zoom del texto grande no las desplace.
let tools = null;
let lastY = innerHeight / 2;

function placeTools(y) {
    if (!tools) return;
    lastY = y;
    const band = Math.max(56, parseFloat(getComputedStyle(root()).fontSize) * 4.5);
    tools.top.style.height = `${Math.max(0, y - band / 2)}px`;
    tools.bottom.style.top = `${y + band / 2}px`;
    tools.guide.style.top = `${y + 12}px`;
}

// En el celular no hay ratón: la franja va donde se toca la pantalla.
const onPointer = (event) => placeTools(event.clientY);
// Solo el foco del teclado mueve la franja (no el que deja un toque o un clic).
const onFocus = (event) => {
    if (!event.target.matches?.(':focus-visible')) return;
    const rect = event.target.getBoundingClientRect?.();
    if (rect && rect.height) placeTools(rect.top + rect.height / 2);
};

function syncReadingTools(settings) {
    const needed = Boolean(settings.mask || settings.guide);
    if (needed && !tools) {
        const make = (className) => {
            const node = document.createElement('div');
            node.className = className;
            node.setAttribute('aria-hidden', 'true');
            root().append(node);
            return node;
        };
        tools = { top: make('a11y-mask a11y-mask-top'), bottom: make('a11y-mask a11y-mask-bottom'), guide: make('a11y-guide') };
        addEventListener('pointermove', onPointer, { passive: true });
        addEventListener('pointerdown', onPointer, { passive: true });
        document.addEventListener('focusin', onFocus);
        placeTools(lastY);
    } else if (!needed && tools) {
        Object.values(tools).forEach((node) => node.remove());
        tools = null;
        removeEventListener('pointermove', onPointer);
        removeEventListener('pointerdown', onPointer);
        document.removeEventListener('focusin', onFocus);
    }
}

// --- Botón y ventana ---

const icon = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="4.2" r="2.1" fill="currentColor"/><path d="M4.5 8.2c2.5.7 5 1 7.5 1s5-.3 7.5-1M12 9.4v5.1m0 0-3 6.8m3-6.8 3 6.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const esc = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// HTML de la ventana con los ajustes actuales marcados. `pick` elige el texto según el idioma.
export function dialogContent(settings, pick = (pair) => pair[0]) {
    const field = (item) => {
        const hint = item.hint ? `<small id="a11y-hint-${item.key}">${esc(pick(item.hint))}</small>` : '';
        const described = item.hint ? ` aria-describedby="a11y-hint-${item.key}"` : '';
        if (!item.choices) {
            return `<label class="a11y-switch"><input type="checkbox" name="${item.key}"${settings[item.key] ? ' checked' : ''}${described}><span class="a11y-switch-text"><strong>${esc(pick(item.label))}</strong>${hint}</span></label>`;
        }
        const current = settings[item.key] ?? (item.key === 'text' && settings.scale ? '' : 'normal');
        const options = item.choices.map(([id, label]) => `<label><input type="radio" name="${item.key}" value="${id}"${current === id ? ' checked' : ''}><span>${esc(pick(label))}</span></label>`).join('');
        return `<fieldset class="a11y-choice"${described}><legend>${esc(pick(item.label))}</legend><div class="a11y-options">${options}</div>${hint}</fieldset>`;
    };
    const profiles = PROFILES.map((profile) => `<button type="button" class="a11y-profile" data-profile="${profile.id}" aria-pressed="${profileActive(profile, settings)}">${esc(pick(profile.label))}</button>`).join('');
    return `<form method="dialog" class="a11y-form">
        <header class="a11y-head"><h2 id="a11y-title">${esc(pick(['Accesibilidad', 'Accessibility']))}</h2>
            <button type="submit" class="a11y-close" aria-label="${esc(pick(['Cerrar', 'Close']))}">×</button></header>
        <p class="a11y-intro">${esc(pick(['Elige cómo quieres ver la página. Los cambios se aplican al instante y se recuerdan en este navegador.', 'Choose how you want to see the page. Changes apply right away and are remembered in this browser.']))}</p>
        <section class="a11y-section"><h3>${esc(pick(['Ajustes rápidos', 'Quick settings']))}</h3><p class="a11y-help">${esc(pick(['Toca uno para usar sus ajustes y otra vez para quitarlos. Si después cambias algo, pasan a ser tus ajustes propios.', 'Tap one to use its settings and again to remove them. If you change something afterwards, they become your own settings.']))}</p><div class="a11y-profiles">${profiles}</div><p class="a11y-status" role="status">${esc(statusText(settings, pick))}</p></section>
        ${SETTINGS.map((section) => `<section class="a11y-section"><h3>${esc(pick(section.group))}</h3>${section.items.map(field).join('')}</section>`).join('')}
        <footer class="a11y-foot"><button type="button" class="a11y-reset" data-reset>${esc(pick(['Restablecer todo', 'Reset all']))}</button>
            <button type="submit" class="a11y-done">${esc(pick(['Listo', 'Done']))}</button></footer>
    </form>`;
}

// Lee el formulario de la ventana y devuelve los ajustes elegidos.
function formSettings(form, changed) {
    const data = new FormData(form);
    const settings = {};
    for (const item of ITEMS) settings[item.key] = item.choices ? (data.get(item.key) ?? 'normal') : data.has(item.key);
    // El tamaño a la medida se conserva, salvo que se acabe de elegir un tamaño en la ventana.
    if (changed !== 'text') settings.scale = readSettings().scale;
    return cleanSettings(settings);
}

let pickText = (pair) => pair[0];

function dialog() {
    let node = document.getElementById('a11y-dialog');
    if (node) return node;
    node = document.createElement('dialog');
    node.id = 'a11y-dialog';
    node.className = 'a11y-dialog';
    node.setAttribute('aria-labelledby', 'a11y-title');
    node.addEventListener('change', (event) => markProfiles(node, saveSettings(formSettings(node.querySelector('form'), event.target.name))));
    node.addEventListener('click', (event) => {
        if (event.target === node) return node.close(); // clic fuera de la ventana
        const profile = PROFILES.find((item) => item.id === event.target.closest('[data-profile]')?.dataset.profile);
        if (profile) {
            fill(node, saveSettings(toggleProfile(profile, readSettings())));
            node.querySelector(`[data-profile="${profile.id}"]`).focus();
        }
        if (event.target.closest('[data-reset]')) {
            fill(node, saveSettings({}));
            node.querySelector('[data-reset]').focus();
        }
    });
    node.addEventListener('close', () => document.getElementById('a11y-toggle')?.focus());
    document.body.append(node);
    return node;
}

// Qué se está usando: un perfil, ajustes propios o nada.
export function statusText(settings, pick = (pair) => pair[0]) {
    const profile = activeProfile(settings);
    if (profile) return `${pick(['Usando', 'Using'])}: ${pick(profile.label)}`;
    return Object.keys(cleanSettings(settings)).length ? pick(['Usando tus ajustes propios', 'Using your own settings']) : '';
}

// Al cambiar un ajuste suelto, el perfil deja de verse activo y se avisa que son ajustes propios.
function markProfiles(node, settings) {
    for (const profile of PROFILES) node.querySelector(`[data-profile="${profile.id}"]`)?.setAttribute('aria-pressed', String(profileActive(profile, settings)));
    const status = node.querySelector('.a11y-status');
    if (status) status.textContent = statusText(settings, pickText);
}

function fill(node, settings) {
    node.innerHTML = dialogContent(settings, pickText);
}

// Idioma de la ventana cuando se abre desde otro lugar (el panel «Configuración»).
export function setA11yLanguage(pick) {
    pickText = pick;
}

export function openA11yDialog() {
    const node = dialog();
    fill(node, readSettings());
    if (!node.open) node.showModal();
    node.querySelector('.a11y-profile')?.focus();
    return node;
}

// Pone (o actualiza) el botón justo después de `anchor`. `pick` elige el texto según el idioma.
export function renderA11yButton(anchor, pick = (pair) => pair[0]) {
    if (!anchor) return null;
    pickText = pick;
    let button = document.getElementById('a11y-toggle');
    if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.id = 'a11y-toggle';
        button.className = 'theme-toggle a11y-toggle';
        button.setAttribute('aria-haspopup', 'dialog');
        button.innerHTML = icon;
        button.addEventListener('click', openA11yDialog);
    }
    if (button.previousElementSibling !== anchor) anchor.after(button);
    const label = pick(['Accesibilidad: cómo quieres ver la página', 'Accessibility: how you want to see the page']);
    button.setAttribute('aria-label', label);
    button.title = pick(['Accesibilidad', 'Accessibility']);
    const open = document.getElementById('a11y-dialog');
    if (open?.open) fill(open, readSettings());
    return button;
}

applySettings(readSettings());

// Si se cambian los ajustes en otra pestaña, esta también cambia.
addEventListener('storage', ({ key }) => {
    if (key !== KEY) return;
    const settings = readSettings();
    applySettings(settings);
    const open = document.getElementById('a11y-dialog');
    if (open?.open) fill(open, settings);
});
