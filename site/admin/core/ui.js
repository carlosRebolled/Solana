// Interacciones comunes de la interfaz: avisos, ventanas, confirmaciones, formularios y cambios sin guardar.
import { adminAddress, adminRead } from '../../js/addresses.js';
import { esc } from './format.js';
import { refresh, sessionEnded } from './events.js';
import { session } from './state.js';
import { matchesText } from './text.js';
import { listUrl } from './filters.js';
import { listLoading } from './html.js';
import { tr, locale } from './language.js';
import { dropDraft } from './drafts.js';
import { showToast } from '../../js/toasts.js';
import { ask, askUnsaved, submitAndWait } from '../../js/ask.js';
import { checkOnLeave, clearField, shake, working } from '../../js/feel.js';
import { fieldProblem } from './field-check.js';

const $ = (id) => document.getElementById(id);

// ---------- Listas: volver a donde se estaba ----------

export { matchesText };

// Dirección de cada lista tal como se dejó (filtros, búsqueda y página), para los enlaces «← Personas» de las fichas.
const places = {};
const placeOf = (hash = location.hash) => adminRead(hash).replace(/^#\/?/, '').split('?')[0];
const remember = () => { places[placeOf()] = location.hash; };
export const listHref = (section) => places[section] ?? adminAddress(`#/${section}`);

// Lo que se escribe en el buscador queda en la dirección sin volver a pedir la lista. `from` es la dirección con la que se
// dibujó la página: si la sesión vence, se vuelve a ella para retomar la ventana que quedó a medias (ver suspendDialog).
let typed = null;
function keepSearch(el, text) {
    const [path, query = ''] = location.hash.split('?');
    const withSearch = (link) => {
        const [base, filters = ''] = link.split('?');
        const params = new URLSearchParams(filters);
        if (text) params.set('q', text); else params.delete('q');
        params.delete('page');
        return `${base}${params.size ? `?${params}` : ''}`;
    };
    const to = withSearch(`${path}?${query}`);
    typed = { from: typed?.to === location.hash ? typed.from : location.hash, to };
    history.replaceState(history.state, '', to);
    remember();
    // Los filtros rápidos conservan lo escrito.
    for (const link of el.querySelectorAll('a.adm-chip[href^="#/"]')) link.setAttribute('href', withSearch(link.getAttribute('href')));
}

// ---------- Buscador de listas ----------

// Une el buscador de una lista que ya está completa en la página (listSearch en core/html.js o filterBar con `live`) con las
// filas de la tabla. Devuelve la función que vuelve a filtrar, para cuando la tabla se dibuja otra vez.
export function bindListSearch(el) {
    remember();
    const input = el.querySelector('[data-list-search]');
    if (!input) return () => {};
    const apply = () => {
        const count = el.querySelector('[data-list-count]');
        const rows = [...el.querySelectorAll('.adm-table tbody tr')].filter((row) => !row.querySelector('.adm-empty'));
        // Los botones de cada fila no cuentan: «borrar» encontraría todas. Una fila puede decir en qué se busca (data-search).
        for (const row of rows) row.hidden = !matchesText(row.dataset.search ?? [...row.cells].filter((cell) => !cell.classList.contains('is-actions')).map((cell) => cell.textContent).join(' '), input.value);
        const shown = rows.filter((row) => !row.hidden).length;
        // Sin nada escrito se ve la cuenta completa, si la vista la trae («12 interesados»).
        count.dataset.whole ??= count.textContent;
        count.textContent = !input.value.trim() ? count.dataset.whole : shown ? `${shown} ${tr('de', 'of')} ${rows.length}` : tr('Nada coincide con lo que escribiste.', 'Nothing matches what you typed.');
        el.dispatchEvent(new CustomEvent('adm:filtered', { detail: { shown, total: rows.length } }));
    };
    input.addEventListener('input', () => { apply(); keepSearch(el, input.value.trim()); });
    // Al volver a la lista, lo que se había escrito sigue ahí.
    input.value ||= new URLSearchParams(location.hash.split('?')[1] ?? '').get('q') ?? '';
    if (input.value) apply();
    // Tocar la misma sección en el menú quita lo escrito: la dirección ya no lo trae y la página no se vuelve a dibujar.
    const onHash = () => {
        if (!el.isConnected) return window.removeEventListener('hashchange', onHash);
        if (input.value && !new URLSearchParams(location.hash.split('?')[1] ?? '').get('q')) { input.value = ''; apply(); }
    };
    window.addEventListener('hashchange', onHash);
    return apply;
}

// ---------- Filtros ----------

// Dónde dejar el cursor cuando la lista se vuelva a dibujar con otros filtros.
let wanted = null;
// Encabezado y barra de la última lista dibujada, para que no desaparezcan mientras llega la misma con otros filtros.
let frame = { place: '', html: '' };

// Se llama al empezar el controlador de una lista: deja a la vista su título (y su barra, si solo cambió un filtro) con
// renglones grises debajo. Nada de esto se puede tocar: se reemplaza al llegar los datos.
export function startList(el, title) {
    const same = frame.place === placeOf();
    el.innerHTML = listLoading(title, same ? frame.html : '');
    if (!same) return;
    const query = new URLSearchParams(adminRead(location.hash).split('?')[1] ?? '');
    for (const control of el.querySelectorAll('button, input, select')) {
        control.disabled = true;
        if (control.type === 'checkbox') control.checked = query.has(control.name);
        else if (control.name) control.value = query.get(control.name) ?? '';
    }
}

// Une la barra de filtros (filterBar en core/filters.js) con la dirección: las listas desplegables y las casillas se aplican
// al cambiar; el texto y las fechas, al enviar. Cambiar un filtro vuelve a la primera página. Va al final del controlador.
export function bindFilters(el, section) {
    remember();
    const form = el.querySelector('form[data-filters]');
    frame = { place: placeOf(), html: `${el.querySelector('.adm-head').outerHTML}${el.querySelector('.adm-bar').outerHTML}` };
    const apply = (goal) => {
        const hash = listUrl(section, Object.fromEntries(new FormData(form)));
        if (hash === location.hash) return;
        wanted = { section, ...goal };
        location.hash = hash;
    };
    // La equis del buscador: en las listas que filtra el servidor, además quita la búsqueda que ya estaba puesta.
    form.querySelector('[data-search-clear]').addEventListener('click', () => {
        clearField(form.elements.q);
        if (!form.elements.q.matches('[data-list-search]')) form.requestSubmit();
    });
    // En el celular los filtros van plegados (admin-resumen.css): primero se ve la lista.
    const toggle = form.querySelector('[data-filter-toggle]');
    toggle?.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(form.classList.toggle('is-open'))));
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        apply(document.activeElement?.name && form.contains(document.activeElement) ? { name: document.activeElement.name } : { result: true });
    });
    form.addEventListener('change', (event) => { if (event.target.matches('select, input[type="checkbox"]')) apply({ name: event.target.name }); });
    el.addEventListener('click', (event) => {
        const link = event.target.closest('.adm-chips a, .adm-result a, .adm-pager a, .adm-empty a');
        if (link) wanted = { section, [link.closest('.adm-chips') ? 'chip' : 'result']: true };
    });
    // «/» lleva al buscador, si no se está escribiendo.
    el.addEventListener('keydown', (event) => {
        if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, select, textarea, [contenteditable]')) return;
        event.preventDefault();
        form.elements.q.focus();
        form.elements.q.select();
    });
    const goal = wanted;
    wanted = null;
    // Al cambiar de sección el cursor va al título (ver route en app.js). Aquí la sección es la misma: vuelve a donde estaba,
    // justo después, y se lee en voz alta cuántos hay.
    if (goal?.section === section) setTimeout(() => {
        if (!el.isConnected) return;
        const result = el.querySelector('[data-result]');
        const control = goal.name ? form.elements.namedItem(goal.name) : goal.chip ? el.querySelector('.adm-chips [aria-current]') : result;
        control?.closest?.('details')?.setAttribute('open', '');
        (control ?? result)?.focus();
        if (control?.type === 'search') control.setSelectionRange(control.value.length, control.value.length);
        if (control !== result && result) result.textContent = String(result.textContent);
    });
}

// ---------- Páginas largas con índice ----------

// Cambia la dirección sin volver a dibujar la página. app.js la toma como la de lo que está en pantalla.
export function keepAddress(hash) {
    if (location.hash === hash) return;
    history.replaceState(history.state, '', hash);
    window.dispatchEvent(new Event('adm:address'));
}

// Índice de una página larga (sections en core/html.js): lleva a cada parte sin volver a dibujar (no se pierde lo escrito),
// marca la que se está viendo y, al entrar con «?section=…», baja a esa. Devuelve la función que vuelve a marcar, para
// cuando el índice se dibuja otra vez.
export function bindSections(el, wanted = '') {
    const partOf = (key) => el.querySelector(`[data-part="${CSS.escape(key)}"]`);
    const links = () => [...el.querySelectorAll('.adm-index [data-section]')];
    let chosen = null; // la que se eligió vale mientras no se mueva la página a mano: una corta al final no llega arriba
    const mark = (key) => {
        for (const link of links()) {
            const on = link.dataset.section === key;
            if (on === (link.getAttribute('aria-current') === 'true')) continue;
            if (on) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
            // En el celular el índice es una fila que se desliza: la marcada queda a la vista.
            const row = link.parentElement;
            if (on && row.scrollWidth > row.clientWidth) row.scrollTo({ left: link.offsetLeft - row.offsetLeft - 16 });
        }
    };
    const update = () => {
        const keys = links().map((link) => link.dataset.section);
        const limit = Math.max(140, innerHeight * 0.3);
        const passed = keys.filter((key) => (partOf(key)?.getBoundingClientRect().top ?? Infinity) <= limit);
        const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2 && scrollY > 0;
        mark(chosen ?? (atEnd ? keys.at(-1) : passed.at(-1) ?? keys[0]));
    };
    const show = (key) => {
        const part = partOf(key);
        if (!part) return;
        chosen = key;
        part.scrollIntoView({ block: 'start' });
        const title = part.querySelector('h2, legend') ?? part;
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
        mark(key);
    };
    el.addEventListener('click', (event) => {
        const link = event.target.closest('.adm-index [data-section], a[data-goto]');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        keepAddress(link.getAttribute('href'));
        show(link.dataset.section ?? link.dataset.goto);
    });
    const free = () => { chosen = null; };
    const onScroll = () => {
        if (el.isConnected) return update();
        window.removeEventListener('scroll', onScroll);
        for (const type of ['wheel', 'touchmove', 'keydown']) window.removeEventListener(type, free);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    for (const type of ['wheel', 'touchmove', 'keydown']) window.addEventListener(type, free, { passive: true });
    update();
    // Después de que app.js lleve el cursor al título.
    if (wanted) setTimeout(() => { if (el.isConnected) show(wanted); });
    return update;
}

// ---------- Menú «⋯» de cada fila ----------

// Coloca el menú (rowMenu en core/html.js) junto a su botón, siempre dentro de la pantalla. Se mide y se divide entre la
// ampliación porque el texto agrandado usa zoom (a11y.css). Al elegir algo se cierra, antes de que actúe el botón: así la
// ventana que se abra devuelve el cursor al «⋯».
export function bindRowMenus(root) {
    // Se mide quieto (sin `fx-drop`): mientras crece, el menú es más pequeño de lo que va a ser.
    function place(menu) {
        menu.classList.remove('fx-drop');
        const button = root.querySelector(`[popovertarget="${CSS.escape(menu.id)}"]`).getBoundingClientRect();
        if (button.bottom < 0 || button.top > innerHeight) return menu.hidePopover();
        Object.assign(menu.style, { left: '0px', top: '0px' });
        const box = menu.getBoundingClientRect();
        const zoom = box.width / menu.offsetWidth;
        const left = Math.max(8, Math.min(button.right - box.width, innerWidth - box.width - 8));
        const above = button.bottom + box.height + 12 > innerHeight;
        const top = above ? Math.max(8, button.top - box.height - 4) : button.bottom + 4;
        Object.assign(menu.style, { left: `${(left - box.left) / zoom}px`, top: `${(top - box.top) / zoom}px` });
        // Nace de su botón (css/theme.css).
        menu.style.setProperty('--fx-from', `${(button.left + button.width / 2 - left) / zoom}px ${above ? '100%' : '0%'}`);
    }
    root.addEventListener('toggle', (event) => { if (event.newState === 'open' && event.target.matches?.('.adm-menu')) { place(event.target); event.target.classList.add('fx-drop'); } }, true);
    root.addEventListener('click', (event) => { if (event.target.closest('button, a')) event.target.closest('.adm-menu:popover-open')?.hidePopover(); }, true);
    // Al bajar por la lista, el menú sigue a su botón y se cierra cuando el botón ya no se ve.
    const onScroll = () => {
        if (!root.isConnected) return window.removeEventListener('scroll', onScroll);
        const menu = root.querySelector('.adm-menu:popover-open');
        if (menu) place(menu);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
}

// Copiar un código (copyButton en core/html.js).
export const bindCopy = (root) => root.addEventListener('click', async (event) => {
    const text = event.target.closest('[data-copy]')?.dataset.copy;
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast(tr(`Copiado: ${text}`, `Copied: ${text}`)); } catch { toast(tr(`No se pudo copiar. El código es ${text}.`, `It could not be copied. The code is ${text}.`), true); }
});

// ---------- Avisos ----------

const SAVES = /^(guardar|save)\b/i;

// `tone`: done (se hizo), error o info (ni lo uno ni lo otro). Ver site/js/toasts.js.
export function toast(message, error = false, tone = error ? 'error' : 'done') {
    showToast($('adm-toasts'), { html: esc(message), tone, seconds: Math.max(error ? 8 : 5, String(message).length * 0.07), className: `adm-toast${error ? ' error' : ''}`, closeLabel: tr('Cerrar aviso', 'Dismiss') });
}

// Un aviso con una imagen y HTML ya escapado, por ejemplo un enlace a lo que se acaba de publicar.
export function toastCard({ title, html = '', art = '', seconds = 9 }) {
    showToast($('adm-toasts'), { title, html, art, tone: 'done', seconds, className: 'adm-toast', closeLabel: tr('Cerrar aviso', 'Dismiss') });
}

// Decir que no a una confirmación no es una falla: se avisa sin color de error.
export function fail(error) {
    if (error?.status === 401) return sessionEnded();
    if (error?.shown) return; // ya se lee en su formulario
    toast(error?.message ?? tr('Algo salió mal.', 'Something went wrong.'), error?.code !== 'cancelled', error?.code === 'cancelled' ? 'info' : 'error');
}

// El botón dice en el momento que ya está trabajando. Uno normal cambia su texto («Guardando…») y el ícono vuelve al terminar. En uno
// pequeño (los de cada fila) o de solo ícono el texto no cabe: gira el círculo en su lugar, sin mover la fila, y lo dice para quien
// no ve la pantalla. Si el botón está en un menú que ya se cerró, lo dice el que abre el menú. Devuelve la función que lo deja como
// estaba: va siempre en un `finally`.
export function atWork(button) {
    if (!button) return () => {};
    const menu = button.closest('.adm-menu:not(:popover-open)');
    const opener = menu && document.querySelector(`[popovertarget="${CSS.escape(menu.id)}"]`);
    if (opener) return atWork(opener);
    if (button.tagName !== 'BUTTON' || button.getAttribute('aria-busy') === 'true') {
        const wasOff = button.disabled;
        button.disabled = true;
        return () => { button.disabled = wasOff; };
    }
    const text = SAVES.test(button.textContent.trim()) ? tr('Guardando…', 'Saving…') : tr('Un momento…', 'One moment…');
    const words = button.matches('.adm-btn:not(.sm)') && [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());
    const label = document.createElement('span');
    label.dataset.label = '';
    const focused = document.activeElement === button;
    if (words) { words.replaceWith(label); label.append(words); } else { label.className = 'sr-only'; button.append(label); }
    const ready = working(button, text);
    return () => {
        ready();
        if (words) label.replaceWith(...label.childNodes); else label.remove();
        // Al desactivarse, el botón pierde el cursor del teclado: se le devuelve si nadie lo movió.
        if (focused && document.activeElement === document.body) button.focus({ preventScroll: true });
    };
}

// Ejecuta una acción con el botón ocupado mientras espera. Los errores se muestran como aviso.
export async function busy(button, action) {
    const ready = atWork(button);
    try { return await action(); } catch (error) { fail(error); return undefined; } finally { ready(); }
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
const FIELD_ALIASES = { contactEmail: 'email', discountContactEmail: 'email', location: 'location_en', hours: 'hours_en' };

function fieldOf(form, name) {
    const found = form.elements.namedItem(name) ?? form.elements.namedItem(FIELD_ALIASES[name] ?? '');
    return found instanceof RadioNodeList ? found[0] : found;
}

// Muestra el error en su formulario: marca el campo, pone ahí el cursor y lo llama como se lee en
// pantalla («Título (español)» o «Title (English)») y no por su nombre interno («title_es»). Devuelve el texto mostrado.
export function showFormError(form, error) {
    const name = error?.details?.field;
    const input = name ? fieldOf(form, name) : null;
    let message = error?.message ?? tr('No se pudo guardar.', 'It could not be saved.');
    if (input) {
        const label = input.labels?.[0];
        const text = (label?.querySelector('span') ?? label)?.textContent.trim();
        if (text) message = message.replaceAll(`«${name}»`, `«${text}»`).replaceAll(`“${name}”`, `“${text}”`);
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        shake(input);
    }
    const box = form.querySelector('.adm-error');
    if (box) box.textContent = message;
    return message;
}

// ---------- Avisar al salir de un campo ----------

// Lo que ya se sabe que está mal (core/field-check.js) se dice junto al campo al salir de él, y se quita al corregirlo.
function sayProblem(input) {
    const field = input.closest('.adm-field');
    const text = field && input.isConnected ? fieldProblem(input) : '';
    const old = field?.querySelector('.adm-field-wrong');
    if (!text) {
        if (old) { old.remove(); input.removeAttribute('aria-invalid'); }
        return;
    }
    input.setAttribute('aria-invalid', 'true');
    const note = old ?? Object.assign(document.createElement('small'), { className: 'adm-field-wrong', role: 'alert' });
    note.textContent = text;
    if (!old) field.append(note);
}
if (globalThis.document?.addEventListener) {
    document.addEventListener('input', ({ target }) => { if (target.closest?.('.adm-field')?.querySelector('.adm-field-wrong')) sayProblem(target); });
    checkOnLeave(document, fieldProblem, (input) => sayProblem(input));
}

function clearFormError(form) {
    form.querySelectorAll('.adm-field-wrong').forEach((note) => note.remove());
    form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
    const box = form.querySelector('.adm-error');
    if (box) box.textContent = '';
}

const inView = (node) => { const place = node?.getBoundingClientRect(); return Boolean(place?.height) && place.top >= 0 && place.bottom <= innerHeight; };

// Envía un formulario de la página (no de una ventana): bloquea su botón (`pressed` es el que se tocó, si no es el de enviar) y, si algo falla, marca el campo y lo dice junto al
// botón. El aviso emergente sale solo si ese texto no está a la vista: repetido, taparía el botón. Devuelve true si se guardó.
export async function submitForm(form, action, pressed = null) {
    clearFormError(form);
    const submit = form.querySelector('[type="submit"]');
    const other = pressed && pressed !== submit ? submit : null;
    if (other) other.disabled = true;
    try { return await busy(pressed ?? submit, async () => {
        if (!(await askAboutSpanish(form))) return undefined;
        const sent = snapshot(form);
        const values = formData(form);
        try {
            await action(values, form);
        } catch (error) {
            if (error?.status === 401 || error?.code === 'cancelled') throw error;
            const message = showFormError(form, error);
            throw Object.assign(new Error(message), { status: error?.status, code: error?.code, shown: inView(form.querySelector('.adm-error')) });
        }
        // Lo enviado ya está guardado; lo que se haya escrito mientras tanto, todavía no.
        if (saved.has(form)) saved.set(form, sent);
        drawn.set(form, values);
        dropDraft(form, values);
        markDirty(form);
        return true;
    }); } finally { if (other) other.disabled = false; }
}

// Un texto en español que decía lo mismo que en inglés casi siempre es la copia que se guardó al dejarlo vacío. Si ahora solo se
// corrige el inglés, el español se queda con lo de antes y nadie lo nota. No se cambia sin preguntar: también puede ser un
// texto en español que apenas se está traduciendo. Devuelve si se sigue guardando.
async function askAboutSpanish(form) {
    const [before, now] = [drawn.get(form) ?? {}, formData(form)];
    const pairs = Object.keys(now).filter((name) => name.endsWith('_es')).map((es) => [es, es.replace(/_es$/, '_en')])
        .filter(([es, en]) => now[es] && now[es] === before[es] && now[es] === before[en] && now[en] && now[en] !== before[en]);
    if (!pairs.length) return true;
    const texts = pairs.map(([es]) => (now[es].length > 70 ? `${now[es].slice(0, 67).trimEnd()}…` : now[es])).map((text) => tr(`«${text}»`, `“${text}”`));
    const old = new Intl.ListFormat(locale()).format(texts);
    const answer = await ask({
        title: tr('¿Cambiar también el español?', 'Update the Spanish too?'),
        text: tr(`Decía lo mismo en los dos idiomas y solo cambiaste el inglés. En español sigue diciendo ${old}.`, `Both languages had the same text and you only changed the English. The Spanish still says ${old}.`),
        cancel: tr('Escribirlo en español', 'Write it in Spanish'),
        options: [
            { value: 'keep', label: tr('Dejarlo así', 'Leave it'), tone: 'quiet' },
            { value: 'english', label: tr('Usar el inglés', 'Use the English text') }
        ]
    });
    const spanish = pairs.map(([es, en]) => [form.elements.namedItem(es), now[en]]);
    if (answer === 'english') for (const [input, text] of spanish) { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); }
    if (answer === null) spanish[0][0].focus();
    return answer !== null;
}

// ---------- Cambios sin guardar ----------

// Formularios de la página con la foto de lo que tenían al dibujarse. Los de búsqueda no guardan nada.
let saved = new WeakMap();
const drawn = new WeakMap(); // los datos de cada formulario al dibujarse
const changed = (form) => saved.has(form) && saved.get(form) !== snapshot(form);
export const trackForms = (root) => root.querySelectorAll('form:not([role="search"])').forEach((form) => { saved.set(form, snapshot(form)); drawn.set(form, formData(form)); });

// Solo lo que se cambió desde que se dibujó el formulario. En una ficha que lleva rato abierta, otra persona pudo cambiar lo
// demás: si se manda todo, vuelve a como estaba (un rol que se quitó, una cuenta que se suspendió).
export const editedData = (form) => Object.fromEntries(Object.entries(formData(form)).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(drawn.get(form)?.[name])));

// Otra persona guardó este mismo formulario mientras tanto. `fresh` es el formulario con lo guardado ahora: lo que aquí no se
// tocó toma el valor nuevo y lo escrito se queda. Devuelve los datos que cambiaron: cómo se llaman en pantalla y, si aquí se había
// escrito otra cosa, qué puso la otra persona (null si no): al guardar otra vez, eso se reemplaza.
export function bringNew(form, fresh) {
    const [before, now, mine] = [drawn.get(form) ?? {}, formData(fresh), formData(form)];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const names = Object.keys(now).filter((name) => !same(now[name], before[name]));
    for (const name of names) {
        if (!same(mine[name], before[name])) continue;
        const [input, source] = [form.elements.namedItem(name), fresh.elements.namedItem(name)];
        if (input.type === 'checkbox') input.checked = source.checked; else input.value = source.value;
    }
    drawn.set(form, now);
    saved.set(form, snapshot(fresh));
    markDirty(form);
    return names.map((name) => {
        const label = form.elements.namedItem(name).labels?.[0];
        const kept = !same(mine[name], before[name]) && !same(mine[name], now[name]);
        return { name: (label?.querySelector('span') ?? label)?.textContent.trim() ?? name, other: kept ? String(now[name]).trim() : null };
    });
}

// Con algo sin guardar, el pie del formulario queda a la vista con «Guardar» (ver .is-dirty en admin.css).
const markDirty = (form) => { if (form && saved.has(form)) form.classList.toggle('is-dirty', changed(form)); };
if (globalThis.document?.addEventListener) for (const type of ['input', 'change']) document.addEventListener(type, (event) => markDirty(event.target.closest?.('form')));

export const pageChanged = () => [...$('adm-main').querySelectorAll('form')].some(changed);
export const hasUnsaved = () => Boolean(suspended) || dialogChanged() || pageChanged();

// «Guardar y salir» se ofrece solo si el botón del formulario de verdad dice «Guardar» («Save» en inglés): nunca para enviar un correo o un aviso.
const canSave = (form) => SAVES.test(form?.querySelector('[type="submit"]')?.textContent.trim() ?? '');

// Antes de cambiar de sección o de cerrar la sesión: pregunta y, si la persona quiere, guarda. true = se puede salir.
export async function confirmLeave() {
    if (!hasUnsaved()) return true;
    const forms = [...(overChanged() ? [over.form] : []), ...(formChanged() ? [current.form] : []), ...[...$('adm-main').querySelectorAll('form')].filter(changed)];
    const [form] = forms;
    const answer = await askUnsaved({ text: tr('Si sales ahora, se pierde lo que escribiste aquí.', 'If you leave now, you’ll lose what you wrote here.'), save: !suspended && forms.length === 1 && canSave(form) }, tr);
    if (answer === 'leave') forms.forEach((item) => dropDraft(item));
    if (answer !== 'save') return answer === 'leave';
    await submitAndWait(form);
    return !form.isConnected || !hasUnsaved();
}

// Deja de cuidar lo escrito: ya se guardó, se borró o la persona aceptó perderlo.
export function forgetChanges() {
    saved = new WeakMap();
    if (current) current.form = null;
    closeSheet();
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

// `over`: ventana que se abrió encima (ver sheet): { box, form, start }.
let over = null;
const overChanged = () => Boolean(over) && over.start !== snapshot(over.form);
const formChanged = () => Boolean(current?.form) && current.start !== snapshot(current.form);
const dialogChanged = () => overChanged() || formChanged();

// Cierra la ventana. Si hay algo escrito sin guardar pregunta antes, encima de ella. Devuelve si se cerró.
export async function closeDialog() {
    if (dialogChanged()) {
        const { form } = current;
        const answer = await askUnsaved({ text: tr('Si cierras esta ventana, se pierde lo que escribiste.', 'If you close this window, you’ll lose what you wrote.'), save: canSave(form), closing: true }, tr);
        if (answer === 'save') await submitAndWait(form); // si se guarda, la ventana se cierra sola
        if (answer !== 'leave') return !$('adm-dialog').open;
        dropDraft(form);
    }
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
// `onStale`: otra persona cambió lo mismo. La página de atrás trae los datos nuevos, para verlos al abrir la ventana otra vez.
export function dialog(html, { onSubmit, onClose, onStale = refresh, wide = false, guard = true } = {}) {
    const box = dialogBox();
    // Los avisos se dibujan dentro de la ventana abierta (si no, quedarían detrás). Vuelven a la página
    // antes de cambiar el contenido para no perderse con él.
    if (current) endDialog();
    suspended = null;
    box.classList.remove('is-split');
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
    if (form) drawn.set(form, formData(form));
    const opened = { form: guard ? form : null, start: form && snapshot(form), onClose };
    current = opened;
    if (form && onSubmit) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            clearFormError(form);
            const ready = atWork(form.querySelector('[type="submit"]'));
            try {
                if (!(await askAboutSpanish(form))) return;
                await onSubmit(formData(form), form);
                dropDraft(form);
                opened.form = null;
                if (current === opened) box.close();
            } catch (error) {
                if (error?.status === 401) return sessionEnded();
                if (error?.code === 'cancelled') return fail(error);
                if (error?.code === 'stale') onStale();
                showFormError(form, error);
            } finally { ready(); }
        });
    }
    (box.querySelector('[autofocus]') ?? box.querySelector('input, select, textarea, button'))?.focus();
    return box;
}

// Pide lo que necesita una ventana y después la abre con `open(datos)`. Si mientras tanto la persona
// cambió de sección o abrió otra ventana, no la abre: borraría lo que ya está escribiendo. Un botón de la ventana
// abierta sí puede cambiarla por otra.
export async function openWith(button, load, open) {
    const data = await busy(button, load);
    if (data && button.isConnected && (!$('adm-dialog').open || $('adm-dialog').contains(button))) open(data);
}

// La sesión venció. Una ventana con algo escrito se guarda tal cual, sin destruirla, para retomarla.
export function suspendDialog() {
    const box = $('adm-dialog');
    if (!box.open) return;
    const above = over;
    over?.box.close();
    if (dialogChanged()) {
        suspended = Object.assign(current, { account: session.me?.id, above });
        current = null;
        // La página de atrás es la misma aunque se haya escrito en su buscador: con su dirección, app.js la reconoce al volver.
        if (typed?.to === location.hash) history.replaceState(history.state, '', typed.from);
    }
    if (suspended?.above) over = null; else closeSheet();
    box.close();
}

// Alguien entró de nuevo: vuelve a abrir la ventana que quedó a medias, solo si es la misma cuenta.
export function resumeDialog() {
    const kept = suspended;
    suspended = null;
    if (!kept) return false;
    const box = dialogBox();
    if (kept.account !== session.me?.id) {
        kept.above?.box.remove();
        box.innerHTML = '';
        return false;
    }
    current = kept;
    box.showModal();
    box.append($('adm-toasts'));
    over = kept.above ?? null;
    over?.box.showModal();
    return true;
}

// Ventana encima de la ventana abierta, para algo que se guarda aparte: la de abajo sigue como estaba, con lo que tenga
// escrito. Al guardar se cierra y llama a `onSaved`. Si hay algo sin guardar, pregunta antes de cerrarse.
export function sheet(html, { onSubmit, onSaved = () => {}, wide = false } = {}) {
    const box = document.createElement('dialog');
    box.className = 'adm-dialog';
    if (wide) box.style.width = 'min(1040px, calc(100vw - 24px))';
    box.setAttribute('aria-labelledby', 'adm-sheet-title');
    box.innerHTML = html;
    box.querySelector('h2').id = 'adm-sheet-title';
    document.body.append(box);
    box.showModal();
    const form = box.querySelector('form');
    drawn.set(form, formData(form));
    const mine = { box, form, start: snapshot(form) };
    over = mine;
    const leave = async () => {
        if (over !== mine) return;
        const answer = overChanged() ? await askUnsaved({ text: tr('Si cierras esta ventana, se pierde lo que escribiste.', 'If you close this window, you’ll lose what you wrote.'), save: true, closing: true }, tr) : 'leave';
        if (answer === 'save') return submitAndWait(form);
        if (answer === 'leave' && over === mine) closeSheet();
    };
    box.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', leave));
    const onEscape = (event) => { if (event.target.type === 'file') return; event.preventDefault(); leave(); };
    box.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Escape' && !event.isComposing) onEscape(event); });
    box.addEventListener('cancel', onEscape);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearFormError(form);
        const ready = atWork(form.querySelector('[type="submit"]'));
        try {
            if (!(await askAboutSpanish(form))) return;
            await onSubmit(formData(form), form);
            if (over === mine) closeSheet();
            onSaved();
        } catch (error) {
            if (error?.status === 401) return sessionEnded();
            showFormError(form, error);
        } finally { ready(); }
    });
    (box.querySelector('[autofocus]') ?? box.querySelector('input, select, textarea, button'))?.focus();
    return box;
}
function closeSheet() {
    const box = over?.box;
    over = null;
    if (box?.open) box.close(); // devuelve el cursor a donde estaba
    box?.remove();
}

// Pregunta antes de una acción. Se abre encima de lo que haya y no lo cierra. `title` dice qué va a pasar («¿Borrar el cupón?»).
export async function confirmAction(message, { label = tr('Confirmar', 'Confirm'), danger = true, title = tr('¿Seguro?', 'Are you sure?') } = {}) {
    const icon = /^(borrar|quitar|delete|remove)/i.test(label) ? 'delete' : danger ? 'warn' : 'question';
    return (await ask({ icon, title, text: message, options: [{ value: true, label, tone: danger ? 'danger' : 'primary' }] })) === true;
}

export function showLink(title, text, link) {
    const box = dialog(`<div class="adm-dialog-body"><h2>${esc(title)}</h2><p>${esc(text)}</p>
        <div class="adm-copy"><input type="text" readonly value="${esc(link)}" aria-label="${tr('Enlace', 'Link')}"><button class="adm-btn" type="button" data-copy>${tr('Copiar', 'Copy')}</button></div>
        <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Listo', 'Done')}</button></div></div>`);
    box.querySelector('[data-copy]').addEventListener('click', async () => {
        box.querySelector('input').select();
        try { await navigator.clipboard.writeText(link); toast(tr('Enlace copiado.', 'Link copied.')); } catch { toast(tr('Selecciona el enlace y cópialo.', 'Select the link and copy it.')); }
    });
}
