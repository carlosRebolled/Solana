// Lo que se escribe en un formulario largo se guarda solo en este navegador, por si la página se cierra: artículos, cursos, clases,
// avisos y tareas. Nunca se guarda en el servidor ni reemplaza nada: al volver a abrir el mismo formulario se ofrece recuperarlo.
// Una clave por cuenta y formulario. Se borra al guardar, al salir sin guardar, al cerrar la sesión o a los 14 días.
import { formData } from './ui.js';
import { icon } from './icons.js';
import { session } from './state.js';
import { esc, clock, when } from './format.js';
import { tr, locale } from './language.js';
import { schoolToday } from '../../js/course-sale.js';
import { ADMIN_DRAFTS as PREFIX } from '../../js/admin-drafts.js';

export const DRAFT_DAYS = 14;
const WAIT = 500; // cuánto se espera después de la última letra
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- Guardar y leer ----------

const KEPT = 3;
// Lo guardado para un formulario, la más nueva primero: la que se escribe, la que se estaba ofreciendo y la de otra pestaña.
export function draftBox(storage, account, name, now = Date.now) {
    const key = `${PREFIX}${account}:${name}`;
    const read = () => {
        try {
            const list = JSON.parse(storage.getItem(key) ?? '[]');
            return Array.isArray(list) ? list.filter((draft) => draft?.values && draft.start && now() - Date.parse(draft.at) < DRAFT_DAYS * 864e5) : [];
        } catch { return []; }
    };
    // Devuelve si quedó guardado: sin espacio, o con el navegador cerrado a guardar datos, no se dice que sí.
    const write = (list) => {
        try {
            if (list.length) storage.setItem(key, JSON.stringify(list.slice(0, KEPT))); else storage.removeItem(key);
            return true;
        } catch { return false; }
    };
    return { read, write };
}

// Todas las de una cuenta (al cerrar la sesión) o solo las que ya vencieron (al entrar).
export function clearDrafts(storage, account, { expired = false, now = Date.now } = {}) {
    try {
        const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key) => key?.startsWith(`${PREFIX}${expired ? '' : `${account}:`}`));
        for (const key of keys) {
            const name = key.slice(PREFIX.length);
            const cut = name.indexOf(':');
            if (!expired || !draftBox(storage, name.slice(0, cut), name.slice(cut + 1), now).read().length) storage.removeItem(key);
        }
    } catch { /* sin acceso a lo guardado no hay nada que borrar */ }
}

// Qué hay que volver a poner: solo lo que se cambió al escribir. Lo demás queda como está ahora, por si otra persona lo cambió.
// `clash`: los campos que esa otra persona también cambió, con otro texto. `whole`: es algo nuevo, que nadie más tiene; vuelve completo,
// también lo que ya venía puesto al abrirlo.
export function mergeDraft({ start, values }, current, whole = false) {
    if (whole) return { apply: Object.fromEntries(Object.entries(values).filter(([name, value]) => name in current && !same(value, current[name]))), clash: [] };
    const names = Object.keys(values).filter((name) => name in current && !same(values[name], start[name]));
    return { apply: Object.fromEntries(names.filter((name) => !same(values[name], current[name])).map((name) => [name, values[name]])), clash: names.filter((name) => !same(current[name], start[name]) && !same(current[name], values[name])) };
}

// ---------- En el formulario ----------

const kept = new WeakMap();
// Ya se guardó, o la persona aceptó perderlo (lo llama core/ui.js).
// `sent`: lo que se guardó, si se siguió escribiendo mientras tanto.
export const dropDraft = (form, sent) => kept.get(form)?.drop(sent);
// Lo nuevo ya se creó y se sigue editando en la misma página: lo que se escriba desde ahora es de eso.
export const renameDraft = (form, name) => kept.get(form)?.rename(name);

const time = (iso) => (schoolToday(new Date(iso)) === schoolToday() ? clock(iso) : when(iso));
const labelOf = (form, name) => { const found = form.elements.namedItem(name); const label = (found instanceof RadioNodeList ? found[0]?.closest('fieldset')?.querySelector('legend') : found?.labels?.[0]); return (label?.querySelector('span') ?? label)?.textContent.trim() || name; };

function fill(form, name, value) {
    const found = form.elements.namedItem(name);
    if (!found) return;
    if (found instanceof RadioNodeList) { for (const radio of found) radio.checked = radio.value === value; }
    else if (found.type === 'checkbox') found.checked = value;
    else if (found.multiple) { for (const option of found.options) option.selected = value.includes(option.value); }
    else {
        const before = found.value;
        found.value = value;
        if (found.tagName === 'SELECT' && found.value !== value) found.value = before; // esa opción ya no existe
    }
}

// Cuida lo que se escribe en `form`. `name`: qué se está escribiendo («post:mi-articulo», «lesson:new:campo»). `skip`: campos que no se
// guardan (el correo de una persona). `read` y `restore`: para un formulario que no se lee campo por campo; `label` dice entonces cómo se
// llama lo que otra persona pudo cambiar (vacío: es algo nuevo y nadie más lo tiene). `whole`: ver mergeDraft; es para un formulario que se
// abre con algo ya puesto, como un aviso «a quienes se detuvieron en este curso»: si no, el texto volvería con otro destino.
export function keepDraft(form, { name, skip = [], read = () => formData(form), restore = null, label = '', whole = false }) {
    if (!form || !session.me) return;
    let storage;
    try { storage = globalThis.localStorage; } catch { return; }
    let box = draftBox(storage, session.me.id, name);
    const allowed = (data) => Object.fromEntries(Object.entries(data).filter(([key]) => !skip.includes(key)));
    const values = () => allowed(read());
    let start = values();
    let offered = box.read(); // lo que se está ofreciendo y todavía no se decide
    // Este formulario, para no borrar lo que se escribe en otra pestaña con el mismo formulario abierto.
    const by = Math.random().toString(36).slice(2);
    const others = (gone = []) => box.read().filter((draft) => draft.by !== by && !gone.some((one) => one.at === draft.at && one.by === draft.by));
    const merge = (draft) => mergeDraft(draft, values(), whole);
    let timer = null;
    const foot = form.querySelector('.adm-form-foot');
    const note = document.createElement('p');
    note.className = 'adm-draft-note';
    note.hidden = true;
    foot?.prepend(note);
    form.classList.add('has-draft');
    const say = (at) => {
        note.hidden = !at;
        note.innerHTML = at ? `${icon('guardado')}<span>${tr(`Borrador guardado en este dispositivo · ${esc(time(at))}`, `Draft kept on this device · ${esc(time(at))}`)}</span>` : '';
    };
    const save = () => {
        clearTimeout(timer);
        timer = null;
        const now = values();
        if (same(now, start)) { box.write(others()); return say(null); }
        const at = new Date().toISOString();
        say(box.write([{ at, by, start, values: now }, ...others()]) ? at : null);
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(save, WAIT); };
    form.addEventListener('input', later);
    form.addEventListener('change', later);
    // En el celular el sistema cierra la pestaña sin avisar: lo último se guarda al dejar de verla.
    const flush = () => { if (!form.isConnected) return document.removeEventListener('visibilitychange', flush); if (document.hidden && timer) save(); };
    document.addEventListener('visibilitychange', flush);
    kept.set(form, {
        rename(next) { if (next === name) return; box.write(others(offered)); offered = []; name = next; box = draftBox(storage, session.me.id, next); },
        drop(sent) {
            clearTimeout(timer);
            timer = null;
            box.write(others(offered));
            offered = [];
            start = sent && !restore ? allowed(sent) : values();
            say(null);
            banner?.remove();
            banner = null;
            form.querySelector('.adm-draft-clash')?.remove();
            if (!same(values(), start)) later();
        }
    });

    // ---- Lo que había quedado escrito ----
    let banner = null;
    function offer() {
        banner?.remove();
        banner = null;
        const useless = offered.filter((draft) => !Object.keys(merge(draft).apply).length);
        offered = offered.filter((draft) => !useless.includes(draft));
        if (useless.length && !timer && same(values(), start)) box.write(others(useless));
        if (!offered.length) return;
        const [draft] = offered;
        banner = document.createElement('div');
        banner.className = 'adm-draft';
        banner.setAttribute('role', 'status');
        const changed = Object.keys(merge(draft).apply).map((key) => labelOf(form, key));
        const list = new Intl.ListFormat(locale()).format(changed.length > 3 ? [...changed.slice(0, 2), tr(`${changed.length - 2} más`, `${changed.length - 2} more`)] : changed);
        banner.innerHTML = `${icon('guardado')}<div><strong>${tr(`Tienes texto sin guardar de ${esc(time(draft.at))}`, `You have unsaved text from ${esc(time(draft.at))}`)}</strong><small>${restore ? tr('Quedó guardado en este dispositivo.', 'It was kept on this device.') : tr(`Quedó en este dispositivo: ${esc(list)}.`, `It was kept on this device: ${esc(list)}.`)}</small></div>
            <div class="adm-actions"><button class="adm-btn sm" type="button" data-draft="restore">${tr('Recuperar', 'Restore')}</button><button class="adm-btn ghost sm" type="button" data-draft="discard">${tr('Descartar', 'Discard')}</button></div>`;
        const title = form.querySelector(':scope > h2');
        if (title) title.after(banner); else form.prepend(banner);
        banner.addEventListener('click', (event) => {
            const choice = event.target.closest('[data-draft]')?.dataset.draft;
            if (!choice) return;
            offered = offered.slice(1);
            if (choice === 'restore') put(draft);
            offer();
            save();
            box.write(box.read().filter(({ at, by: tab }) => at !== draft.at || tab !== draft.by));
            if (!banner) (form.querySelector('[autofocus]') ?? form.querySelector('input:not([type="hidden"]), textarea, select'))?.focus({ preventScroll: true });
        });
    }
    function put(draft) {
        const { apply, clash } = merge(draft);
        if (restore) restore(apply, draft);
        else {
            for (const [key, value] of Object.entries(apply)) fill(form, key, value);
            for (const key of Object.keys(apply)) { const found = form.elements.namedItem(key); const input = found instanceof RadioNodeList ? found[0] : found; for (const type of ['input', 'change']) input?.dispatchEvent(new Event(type, { bubbles: true })); }
        }
        form.querySelector('.adm-draft-clash')?.remove();
        if (!clash.length || (restore && !label)) return;
        const warning = document.createElement('p');
        warning.className = 'adm-note adm-draft-clash';
        const names = new Intl.ListFormat(locale()).format(restore ? [label] : clash.map((key) => labelOf(form, key)));
        warning.textContent = tr(`Después de que lo escribiste, otra persona cambió: ${names}. Aquí ves lo tuyo; si guardas, reemplaza lo de esa persona.`, `After you wrote this, someone else changed: ${names}. You’re seeing yours; if you save, it replaces theirs.`);
        const title = form.querySelector(':scope > h2');
        if (title) title.after(warning); else form.prepend(warning);
    }
    offer();
}
