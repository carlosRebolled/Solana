// Lo propio del calendario (#calendario): notas, eventos y pendientes de cada persona. Se guarda igual que las marcas de los
// videos: una lista con id en este navegador que, con servidor, campus-sync.js lleva a la cuenta. Las cuentas están en planner-rules.js.
import { store } from './campus-activity.js';
import { cleanEntry, cleanEntries, changeEntry, removeEntry, markEntry, difference, restore } from './planner-rules.js';

export const PLANNER_KEY = 'solara-demo-calendar';
// El servidor acepta hasta 300 KB por clave (MAX_STATE_BYTES): se avisa antes de llegar.
const FULL = 240_000;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

let cache = { raw: null, list: [] };
export function readEntries() {
    let raw = '';
    try { raw = localStorage.getItem(PLANNER_KEY) ?? ''; } catch { /* sin almacenamiento */ }
    if (raw !== cache.raw) cache = { raw, list: cleanEntries(store.read(PLANNER_KEY, [])) };
    return cache.list;
}
export const findEntry = (id) => readEntries().find((entry) => entry.id === id) ?? null;

const past = []; // lo que se puede deshacer, lo último al final
// '' si quedó guardado; 'full' si ya no cabe más; 'blocked' si el navegador no deja guardar.
function commit(next, remember = true) {
    const now = readEntries();
    if (JSON.stringify(next).length > FULL && next.length >= now.length) return 'full';
    const changes = difference(now, next);
    if (!changes.length) return '';
    if (!store.write(PLANNER_KEY, next)) return 'blocked';
    if (remember) { past.push(changes); if (past.length > 30) past.shift(); }
    dispatchEvent(new CustomEvent('solara:planner'));
    return '';
}
export const addEntry = (fields) => { const entry = cleanEntry({ ...fields, id: newId() }); return { entry, problem: entry ? commit([...readEntries(), entry]) : 'empty' }; };
// Varias a la vez: se guardan y se deshacen juntas.
export const addEntries = (list) => commit([...readEntries(), ...list.map((fields) => cleanEntry({ ...fields, id: newId() })).filter(Boolean)]);
// `date`: el día que se está cambiando. `patch.date`, el día nuevo.
export const editEntry = (id, date, patch, scope = 'all') => commit(changeEntry(readEntries(), id, date, patch, { scope, newId: newId() }));
export const deleteEntry = (id, date, scope = 'all') => commit(removeEntry(readEntries(), id, date, { scope }));
export const finishEntry = (id, date, done) => commit(markEntry(readEntries(), id, date, done));
// Devuelve los ids que volvieron a como estaban, o null si no hay nada que deshacer.
export function undoLast() {
    const changes = past.pop();
    if (!changes) return null;
    commit(restore(readEntries(), changes), false);
    return changes.map(({ id }) => id);
}
export const canUndo = () => past.length > 0;
