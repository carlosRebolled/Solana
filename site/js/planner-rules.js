// Lo que cada persona agrega a su calendario: notas, eventos y pendientes. Aquí van solo las cuentas (qué días cae, qué pasa al
// moverlo o quitarlo), sin pantalla ni almacenamiento; los datos viven en campus-planner.js.
//
// { id, kind: 'note' | 'event' | 'todo', title, date: 'AAAA-MM-DD', color, time?, end?: 'HH:MM', text?, course?,
//   repeat?: 'week' | 'month', until?: último día que se repite, skip?: [días quitados], done?: [días marcados como hechos] }
// Lo vacío no se guarda. Las horas son «de pared»: a las 7 p. m. sigue siendo a las 7 p. m. si la persona viaja.
export const ENTRY_KINDS = ['note', 'event', 'todo'];
export const COLORS = ['sand', 'sage', 'lilac', 'sky', 'coral', 'lime'];
export const KIND_COLOR = { note: 'sand', event: 'sage', todo: 'lilac' };
export const REPEATS = ['week', 'month'];
export const MAX_TITLE = 120;
export const MAX_TEXT = 1000;

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const utc = (key) => new Date(`${key}T00:00:00Z`);
export const isDay = (value) => /^\d{4}-\d\d-\d\d$/.test(value ?? '') && !Number.isNaN(utc(value).getTime()) && keyOf(utc(value)) === value;
export const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '');
export const shiftDay = (key, days) => { const date = utc(key); date.setUTCDate(date.getUTCDate() + days); return keyOf(date); };
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 864e5);
const lastOf = (year, month) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const monthsBetween = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
// El mismo número de día, `months` meses después; en un mes más corto, su último día.
function monthAhead(key, months, number = Number(key.slice(8))) {
    const first = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + months, 1));
    return `${keyOf(first).slice(0, 8)}${pad(Math.min(number, lastOf(first.getUTCFullYear(), first.getUTCMonth())))}`;
}

const text = (value, max) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const days = (value) => (Array.isArray(value) ? [...new Set(value.filter(isDay))].sort() : []);
// Una anotación bien formada, o null si no se puede leer (viene del navegador o de otro dispositivo).
export function cleanEntry(raw) {
    const title = text(raw?.title, MAX_TITLE).replace(/\s+/g, ' ');
    if (typeof raw?.id !== 'string' || !raw.id || !title || !isDay(raw.date)) return null;
    const kind = ENTRY_KINDS.includes(raw.kind) ? raw.kind : 'note';
    const time = isTime(raw.time) ? raw.time : '';
    const repeat = REPEATS.includes(raw.repeat) ? raw.repeat : '';
    return Object.fromEntries(Object.entries({
        id: raw.id, kind, title, date: raw.date, color: COLORS.includes(raw.color) ? raw.color : KIND_COLOR[kind],
        time, end: time && isTime(raw.end) && raw.end > time ? raw.end : '', text: text(raw.text, MAX_TEXT), course: text(raw.course, 80),
        repeat, until: repeat && isDay(raw.until) && raw.until >= raw.date ? raw.until : '', skip: repeat ? days(raw.skip) : [], done: kind === 'todo' ? days(raw.done) : []
    }).filter(([, value]) => value.length));
}
export const cleanEntries = (value) => (Array.isArray(value) ? value.map(cleanEntry).filter(Boolean) : []);

// ── Días en que cae ──
export function fallsOn(entry, key) {
    if (key < entry.date || (entry.until && key > entry.until) || entry.skip?.includes(key)) return false;
    if (entry.repeat === 'week') return daysBetween(entry.date, key) % 7 === 0;
    if (entry.repeat === 'month') return monthAhead(entry.date, monthsBetween(entry.date, key)) === key;
    return key === entry.date;
}
export const isDone = (entry, key) => Boolean(entry.done?.includes(key));
// Todas las veces entre dos días, los dos incluidos: [{ entry, date, done }].
export function occurrences(entries, from, to) {
    const list = [];
    for (const entry of entries) {
        if (entry.date > to || (entry.until && entry.until < from)) continue;
        const add = (date) => { if (date >= from && date <= to && fallsOn(entry, date)) list.push({ entry, date, done: isDone(entry, date) }); };
        if (!entry.repeat) { add(entry.date); continue; }
        const skipped = entry.date >= from ? 0 : entry.repeat === 'week' ? Math.floor(daysBetween(entry.date, from) / 7) : monthsBetween(entry.date, from);
        const nth = (n) => (entry.repeat === 'week' ? shiftDay(entry.date, n * 7) : monthAhead(entry.date, n));
        for (let n = skipped, date = nth(n); date <= to; n += 1, date = nth(n)) add(date);
    }
    return list;
}
// La primera vez desde un día (el mismo incluido), o null. Ocho años alcanzan para cualquier repetición con días quitados.
export const nextTime = (entry, from) => occurrences([entry], from, entry.repeat ? shiftDay(from, 366) : entry.date)[0]?.date ?? null;

// ── Cambios ── cada uno devuelve la lista nueva. `scope`, si se repite: 'one' (solo ese día), 'next' (ese y los que siguen) o 'all'.
const replace = (list, id, ...entries) => list.flatMap((item) => (item.id === id ? entries.filter(Boolean) : [item]));
const before = (entry, date) => { const until = shiftDay(date, -1); return nextTime(entry, entry.date) < date ? cleanEntry({ ...entry, until, skip: entry.skip?.filter((key) => key <= until), done: entry.done?.filter((key) => key <= until) }) : null; };

export function changeEntry(list, id, date, patch, { scope = 'all', newId }) {
    const entry = list.find((item) => item.id === id);
    if (!entry) return list;
    const to = patch.date ?? date;
    if (!entry.repeat) return replace(list, id, cleanEntry({ ...entry, ...patch, date: to, done: entry.done?.length ? [to] : [] }));
    if (scope === 'one') {
        const single = cleanEntry({ ...entry, ...patch, id: newId, date: to, repeat: '', until: '', skip: [], done: isDone(entry, date) ? [to] : [] });
        return replace(list, id, cleanEntry({ ...entry, skip: [...entry.skip ?? [], date] }), single);
    }
    // Lo que estaba quitado o hecho se corre lo mismo que se corrió el día.
    const repeat = patch.repeat ?? entry.repeat;
    const number = Number(to.slice(8));
    // Sin moverla no se corre nada: en una serie del día 31, abrir la del 28 de febrero para cambiar el título no la pasa al 28.
    const carry = (key) => (to === date ? key : repeat === 'month' ? monthAhead(key, monthsBetween(date, to), number) : shiftDay(key, daysBetween(date, to)));
    const moved = (keys = [], from = '') => (repeat === entry.repeat ? keys.filter((key) => key >= from).map(carry) : []);
    // Al correr una serie que ya tenía un último día, ese día se corre con ella, salvo que se haya elegido otro.
    const until = patch.until !== undefined && patch.until !== (entry.until ?? '') ? patch.until : entry.until ? shiftDay(entry.until, Math.max(0, daysBetween(date, to))) : '';
    const following = { ...entry, ...patch, until };
    const first = nextTime(entry, entry.date) ?? entry.date;
    if (scope === 'next' && date > first) {
        // Si parte de un mes más corto que su día (el 28 de febrero de una serie del 31), empieza a contar en el mes de antes, con ese día quitado.
        const start = to === date && repeat === 'month' && entry.repeat === 'month' ? monthAhead(entry.date, monthsBetween(entry.date, date) - (date.slice(8) < entry.date.slice(8) ? 1 : 0)) : to;
        return replace(list, id, before(entry, date), cleanEntry({ ...following, id: newId, date: start, skip: [...(start < to ? [start] : []), ...moved(entry.skip, date)], done: moved(entry.done, date) }));
    }
    return replace(list, id, cleanEntry({ ...following, date: repeat ? (repeat === entry.repeat ? carry(entry.date) : entry.date) : to, skip: moved(entry.skip), done: moved(entry.done) }));
}

export function removeEntry(list, id, date, { scope = 'all' } = {}) {
    const entry = list.find((item) => item.id === id);
    if (!entry) return list;
    if (!entry.repeat || scope === 'all') return replace(list, id);
    if (scope === 'next') return replace(list, id, before(entry, date));
    const rest = cleanEntry({ ...entry, skip: [...entry.skip ?? [], date] });
    return replace(list, id, rest.until && !occurrences([rest], rest.date, rest.until).length ? null : rest);
}

export const markEntry = (list, id, date, done) => list.map((entry) => (entry.id === id ? cleanEntry({ ...entry, done: done ? [...entry.done ?? [], date] : (entry.done ?? []).filter((key) => key !== date) }) : entry));

// Lo que cambió entre dos listas, para deshacerlo después sin tocar lo que haya llegado de otro dispositivo.
export function difference(from, to) {
    const [was, now] = [from, to].map((list) => new Map(list.map((entry) => [entry.id, entry])));
    return [...new Set([...was.keys(), ...now.keys()])].filter((id) => JSON.stringify(was.get(id)) !== JSON.stringify(now.get(id))).map((id) => ({ id, was: was.get(id) ?? null }));
}
export const restore = (list, changes) => [...list.filter((entry) => !changes.some(({ id }) => id === entry.id)), ...changes.map(({ was }) => was).filter(Boolean)];

// Regla de repetición para el archivo .ics. En los meses cortos, el último día: se dan los candidatos y se toma el último.
export function repeatRule(entry) {
    if (!entry.repeat) return '';
    const number = Number(entry.date.slice(8));
    const by = entry.repeat === 'week' ? 'FREQ=WEEKLY' : `FREQ=MONTHLY;BYMONTHDAY=${number > 28 ? `${Array.from({ length: number - 27 }, (_, index) => 28 + index).join(',')};BYSETPOS=-1` : number}`;
    return `RRULE:${by}${entry.until ? `;UNTIL=${entry.until.replaceAll('-', '')}${entry.time ? 'T235959' : ''}` : ''}`;
}
