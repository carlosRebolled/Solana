// Llamadas de la versión de demostración: el horario y las llamadas, guardados en este navegador. El campus y el panel de
// demostración usan lo mismo, así que una llamada pedida en el campus aparece en el panel y su respuesta vuelve al campus. Nadie
// más las recibe. Las filas tienen la forma de la tabla `calls` y las reglas son las del servidor (call-rules.js).
import { demoAccount } from './data.js';
import { CallProblem, NO_HOURS, PROBLEMS, accepted, callNotice, cancelled, cleanRequest, holdsTime, isLive, plusDays, requested, schoolDay, schoolMoment, slotsOf, studentView, weekday } from './call-rules.js';

export const DEMO_CALLS_KEY = 'solara-demo-calls';
const [DAYTIME, NONE] = [[['09:00', '12:00'], ['14:00', '17:00']], []];
// Horario de ejemplo: las dos pantallas dicen que lo es mientras nadie lo cambie en el panel.
const SAMPLE_HOURS = { ...NO_HOURS, open: true, week: { 1: DAYTIME, 2: DAYTIME, 3: DAYTIME, 4: DAYTIME, 5: DAYTIME, 6: NONE, 7: NONE }, notice: 12, ahead: 14, channels: ['video', 'phone'] };

// Personas de ejemplo del panel (demo-u1…). Sus fechas se cuentan desde hoy hasta que alguien las cambia.
function examples() {
    const today = schoolDay(Date.now());
    const workday = (days, step) => { let day = plusDays(today, days); while (weekday(day) > 5) day = plusDays(day, step); return day; };
    const row = (id, user, status, day, time, extra) => {
        const start = schoolMoment(day, time);
        const end = new Date(Date.parse(start) + 30 * 60_000).toISOString();
        const at = schoolMoment(plusDays(today, -4), '10:00');
        return {
            id, user_id: user, status, active: status === 'done' ? 0 : 1, starts_at: start, ends_at: end, duration: 30, options: [], expires_at: end, topic: 'course', channel: 'video', phone: null, note: '', timezone: 'America/Costa_Rica', link: '', message: '',
            assigned_to: null, created_by: null, cancelled_by: null, reason: '', previous_at: null, created_at: at, updated_at: at, confirmed_at: status === 'requested' ? null : at, closed_at: null, ...extra
        };
    };
    return [
        row('ejemplo-1', 'demo-u1', 'requested', workday(3, 1), '10:00', {}),
        row('ejemplo-2', 'demo-u2', 'confirmed', workday(1, 1), '15:00', { topic: 'certificate', timezone: 'America/New_York', link: 'https://meet.example.com/solara', assigned_to: 'demo-editor' }),
        row('ejemplo-3', 'demo-u3', 'done', workday(-2, -1), '11:00', { topic: 'account', channel: 'phone', assigned_to: 'demo-admin' })
    ];
}

let memory = null; // sin almacenamiento: dura lo que la página
function read() {
    let saved = memory;
    try { saved = JSON.parse(localStorage.getItem(DEMO_CALLS_KEY)) ?? memory; } catch { /* se queda con lo de la página */ }
    const calls = saved?.calls ?? [];
    return { hours: saved?.hours ?? SAMPLE_HOURS, hoursAt: saved?.hoursAt ?? null, notices: saved?.notices ?? [], calls: [...examples().filter((row) => !calls.some((other) => other.id === row.id)), ...calls] };
}
// `edit(state)` cambia el horario o las filas; lo que devuelve es la respuesta. Los ejemplos sin tocar no se guardan.
export function changeDemoCalls(edit) {
    const state = read();
    const before = new Map(state.calls.map((row) => [row.id, JSON.stringify(row)]));
    const result = edit(state);
    const untouched = new Set(examples().filter((row) => before.get(row.id) === JSON.stringify(state.calls.find((other) => other.id === row.id))).map((row) => row.id));
    memory = { hours: state.hours, hoursAt: state.hoursAt, notices: state.notices.slice(-30), calls: state.calls.filter((row) => !untouched.has(row.id)) };
    try { localStorage.setItem(DEMO_CALLS_KEY, JSON.stringify(memory)); } catch { /* sin almacenamiento */ }
    return result;
}
export const readDemoCalls = read;
export function resetDemoCalls() { memory = null; try { localStorage.removeItem(DEMO_CALLS_KEY); } catch { /* sin almacenamiento */ } }
// Avisa cuando la otra pestaña cambia algo. `key` es null si se borró todo.
export const onDemoCalls = (run) => addEventListener('storage', ({ key }) => { if (key === DEMO_CALLS_KEY || key === null) run(); });

// ---------- Cuentas que comparten el campus y el panel ----------

export const busyOf = (state, except = '', now = Date.now()) => state.calls.filter((row) => row.id !== except && holdsTime(row) && Date.parse(row.ends_at) > now);
export const hasRoom = (state, start, duration, except = '') => busyOf(state, except).filter((row) => Date.parse(row.starts_at) < Date.parse(start) + duration * 60_000 && row.ends_at > start).length < state.hours.capacity;
export const activeOf = (state, userId) => state.calls.find((row) => row.user_id === userId && isLive(row)) ?? null;
export const stampAfter = (before) => new Date(Math.max(Date.now(), before ? Date.parse(before) + 1 : 0)).toISOString();
// Guarda el cambio en la fila y, si le toca a quien prueba la demostración, el aviso de su campana.
export function apply(state, row, changes, kind = null) {
    Object.assign(row, changes, { updated_at: stampAfter(row.updated_at) });
    if (kind && row.user_id === demoAccount.id) state.notices.push({ id: `llamada:${row.id}:${row.updated_at}`, at: row.updated_at, ...callNotice(kind, row) });
    return row;
}
export function addCall(state, row) {
    for (const other of state.calls) if (other.user_id === row.user_id && other.active && !isLive(other)) other.active = 0;
    const at = new Date().toISOString();
    state.calls.push({ id: `demo-llamada-${Date.now().toString(36)}${state.calls.length}`, active: 1, assigned_to: null, created_by: null, cancelled_by: null, reason: '', previous_at: null, message: '', created_at: at, closed_at: null, confirmed_at: null, ...row, updated_at: null });
    return state.calls.at(-1);
}

// ---------- Campus ----------

const tr = (es, en) => (globalThis.document?.documentElement.lang === 'en' ? en : es);
const failure = (code) => { const [es, en, field, status = 400] = PROBLEMS[code]; return Object.assign(new Error(tr(es, en)), { status, code: status === 409 ? 'conflict' : 'bad_request', details: { reason: code, ...(field ? { field } : {}) } }); };
const guard = (run) => { try { return run(); } catch (error) { throw error instanceof CallProblem ? failure(error.code) : error; } };
const isMine = (row) => row.user_id === demoAccount.id;

function view() {
    const state = read();
    const active = activeOf(state, demoAccount.id);
    const own = state.calls.filter(isMine);
    const last = own.at(-1);
    return {
        staff: false, example: state.hoursAt === null, open: state.hours.open, duration: state.hours.duration, channels: state.hours.channels, confirm: state.hours.confirm, slots: slotsOf(state.hours, { busy: busyOf(state, active?.id) }), phone: null,
        call: active ? studentView(active, (start, row) => Date.parse(start) > Date.now() && hasRoom(state, start, row.duration, row.id)) : null,
        cancelled: !active && last?.status === 'cancelled' && last.cancelled_by === 'team' ? studentView(last) : null,
        held: own.filter((row) => row.status === 'done' || (row.status === 'confirmed' && Date.parse(row.ends_at) <= Date.now())).map((row) => studentView(row))
    };
}
const offered = (state, start, except = '') => { if (start && !slotsOf(state.hours, { busy: busyOf(state, except) }).includes(start)) throw failure('taken'); };
const find = (state, id) => { const row = state.calls.find((item) => item.id === id && isMine(item)); if (!row || !isLive(row)) throw failure('closed'); return row; };

/** Las mismas respuestas que /api/me/calls, sobre este navegador. */
export const demoStudentCalls = {
    async show() { return view(); },
    async store(body) {
        guard(() => changeDemoCalls((state) => {
            if (activeOf(state, demoAccount.id)) throw failure('active');
            const request = cleanRequest(body, state.hours, Date.now());
            offered(state, request.start);
            const next = requested(request, state.hours, Date.now());
            const row = addCall(state, { user_id: demoAccount.id, ...next });
            apply(state, row, {}, row.status === 'confirmed' ? 'confirmed' : null);
        }));
        return view();
    },
    async update(id, body) {
        guard(() => changeDemoCalls((state) => {
            const row = find(state, id);
            if (body.action === 'accept') {
                const next = accepted(row, body.start, Date.now());
                if (!hasRoom(state, body.start, row.duration, row.id)) throw failure('taken');
                return apply(state, row, next, 'confirmed');
            }
            const request = cleanRequest(body, state.hours, Date.now());
            offered(state, request.start, row.id);
            const next = requested(request, state.hours, Date.now(), row);
            return apply(state, row, next, next.status === 'confirmed' ? 'confirmed' : null);
        }));
        return view();
    },
    async destroy(id) {
        guard(() => changeDemoCalls((state) => apply(state, find(state, id), cancelled('student', '', Date.now()))));
        return view();
    }
};

// Avisos para la campana del campus de demostración (campus-inbox-demo.js).
export function demoCallNotices() {
    const state = read();
    const call = activeOf(state, demoAccount.id);
    const today = call?.status === 'confirmed' && Date.parse(call.starts_at) > Date.now() && schoolDay(call.starts_at) === schoolDay(Date.now()) ? [{ id: `llamada-hoy:${call.id}:${call.starts_at}`, at: null, ...callNotice('today', call) }] : [];
    return [...state.notices, ...today].map((row) => ({ id: row.id, kind: row.kind, link: '#chat/llamada', date: row.at, titleEs: row.title_es, titleEn: row.title_en, bodyEs: row.body_es, bodyEn: row.body_en }));
}
