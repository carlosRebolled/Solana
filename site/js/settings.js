// Botón «Configuración» del encabezado (solo su ícono): un panel pequeño que junta el modo de color y lo
// más usado de accesibilidad (tamaño del texto, alto contraste y detener animaciones). Los demás
// ajustes siguen en la ventana completa de accesibilidad (a11y.js), que se abre desde el panel.
// El idioma va al lado, con sus banderas (#language-switch). Cambia el <select id="language"> de siempre, que sigue
// oculto dentro del panel y es el que app.js escucha.
import { offersSpanish } from './environment.js';
import { THEMES, currentTheme, setTheme } from './theme.js';
import { calm } from './motion.js';
import { readSettings, saveSettings, openA11yDialog, setA11yLanguage, SCALE, TEXT_SCALE } from './a11y.js';

const THEME_NAMES = { dark: ['Oscuro', 'Dark'], black: ['Negro', 'Black'], brown: ['Café', 'Brown'], light: ['Claro', 'Light'] };
const SIZES = [['normal', ['Normal', 'Normal']], ['large', ['Grande', 'Large']], ['xlarge', ['Extra', 'Extra']]];

const $ = (id) => document.getElementById(id);
let pickText = (pair) => pair[0];

const segment = (group, items, active, label) => `<div class="d-segment" role="group" aria-label="${label}" data-group="${group}" style="--count:${items.length}">${items
    .map(([value, text]) => `<button type="button" data-value="${value}" aria-pressed="${value === active}">${text}</button>`).join('')}</div>`;

const toggle = (key, text, on) => `<button class="d-switch" type="button" data-toggle="${key}" aria-pressed="${on}"><span>${text}</span><span class="d-switch-badge">${on ? pickText(['Sí', 'On']) : pickText(['No', 'Off'])}</span></button>`;

// Tamaño actual en % (a la medida, o el de «Grande» / «Muy grande»).
const currentScale = (settings) => settings.scale ?? TEXT_SCALE[settings.text ?? 'normal'] ?? 100;

function draw() {
    const panel = $('settings-panel');
    if (!panel) return;
    const pick = pickText;
    const language = $('language');
    const settings = readSettings();
    // El <select> se mueve (no se copia) para que conserve lo que app.js le escucha.
    if (language) language.remove();
    panel.innerHTML = `<div class="d-settings-head"><span id="settings-title">${pick(['Configuración', 'Settings'])}</span>
        <button class="d-settings-close" type="button" data-close aria-label="${pick(['Cerrar configuración', 'Close settings'])}">×</button></div>
        <div hidden><label for="language">${pick(['Idioma', 'Language'])}</label><span data-language-slot></span></div>
        <div class="d-settings-row"><span class="d-settings-label">${pick(['Modo de color', 'Color mode'])}</span>
            ${segment('theme', THEMES.map((theme) => [theme, pick(THEME_NAMES[theme])]), currentTheme(), pick(['Modo de color', 'Color mode']))}</div>
        <div class="d-settings-row"><span class="d-settings-label">${pick(['Tamaño de texto', 'Text size'])}</span>
            ${segment('text', SIZES.map(([value, names]) => [value, pick(names)]), settings.scale ? '' : settings.text ?? 'normal', pick(['Tamaño de texto', 'Text size']))}
            <div class="d-range"><span class="d-range-end" aria-hidden="true">A</span>
                <input type="range" id="settings-text-scale" min="${SCALE.min}" max="${SCALE.max}" step="${SCALE.step}" value="${currentScale(settings)}"
                    aria-label="${pick(['Ajustar el tamaño del texto', 'Adjust the text size'])}" aria-valuetext="${currentScale(settings)} %">
                <span class="d-range-end is-big" aria-hidden="true">A</span>
                <output class="d-range-value" for="settings-text-scale">${currentScale(settings)} %</output></div></div>
        <div class="d-settings-toggles">
            ${toggle('contrast', pick(['Alto contraste', 'High contrast']), settings.colors === 'contrast')}
            ${toggle('calm', pick(['Reducir animaciones', 'Reduce motion']), Boolean(settings.calm))}
        </div>
        <div class="d-settings-foot">
            <button class="d-link" type="button" data-more>${pick(['Más ajustes de accesibilidad', 'More accessibility settings'])}</button>
            <button class="d-link" type="button" data-reset>${pick(['Restablecer valores', 'Reset'])}</button>
        </div>`;
    if (language) panel.querySelector('[data-language-slot]').replaceWith(language);
    drawLanguage();
}

// Las banderas marcan el idioma en uso. Si el español está apagado (environment.js), no se muestran.
function drawLanguage() {
    const box = $('language-switch');
    if (!box) return;
    box.hidden = !offersSpanish;
    for (const button of box.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.value === ($('language')?.value ?? 'en')));
}

function onLanguageClick(event) {
    const value = event.target.closest('button')?.dataset.value;
    const select = $('language');
    if (!value || !select || select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    drawLanguage();
}

function open(state) {
    const button = $('settings-toggle');
    const panel = $('settings-panel');
    if (!button || !panel) return;
    button.setAttribute('aria-expanded', String(state));
    panel.hidden = !state;
    if (state) panel.querySelector('[aria-pressed="true"], button')?.focus();
}

function onPanelClick(event) {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-close')) { open(false); $('settings-toggle')?.focus(); return; }
    if (target.hasAttribute('data-more')) {
        open(false);
        // Al cerrar la ventana de accesibilidad, el foco vuelve a «Configuración».
        openA11yDialog().addEventListener('close', () => $('settings-toggle')?.focus(), { once: true });
        return;
    }
    if (target.hasAttribute('data-reset')) {
        saveSettings({});
        setTheme('dark');
        draw();
        return;
    }
    const toggleKey = target.dataset.toggle;
    if (toggleKey) {
        const settings = readSettings();
        if (toggleKey === 'contrast') settings.colors = settings.colors === 'contrast' ? 'normal' : 'contrast';
        else settings[toggleKey] = !settings[toggleKey];
        saveSettings(settings);
        draw();
        $('settings-panel')?.querySelector(`[data-toggle="${toggleKey}"]`)?.focus();
        return;
    }
    const group = target.parentElement?.dataset.group;
    const value = target.dataset.value;
    if (!group || !value) return;
    if (group === 'theme') setTheme(value);
    if (group === 'text') {
        const settings = readSettings();
        delete settings.scale;
        saveSettings({ ...settings, text: value });
    }
    draw();
    $('settings-panel')?.querySelector(`[data-group="${group}"] [data-value="${value}"]`)?.focus();
}

// Si el encabezado no cabe (pantalla mediana o texto agrandado), primero los botones quedan solo con
// ícono (.is-tight), para que Cursos · Blog · Organizaciones y la barra de búsqueda sigan a la vista;
// si aún no cabe, el menú pasa a «Menú» (.is-compact) y, por último, la barra de búsqueda baja a su propia
// fila (.is-stacked), como en el celular.
function fitHeader() {
    const header = document.querySelector('.d-top');
    const row = header?.querySelector('.d-nav');
    if (!row) return;
    const overflows = () => row.scrollWidth > row.clientWidth + 1
        || [...row.children].some((child) => child.getBoundingClientRect().right > row.getBoundingClientRect().right + 1)
        || [...row.querySelectorAll('#main-navigation a, .d-settings-btn, .d-login, .d-brand')].some((item) => item.getClientRects().length > 1);
    const steps = ['is-tight', 'is-compact', 'is-stacked'];
    header.classList.remove(...steps);
    // Los botones también se achican si la barra de búsqueda queda muy angosta para escribir (250 px).
    const search = row.querySelector('#site-search');
    for (const step of steps) if (overflows() || (step === 'is-tight' && search?.offsetWidth < 256)) header.classList.add(step);
}

let wired = false;
// Dibuja (o vuelve a dibujar) el panel. `pick` elige el texto según el idioma.
export function renderSettings(pick = (pair) => pair[0]) {
    pickText = pick;
    const button = $('settings-toggle');
    const panel = $('settings-panel');
    if (!button || !panel) return false;
    panel.classList.add('fx-drop'); // crece desde su botón (theme.css)
    // Si se publica una versión nueva con la página abierta, puede llegar otra copia de este archivo: el panel ya dibujado lo atiende la
    // primera. Con las dos, un clic lo abriría y lo cerraría a la vez.
    if (panel.querySelector('[data-close]')) wired = true;
    setA11yLanguage(pick);
    button.querySelector('.d-settings-text')?.replaceChildren(pick(['Configuración', 'Settings']));
    button.setAttribute('aria-label', pick(['Configuración: modo de color y accesibilidad', 'Settings: color mode and accessibility']));
    button.title = pick(['Configuración', 'Settings']);
    panel.setAttribute('aria-label', pick(['Configuración de modo de color y accesibilidad', 'Color mode and accessibility settings']));
    draw();
    fitHeader();
    if (!wired) {
        wired = true;
        addEventListener('resize', fitHeader);
        document.addEventListener('solara:a11y', fitHeader);
        document.fonts?.ready.then(fitHeader);
        // Las letras pueden llegar después de medir: se vuelve a medir cuando terminan de cargar o cuando
        // cambia el tamaño del logo, del menú o de los botones.
        document.fonts?.addEventListener?.('loadingdone', fitHeader);
        const row = document.querySelector('.d-top .d-nav');
        if (row && 'ResizeObserver' in window) {
            let frame = 0;
            const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fitHeader); });
            for (const part of row.querySelectorAll(':scope > .d-brand, :scope > .nav-actions, #main-navigation a')) observer.observe(part);
        }
        button.addEventListener('click', () => open(panel.hidden));
        panel.addEventListener('click', onPanelClick);
        $('language-switch')?.addEventListener('click', onLanguageClick);
        // Control deslizante: se aplica mientras se mueve, sin volver a dibujar el panel (no se suelta).
        panel.addEventListener('input', (event) => {
            if (event.target.id !== 'settings-text-scale') return;
            const value = Number(event.target.value);
            const settings = readSettings();
            delete settings.text;
            delete settings.scale;
            const preset = Object.entries(TEXT_SCALE).find(([, size]) => size === value)?.[0];
            if (preset && preset !== 'normal') settings.text = preset;
            else if (value > SCALE.min) settings.scale = value;
            saveSettings(settings);
            event.target.setAttribute('aria-valuetext', `${value} %`);
            panel.querySelector('.d-range-value').textContent = `${value} %`;
            panel.querySelectorAll('[data-group="text"] button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.value === (preset ?? ''))));
        });
        document.addEventListener('click', (event) => {
            // composedPath: el botón tocado puede ya no estar en la página porque el panel se volvió a dibujar.
            const path = event.composedPath();
            if (!panel.hidden && !path.includes(panel) && !path.includes(button) && !event.target.closest?.('[data-open-settings]')) open(false);
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !panel.hidden) { open(false); button.focus(); }
        });
        // Al salir con Tab se cierra, para no tapar la página. Solo si el foco llegó a otro lugar: en cada
        // elección el panel se vuelve a dibujar y el foco pasa un instante por ninguno (relatedTarget nulo).
        panel.addEventListener('focusout', (event) => {
            const next = event.relatedTarget;
            if (next && !panel.contains(next) && !button.contains(next)) open(false);
        });
        // Enlaces «Configuración» en otras partes (pie de página): abren el mismo panel.
        document.addEventListener('click', (event) => {
            const link = event.target.closest?.('[data-open-settings]');
            if (!link) return;
            event.preventDefault();
            scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
            open(true);
        });
        document.addEventListener('solara:a11y', () => { if (!panel.hidden) return; draw(); });
    }
    return true;
}
