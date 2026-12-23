// Une los cambios del campus hechos en dos dispositivos. Cada guardado trae el valor del que partió (`base`): así se
// sabe qué cambió la persona en ese dispositivo, y eso se aplica sobre lo que ya está guardado sin borrar lo del otro.
// Lo que se agregó se suma y lo que se quitó se respeta. Si los dos cambiaron lo mismo vale el último en guardar,
// menos en las notas (quedan las líneas de los dos) y en el tiempo de estudio (se suma).
import { mergeText } from '../../../site/js/merge-text.js';

const parse = (text) => { try { return JSON.parse(text); } catch { return undefined; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const number = (value) => (Number.isFinite(value) ? value : 0);

// Dos formas de datos: un objeto {clave: valor} o una lista, donde cada elemento se reconoce por `keyOf`.
const object = {
    read: (value) => (value && typeof value === 'object' && !Array.isArray(value) ? new Map(Object.entries(value)) : null),
    write: (map) => Object.fromEntries(map)
};
const list = (keyOf = JSON.stringify, finish = (items) => items) => ({
    read: (value) => (Array.isArray(value) ? new Map(value.map((item) => [keyOf(item), item])) : null),
    write: (map) => finish([...map.values()])
});

const addStudyTime = (before, own, other) => ({
    ...other, ...own,
    ...Object.fromEntries(['lessons', 'seconds'].map((field) => [field, Math.max(0, number(other?.[field]) + number(own?.[field]) - number(before?.[field]))]))
});

// Cómo se une cada clave: su forma y, si los dos dispositivos cambiaron lo mismo, qué queda.
const RULES = {
    'solara-demo-progress': [list()],
    'solara-demo-saved': [list()],
    'solara-demo-favorites': [list()],
    'solara-demo-marks': [list((mark) => String(mark?.id))],
    // Historial reciente: los 40 últimos de los dos.
    'solara-demo-log': [list(undefined, (items) => items.sort((a, b) => number(b?.at) - number(a?.at)).slice(0, 40))],
    'solara-demo-notes': [object, mergeText],
    'solara-demo-activity': [object, addStudyTime],
    // Un logro conserva la fecha en que se obtuvo por primera vez.
    'solara-demo-badges': [object, (before, own, other) => Math.min(number(own), number(other))],
    'solara-demo-positions': [object],
    'solara-demo-prefs': [object],
    'solara-demo-profile': [object]
};

// `base`: lo que este dispositivo sabía que estaba guardado (null si nada); `mine`: su valor nuevo; `theirs`: lo
// guardado ahora (null si nada). Todos son texto JSON, y el resultado también.
export function mergeState(key, { base, mine, theirs }) {
    if (theirs === null || theirs === base || theirs === mine) return mine;
    if (mine === base) return theirs;
    const [shape, both = (before, own) => own] = RULES[key] ?? [];
    const [own, other] = shape ? [shape.read(parse(mine)), shape.read(parse(theirs))] : [];
    // Un valor único (la última clase vista, la meta semanal) o con otra forma: vale el último en guardar.
    if (!own || !other) return mine;
    const before = shape.read(parse(base ?? '')) ?? new Map();
    const merged = new Map(other);
    for (const id of new Set([...before.keys(), ...own.keys()])) {
        const [was, now, saved] = [before.get(id), own.get(id), other.get(id)];
        if (same(was, now) || same(now, saved)) continue;
        // Aquí se quitó: se quita, salvo que en el otro dispositivo haya cambiado mientras tanto.
        if (now === undefined) { if (same(was, saved)) merged.delete(id); } else merged.set(id, saved === undefined || same(was, saved) ? now : both(was, now, saved));
    }
    return JSON.stringify(shape.write(merged));
}
