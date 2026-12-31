// Guarda en la cuenta lo que cambia en el campus (avance, notas, favoritos…). Las pantallas leen y escriben
// localStorage, igual que en la demostración, y aquí se envía al servidor.
//
// Cada cambio queda anotado en el navegador, junto con el valor del que partió, hasta que el servidor lo confirma. Así no
// se pierde sin conexión, con la sesión vencida o al cerrar la pestaña, y el servidor sabe qué cambió aquí para unirlo con
// lo de otro dispositivo (server/src/lib/stateMerge.js).
//
// Avisa en `window` con `solara:sync` (cómo va el envío: saving, saved, offline, expired, rejected u outdated, si las clases
// de un curso cambiaron de orden con esta página abierta), `solara:state` (llegó algo de otro dispositivo) y
// `solara:credits` (créditos ganados con lo que se guardó). Al cerrar la página avisa antes de enviar con `solara:leaving`,
// para que las pantallas anoten lo último (ver onLeave en campus-activity.js).
const LISTS = ['solara-demo-progress', 'solara-demo-marks', 'solara-demo-saved', 'solara-demo-log', 'solara-demo-favorites', 'solara-demo-calendar', 'solara-demo-outings', 'solara-demo-notebooks'];
const OBJECTS = ['solara-demo-notes', 'solara-demo-last', 'solara-demo-activity', 'solara-demo-goal', 'solara-demo-positions', 'solara-demo-prefs', 'solara-demo-badges', 'solara-demo-profile', 'solara-demo-practice'];
const KEYS = [...LISTS, ...OBJECTS];
const PROGRESS = 'solara-demo-progress';
// Cambian cada pocos segundos mientras se ve un video: se envían más espaciadas (o antes, junto con otro cambio).
const FREQUENT = ['solara-demo-activity', 'solara-demo-positions'];
const SOON = 1500;
const LATER = 20_000;

const nativeSet = typeof Storage === 'undefined' ? null : Storage.prototype.setItem;
const nativeRemove = typeof Storage === 'undefined' ? null : Storage.prototype.removeItem;
const set = (key, value) => nativeSet.call(localStorage, key, value);
const remove = (key) => nativeRemove.call(localStorage, key);

// Anotaciones de un cambio sin confirmar. Si no caben en el navegador, se llevan en la memoria de esta página.
const noteOf = (key) => `solara-unsent:${key}`; // el valor del que partió ('' si en la cuenta no había nada)
const triedOf = (key) => `solara-tried:${key}`; // el último valor enviado, mientras no se sepa si llegó
const ORDER = 'solara-lessons'; // con qué orden de clases se marcó el avance
const memory = new Map();
const read = (name) => memory.get(name) ?? localStorage.getItem(name);
const write = (name, value) => { try { set(name, value); memory.delete(name); } catch { memory.set(name, value); } };
const erase = (name) => { memory.delete(name); remove(name); };
const baseOf = (key) => read(noteOf(key));
const settle = (key) => { for (const name of [noteOf(key), triedOf(key), ...(key === PROGRESS ? [ORDER] : [])]) erase(name); };
// Quitar una clave es dejarla vacía: si se borrara en la cuenta, otro dispositivo la volvería a subir.
const valueOf = (key) => localStorage.getItem(key) ?? (LISTS.includes(key) ? '[]' : '{}');

const sending = new Map(); // clave → envío en camino (una promesa)
const refused = new Map(); // clave → { value, message } que el servidor no acepta: no se repite hasta que cambie
const waiting = () => KEYS.filter((key) => baseOf(key) !== null && refused.get(key)?.value !== valueOf(key));
// Si queda algo que la cuenta todavía no tiene, aunque no se pueda enviar.
export const hasUnsaved = () => put !== null && KEYS.some((key) => baseOf(key) !== null);

let put = null; // cómo se envía; null si no hay sesión
let lessonOrder = () => ({}); // con qué orden de clases se abrió esta página
let paused = false; // la sesión venció: no se envía hasta volver a entrar
let timer = null;
let due = 0;
let retry = 0;
let confirmed = 0;

const announce = (name, detail) => { dispatchEvent(new CustomEvent(name, { detail })); };
let told = 'saved'; // el último aviso de esta pestaña
const tell = (state, detail) => { told = state; announce('solara:sync', { state, ...detail }); };
// Otra pestaña ya envió lo que aquí había quedado sin salir: el aviso «Sin conexión» se quita.
const sentElsewhere = () => { if (put && !paused && told === 'offline' && !hasUnsaved()) { retry = 0; tell('saved', { keys: [] }); } };
// Un envío a la vez, también entre las pestañas abiertas: si dos mandan lo mismo, el tiempo de estudio se sumaría doble.
const inTurn = (work) => (navigator.locks ? navigator.locks.request('solara-sync', work) : work());

function schedule(wait) {
    const at = Date.now() + wait;
    if (timer && due <= at) return;
    clearTimeout(timer);
    due = at;
    timer = setTimeout(flush, wait);
}

function changed(key, before) {
    if (baseOf(key) === null) {
        write(noteOf(key), before ?? '');
        erase(triedOf(key));
        if (key === PROGRESS) write(ORDER, JSON.stringify(lessonOrder()));
    }
    schedule(FREQUENT.includes(key) ? LATER : SOON);
}

const packet = (key, value) => ({ value, base: baseOf(key) || null, ...(key === PROGRESS && read(ORDER) ? { lessons: JSON.parse(read(ORDER)) } : {}) });

// Envía una clave. Si ya va un valor suyo en camino, espera la respuesta. Devuelve { error } o { merged }.
async function send(key) {
    while (sending.has(key)) await sending.get(key);
    if (!put || !waiting().includes(key)) return {};
    // No se supo si el envío anterior llegó. Primero se repite tal cual (si había llegado, no cambia nada) y después va lo
    // nuevo, que parte de ahí: enviarlo junto contaría dos veces lo que ya estaba guardado.
    const tried = read(triedOf(key));
    if (tried !== null && tried !== valueOf(key)) {
        const result = await carry(key, tried);
        if ((result.error && !isRefusal(result.error)) || !waiting().includes(key)) return result;
    }
    return carry(key, valueOf(key));
}

function carry(key, value) {
    const done = deliver(key, value).finally(() => sending.delete(key));
    sending.set(key, done);
    return done;
}

const isRefusal = (error) => [400, 413].includes(error.status);

async function deliver(key, value) {
    const doubtful = read(triedOf(key)) !== null;
    write(triedOf(key), value);
    let result;
    try {
        result = await put(key, packet(key, value));
    } catch (error) {
        if (isRefusal(error)) refused.set(key, { value, message: error.message });
        // Con una respuesta clara se sabe que este envío no se guardó. Si ya había uno en duda, la duda sigue.
        if (isRefusal(error) || (!doubtful && error.status >= 400 && error.status < 500)) erase(triedOf(key));
        if (error.code === 'lessons_changed') keepSaved(key, error.details.courses);
        return { error };
    }
    const saved = result.value ?? value;
    confirmed += 1;
    refused.delete(key);
    if (result.earned > 0) announce('solara:credits', { earned: result.earned });
    // Siguió cambiando mientras tanto: lo que falta por enviar parte de lo que se acaba de guardar.
    if (valueOf(key) !== value) { write(noteOf(key), value); erase(triedOf(key)); return {}; }
    settle(key);
    if (saved === value) return {};
    try { set(key, saved); } catch { return {}; } // no cabe: aquí sigue lo de antes, y en la cuenta está todo
    return { merged: true };
}

// Las clases de esos cursos ya no tienen el número con el que se marcaron: en ellos queda el avance que tiene la cuenta.
function keepSaved(key, courses) {
    const moved = (item) => courses.includes(String(item).split(':')[0]);
    const list = (text) => { try { return JSON.parse(text).filter(Boolean); } catch { return []; } };
    write(key, JSON.stringify([...list(valueOf(key)).filter((item) => !moved(item)), ...list(baseOf(key)).filter(moved)]));
    erase(triedOf(key));
}

// Envía lo pendiente. Termina cuando se guardó o falló; nunca lanza un error.
export async function flush() {
    clearTimeout(timer);
    timer = null;
    if (put && !paused && waiting().length) await inTurn(sendWaiting); else sentElsewhere();
}

async function sendWaiting() {
    const keys = put && !paused ? waiting() : [];
    if (!keys.length) { sentElsewhere(); return; }
    tell('saving', { keys });
    const results = await Promise.all(keys.map(send));
    if (!put) return;
    const merged = keys.filter((key, index) => results[index].merged);
    if (merged.length) announce('solara:state', { keys: merged });
    const errors = results.flatMap(({ error }) => error ?? []);
    if (errors.some((error) => error.code === 'other_account')) { location.reload(); return; }
    if (errors.some((error) => error.status === 401)) { pauseSync(); return; }
    if (errors.some((error) => error.code === 'lessons_changed')) { schedule(0); tell('outdated'); return; }
    if (errors.some((error) => !isRefusal(error))) {
        retry = Math.min(60_000, retry * 2 || 5000);
        schedule(retry);
        tell('offline');
        return;
    }
    retry = 0;
    const [rejected] = KEYS.filter((key) => baseOf(key) !== null && refused.get(key)?.value === valueOf(key));
    if (rejected) tell('rejected', { message: refused.get(rejected).message });
    else if (waiting().length) schedule(SOON);
    else tell('saved', { keys });
}

// Al cerrar la página no se puede esperar la respuesta: sale de una vez lo que falte, primero lo más corto (el navegador
// solo termina de enviar 64 KB). Un solo envío por clave: si ya va uno en camino, o no se sabe si llegó el anterior, lo
// que cambió después espera a la próxima visita, porque las anotaciones quedan.
function sendOnExit() {
    if (!put || paused) return;
    for (const key of waiting().filter((name) => !sending.has(name)).sort((a, b) => valueOf(a).length - valueOf(b).length)) {
        const value = read(triedOf(key)) ?? valueOf(key);
        write(triedOf(key), value);
        put(key, packet(key, value)).catch(() => {});
    }
}

// Pone en el navegador lo que hay en la cuenta y devuelve las claves que cambiaron. Lo que falta por enviar no se toca: el
// servidor lo une al recibirlo. `since` (de confirmedSends) descarta una respuesta que se pidió antes del último guardado.
export const confirmedSends = () => confirmed;
export function applyState(state, since = confirmed) {
    const wasPaused = paused;
    paused = false;
    const keys = [];
    for (const key of since === confirmed ? KEYS : []) {
        const saved = state[key] ?? null;
        const here = localStorage.getItem(key);
        // El envío del que no se sabía sí llegó: lo que falte parte de ahí.
        if (saved !== null && saved === read(triedOf(key))) { write(noteOf(key), saved); erase(triedOf(key)); }
        if (saved === here) settle(key);
        else if (baseOf(key) === null) {
            // La cuenta no tiene nada y aquí sí: todavía no se había enviado.
            if (saved === null && !['[]', '{}'].includes(here)) { write(noteOf(key), ''); continue; }
            try { if (saved === null) remove(key); else set(key, saved); keys.push(key); } catch { /* no cabe: aquí sigue lo de antes */ }
        }
    }
    if (put && waiting().length) schedule(0);
    else if (put && wasPaused) tell('saved', { keys }); // volvió a entrar en otra pestaña y no quedaba nada por enviar
    return keys;
}

export function pauseSync() {
    paused = true;
    tell('expired');
}
export const isExpired = () => paused;

// Desde aquí se vigila cada escritura en localStorage. `sendKey(clave, { value, base, lessons })` la guarda en la cuenta y
// `order()` da el orden de clases con el que se abrió la página, { curso: versión }. `stillMine()` dice si el navegador sigue
// con la cuenta de esta página: si en otra pestaña entró otra persona, lo que se escriba aquí no debe llegar a su cuenta.
export function startSync(sendKey, order = lessonOrder, stillMine = () => true) {
    put = sendKey;
    lessonOrder = order;
    const watch = (native) => function watched(key, ...value) {
        const campus = this === localStorage && KEYS.includes(key);
        if (campus && put && !stillMine()) return;
        const before = campus ? [this.getItem(key)] : null;
        native.call(this, key, ...value);
        if (before && put && before[0] !== this.getItem(key)) changed(key, before[0]);
    };
    Storage.prototype.setItem = watch(nativeSet);
    Storage.prototype.removeItem = watch(nativeRemove);
    // Al salir, el navegador avisa primero con pagehide y después con visibilitychange: solo se envía una vez.
    let leaving = false;
    addEventListener('pagehide', () => { leaving = true; announce('solara:leaving'); sendOnExit(); });
    addEventListener('pageshow', () => { leaving = false; });
    addEventListener('online', flush);
    addEventListener('storage', ({ key }) => { if (key?.startsWith('solara-unsent:')) sentElsewhere(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !leaving) flush(); });
    if (waiting().length) schedule(0);
}

// Borra de este navegador lo del campus de una cuenta (al cerrar sesión o si entra otra persona).
export function clearCampus() {
    put = null;
    clearTimeout(timer);
    for (const key of KEYS) { remove(key); settle(key); }
}
