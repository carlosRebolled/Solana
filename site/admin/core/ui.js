// Interacciones comunes de la interfaz: avisos, ventanas, confirmaciones, formularios y cambios sin guardar.
import { esc } from './format.js';
import { sessionEnded } from './events.js';
import { session } from './state.js';

const $ = (id) => document.getElementById(id);

// ---------- Buscador de listas ----------

const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Cada palabra escrita debe estar en la fila, en cualquier orden y sin importar tildes ni mayúsculas.
export function matchesText(text, search) {
    const row = plain(text);
    return plain(search).split(/\s+/).filter(Boolean).every((word) => row.includes(word));
}

// Une el buscador de listSearch (core/html.js) con las filas de la tabla. Devuelve la función que vuelve a
// filtrar, para cuando la tabla se dibuja otra vez.
export function bindListSearch(el) {
    const input = el.querySelector('[data-list-search]');
    if (!input) return () => {};
    const apply = () => {
        const rows = [...el.querySelectorAll('.adm-table tbody tr')].filter((row) => !row.querySelector('.adm-empty'));
        // Los botones de cada fila no cuentan: «borrar» encontraría todas.
        for (const row of rows) row.hidden = !matchesText([...row.cells].filter((cell) => cell.dataset.label !== 'Acciones').map((cell) => cell.textContent).join(' '), input.value);
        const shown = rows.filter((row) => !row.hidden).length;
        el.querySelector('[data-list-count]').textContent = !input.value.trim() ? '' : shown ? `${shown} de ${rows.length}` : 'Nada coincide con lo que escribiste.';
    };
    input.addEventListener('input', apply);
    return apply;
}

// ---------- Avisos ----------

export function toast(message, error = false) {
    const item = document.createElement('div');
    item.className = `adm-toast${error ? ' error' : ''}`;
    item.textContent = message;
    $('adm-toasts').append(item);
    // Los avisos largos se quedan más tiempo para que se alcancen a leer.
    setTimeout(() => item.remove(), Math.max(error ? 7000 : 3500, String(message).length * 60));
}

// Decir que no a una confirmación no es una falla: se avisa sin color de error.
export function fail(error) {
    if (error?.status === 401) return sessionEnded();
    toast(error?.message ?? 'Algo salió mal.', error?.code !== 'cancelled');
}

// Ejecuta una acción con el botón desactivado mientras espera. Los errores se muestran como aviso.
export async function busy(button, action) {
    const focused = Boolean(button) && document.activeElement === button;
    if (button) button.disabled = true;
    try { return await action(); } catch (error) { fail(error); return undefined; } finally {
        if (button) button.disabled = false;
        // Al desactivarse, el botón pierde el cursor del teclado: se le devuelve si nadie lo movió.
        if (focused && document.activeElement === document.body) button.focus({ preventScroll: true });
    }
}

// ---------- Formularios ----------

// Lee un formulario: los checkbox se convierten en true/false y las listas múltiples en arreglos.
export function formData(form) {
    const data = {};
    for (const element of form.elements) {
        if (!element.name || element.disabled) continue;
        if (element.type === 'checkbox') data[element.name] = element.checked;
        else if (element.type === 'radio') { if (element.checked) data[element.name] = element.value; }
        else if (element.multiple) data[element.name] = [...element.selectedOptions].map((option) => option.value);
        else if (element.type !== 'file' && element.type !== 'submit' && element.type !== 'button') data[element.name] = element.value;
    }
    return data;
}

// Foto de lo escrito en un formulario, para saber si cambió. Cuenta lo que se guarda (campos con nombre
// y casillas); no, los ayudantes como «Insertar imagen» o «Subir nueva».
const snapshot = (form) => JSON.stringify([...form.elements].filter((input) => input.name || input.type === 'checkbox').map((input) => {
    if (input.type === 'checkbox' || input.type === 'radio') return input.checked;
    if (input.type === 'file') return input.files.length;
    return input.multiple ? [...input.selectedOptions].map((option) => option.value) : input.value;
}));

// El servidor nombra los campos por su nombre interno. Casi siempre es el del formulario; estos no.
const FIELD_ALIASES = { contactEmail: 'email', discountContactEmail: 'email', location: 'location_es', hours: 'hours_es' };

function fieldOf(form, name) {
    const found = form.elements.namedItem(name) ?? form.elements.namedItem(FIELD_ALIASES[name] ?? '');
    return found instanceof RadioNodeList ? found[0] : found;
}

// Muestra el error en su formulario: marca el campo, pone ahí el cursor y lo llama como se lee en
// pantalla («Título (español)») y no por su nombre interno («title_es»). Devuelve el texto mostrado.
export function showFormError(form, error) {
    const name = error?.details?.field;
    const input = name ? fieldOf(form, name) : null;
    let message = error?.message ?? 'No se pudo guardar.';
    if (input) {
        const label = input.labels?.[0];
        const text = (label?.querySelector('span') ?? label)?.textContent.trim();
        if (text) message = message.replaceAll(`«${name}»`, `«${text}»`);
        input.setAttribute('aria-invalid', 'true');
        input.focus();
    }
    const box = form.querySelector('.adm-error');
    if (box) box.textContent = message;
    return message;
}

function clearFormError(form) {
    form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
    const box = form.querySelector('.adm-error');
    if (box) box.textContent = '';
}

// Envía un formulario de la página (no de una ventana): bloquea su botón y, si algo falla, lo muestra
// junto al campo y en un aviso. Devuelve true si se guardó.
export function submitForm(form, action) {
    const sent = snapshot(form);
    clearFormError(form);
    return busy(form.querySelector('[type="submit"]'), async () => {
        try {
            await action(formData(form), form);
        } catch (error) {
            if (error?.status !== 401 && error?.code !== 'cancelled') throw Object.assign(new Error(showFormError(form, error)), { status: error?.status });
            throw error;
        }
        // Lo enviado ya está guardado; lo que se haya escrito mientras tanto, todavía no.
        if (saved.has(form)) saved.set(form, sent);
        markDirty(form);
        return true;
    });
}

// ---------- Cambios sin guardar ----------

// Formularios de la página con la foto de lo que tenían al dibujarse. Los de búsqueda no guardan nada.
let saved = new WeakMap();
const changed = (form) => saved.has(form) && saved.get(form) !== snapshot(form);
export const trackForms = (root) => root.querySelectorAll('form:not([role="search"])').forEach((form) => saved.set(form, snapshot(form)));

// Con algo sin guardar, el pie del formulario queda a la vista con «Guardar» (ver .is-dirty en admin.css).
const markDirty = (form) => { if (form && saved.has(form)) form.classList.toggle('is-dirty', changed(form)); };
if (globalThis.document?.addEventListener) for (const type of ['input', 'change']) document.addEventListener(type, (event) => markDirty(event.target.closest?.('form')));

export const pageChanged = () => [...$('adm-main').querySelectorAll('form')].some(changed);
export const hasUnsaved = () => Boolean(suspended) || dialogChanged() || pageChanged();

// Antes de cambiar de sección o de cerrar la sesión. true = se puede salir.
export const confirmLeave = () => !hasUnsaved() || confirm('Hay cambios sin guardar. ¿Quieres salir y perder lo que escribiste?');

// Deja de cuidar lo escrito: ya se guardó, se borró o la persona aceptó perderlo.
export function forgetChanges() {
    saved = new WeakMap();
    if (current) current.form = null;
}

// Cambia de sección después de guardar o borrar, sin preguntar por lo que quedó en la página anterior.
export function goTo(hash) {
    forgetChanges();
    location.hash = hash;
}

// Devuelve el cursor del teclado al mismo control después de redibujar: por su id o por su atributo
// «data-» dentro de su fila. Si ya no existe (se borró la fila), al primero de la fila o de esa parte.
function focusAgain(area, old) {
    const mark = (node) => [...(node?.attributes ?? [])].filter(({ name }) => name.startsWith('data-')).map(({ name, value }) => `[${name}="${CSS.escape(value)}"]`)[0] ?? '';
    const any = ':is(a[href], button, input, select, textarea):not([disabled])';
    const row = mark(old.parentElement.closest('[data-id], [data-course], [data-folio], [data-lead]'));
    const own = old.id ? `#${CSS.escape(old.id)}` : mark(old) || (old.type === 'submit' ? '[type="submit"]' : '');
    const target = (own && area.querySelector(`${row} ${own}:not([disabled])`)) || (row && area.querySelector(`${row} ${any}`)) || area.querySelector(any);
    target?.focus({ preventScroll: true });
}

// Vuelve a dibujar solo unas partes de la página a partir del HTML nuevo. La que tiene algo escrito sin
// guardar se queda como está: así una acción pequeña no borra lo que se escribe al lado. Devuelve las
// partes que sí cambiaron.
export function redraw(root, html, selectors) {
    const next = document.createElement('template');
    next.innerHTML = html;
    return selectors.filter((selector) => {
        const before = root.querySelector(selector);
        const after = next.content.querySelector(selector);
        if (!before || !after || [...before.querySelectorAll('form')].some(changed)) return false;
        const focused = before.contains(document.activeElement) && document.activeElement;
        before.replaceWith(after);
        trackForms(after);
        if (focused) focusAgain(after, focused);
        return true;
    });
}

// Para una ficha que se actualiza por partes: `load` la pide otra vez y `draw` la dibuja. Si se pide varias
// veces seguidas solo vale la última respuesta, y nada cambia si la persona ya está en otra sección.
export function reloader(el, load, draw) {
    let turn = 0;
    return async () => {
        const mine = turn += 1;
        const data = await load().catch((error) => { fail(error); return null; });
        if (data && mine === turn && el.isConnected) draw(data);
    };
}

// ---------- Ventanas ----------

// Ventana abierta: { form, start (foto de lo que tenía al abrir), onClose }. `suspended` es la que quedó
// a medias cuando venció la sesión; se retoma si vuelve a entrar la misma cuenta.
let current = null;
let suspended = null;
let prepared = false;

const dialogChanged = () => Boolean(current?.form) && current.start !== snapshot(current.form);

// Cierra la ventana. Si hay algo escrito sin guardar pregunta antes, con confirm() del navegador:
// confirmAction reemplazaría el formulario que se quiere cuidar.
export function closeDialog() {
    if (dialogChanged() && !confirm('Hay cambios sin guardar. ¿Quieres cerrar y perder lo que escribiste?')) return false;
    $('adm-dialog').close();
    return true;
}

function endDialog() {
    const ended = current;
    current = null;
    document.body.append($('adm-toasts'));
    ended?.onClose?.();
}

function dialogBox() {
    const box = $('adm-dialog');
    if (prepared) return box;
    prepared = true;
    // Escape llega como tecla y como «cancel». Se atienden los dos porque el navegador solo deja detener
    // «cancel» una vez seguida. (Un selector de archivos cerrado sin elegir también manda «cancel».)
    const onEscape = (event) => {
        if (!dialogChanged()) return;
        event.preventDefault();
        closeDialog();
    };
    box.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.isComposing) onEscape(event); });
    box.addEventListener('cancel', (event) => { if (event.target === box) onEscape(event); });
    // «close» llega un momento después de cerrar: si ya se abrió otra ventana, no es para ella.
    box.addEventListener('close', () => { if (!box.open) endDialog(); });
    return box;
}

// Ventana modal. Con `onSubmit`, envía su formulario y muestra el error del servidor junto al campo.
// `guard: false` = no pregunta al cerrar (formularios que no guardan nada).
export function dialog(html, { onSubmit, onClose, wide = false, guard = true } = {}) {
    const box = dialogBox();
    // Los avisos se dibujan dentro de la ventana abierta (si no, quedarían detrás). Vuelven a la página
    // antes de cambiar el contenido para no perderse con él.
    if (current) endDialog();
    suspended = null;
    box.style.width = wide ? 'min(860px, calc(100vw - 24px))' : '';
    box.innerHTML = html;
    // El título de la ventana es su nombre para los lectores de pantalla.
    const title = box.querySelector('h2');
    if (title) {
        title.id = 'adm-dialog-title';
        box.setAttribute('aria-labelledby', title.id);
    } else box.removeAttribute('aria-labelledby');
    box.removeAttribute('aria-describedby');
    if (!box.open) box.showModal();
    box.append($('adm-toasts'));
    box.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeDialog));
    const form = box.querySelector('form');
    const opened = { form: guard ? form : null, start: form && snapshot(form), onClose };
    current = opened;
    if (form && onSubmit) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const submit = form.querySelector('[type="submit"]');
            clearFormError(form);
            submit.disabled = true;
            try {
                await onSubmit(formData(form), form);
                opened.form = null;
                if (current === opened) box.close();
            } catch (error) {
                if (error?.status === 401) return sessionEnded();
                if (error?.code === 'cancelled') return fail(error);
                showFormError(form, error);
            } finally {
                submit.disabled = false;
            }
        });
    }
    (box.querySelector('[autofocus]') ?? box.querySelector('input, select, textarea, button'))?.focus();
    return box;
}

// Pide lo que necesita una ventana y después la abre con `open(datos)`. Si mientras tanto la persona
// cambió de sección o abrió otra ventana, no la abre: borraría lo que ya está escribiendo.
export async function openWith(button, load, open) {
    const data = await busy(button, load);
    if (data && button.isConnected && !$('adm-dialog').open) open(data);
}

// La sesión venció. Una ventana con algo escrito se guarda tal cual, sin destruirla, para retomarla.
export function suspendDialog() {
    const box = $('adm-dialog');
    if (!box.open) return;
    if (dialogChanged()) {
        suspended = Object.assign(current, { account: session.me?.id });
        current = null;
    }
    box.close();
}

// Alguien entró de nuevo: vuelve a abrir la ventana que quedó a medias, solo si es la misma cuenta.
export function resumeDialog() {
    const kept = suspended;
    suspended = null;
    if (!kept) return false;
    const box = dialogBox();
    if (kept.account !== session.me?.id) {
        box.innerHTML = '';
        return false;
    }
    current = kept;
    box.showModal();
    box.append($('adm-toasts'));
    return true;
}

// Pregunta antes de una acción. No usar con una ventana abierta: la reemplaza (ahí, confirm()).
export function confirmAction(message, { label = 'Confirmar', danger = true } = {}) {
    return new Promise((resolve) => {
        let accepted = false;
        const box = dialog(`<div class="adm-dialog-body"><h2>¿Seguro?</h2><p id="adm-dialog-text">${esc(message)}</p>
            <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Cancelar</button><button class="adm-btn ${danger ? 'danger' : ''}" type="button" data-ok>${esc(label)}</button></div></div>`,
        { onClose: () => resolve(accepted) });
        box.setAttribute('aria-describedby', 'adm-dialog-text');
        box.querySelector('[data-ok]').addEventListener('click', () => { accepted = true; box.close(); });
    });
}

export function showLink(title, text, link) {
    const box = dialog(`<div class="adm-dialog-body"><h2>${esc(title)}</h2><p>${esc(text)}</p>
        <div class="adm-copy"><input type="text" readonly value="${esc(link)}" aria-label="Enlace"><button class="adm-btn" type="button" data-copy>Copiar</button></div>
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>Listo</button></div></div>`);
    box.querySelector('[data-copy]').addEventListener('click', async () => {
        box.querySelector('input').select();
        try { await navigator.clipboard.writeText(link); toast('Enlace copiado.'); } catch { toast('Selecciona el enlace y cópialo.'); }
    });
}
