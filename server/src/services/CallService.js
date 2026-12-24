// Llamadas con el equipo: qué horas se ofrecen, quién se queda con cada una y qué aviso le llega a la persona. En qué queda una
// llamada con cada cambio lo dicen las reglas de site/js/call-rules.js.
import { badRequest, conflict, needsConfirmation, stale } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { takeAttempt } from '../lib/auth.js';
import { abilities, isStaff } from '../policies/StaffPolicy.js';
import { ensureStudent, findCall, findOwnCall } from '../policies/CallPolicy.js';
import { rule } from '../requests/calls.js';
import { Call } from '../models/Call.js';
import { TeamDesk } from '../models/TeamDesk.js';
import { User } from '../models/User.js';
import { notice } from './NotificationService.js';
import { findChat } from './ChatService.js';
import { NO_HOURS, PROBLEMS, accepted, callNotice, cancelled, confirmed, finished, insideHours, isLive, plusDays, proposed, requested, schoolDay, schoolMoment, slotsOf, studentView, teamView } from '../../../site/js/call-rules.js';

const CHANGES_PER_WINDOW = 15; // pedir, cambiar y cancelar, cada 15 minutos por persona (ver takeAttempt)
const iso = (now) => new Date(now).toISOString();
const problem = (code) => conflict(PROBLEMS[code][0], { ...(PROBLEMS[code][2] ? { field: PROBLEMS[code][2] } : {}), reason: code });
// Fecha del cambio: siempre posterior a la anterior, porque también dice si alguien cambió la llamada mientras tanto.
const stamp = (now, before = null) => iso(Math.max(now, before ? Date.parse(before) + 1 : 0));

async function schedule(env) {
    const row = await Call.hours(env.DB);
    return { hours: row?.data ?? NO_HOURS, version: row?.updated_at ?? null };
}
const limit = (env, user) => takeAttempt(env, { [`calls:${user.id}`]: CHANGES_PER_WINDOW });

// El aviso se guarda en el mismo lote que el cambio, y solo si el cambio quedó guardado.
const tell = (env, kind, row, now) => notice(env, { key: `call_${kind}:${row.id}:${row.updated_at}`, user: row.user_id, ...callNotice(kind, row, now) }, ['called', row.id, row.status, row.updated_at]);

// Guarda un cambio y su aviso. `room`: la hora tiene que estar libre. Si no se guardó, dice por qué.
async function change(env, row, changes, { now, room = {}, kind = null }) {
    const next = { ...row, ...changes, updated_at: stamp(now, row.updated_at) };
    const [saved] = await env.DB.batch([
        Call.updateStatement(env.DB, row.id, { ...changes, updated_at: next.updated_at }, row.updated_at, room),
        ...(kind ? tell(env, kind, next, now) : [])
    ]);
    if (saved.meta.changes) return next;
    const current = await Call.find(env.DB, row.id);
    if (!current || !current.active) throw problem('closed');
    if (current.updated_at !== row.updated_at) throw stale();
    throw problem('taken');
}

// ---------- Estudiante ----------

// A qué teléfono se le llama: el que escribió para esta llamada o, si la propuso el equipo, el de su perfil. Lo ve solo quien estudia
// hasta que acepta: antes, el equipo no lo recibe.
const phoneFor = (row, user) => row.phone ?? (row.channel === 'phone' ? user.phone ?? null : null);

export async function studentCalls(env, user, now = Date.now()) {
    if (isStaff(user)) return { staff: true };
    const { hours } = await schedule(env);
    const active = await Call.active(env.DB, user.id, iso(now));
    const [busy, history] = await Promise.all([Call.busy(env.DB, iso(now), active?.id), Call.history(env.DB, user.id, iso(now))]);
    // Una fecha que propuso el equipo pudo ocuparla otra persona mientras se decide.
    const isFree = (start, row) => Date.parse(start) > now && busy.filter((call) => call.starts_at < iso(Date.parse(start) + row.duration * 60_000) && call.ends_at > start).length < hours.capacity;
    return {
        staff: false, open: hours.open, duration: hours.duration, channels: hours.channels, confirm: hours.confirm, slots: slotsOf(hours, { now, busy }), phone: user.phone ?? null,
        call: active ? studentView(active.status === 'proposed' ? { ...active, phone: phoneFor(active, user) } : active, isFree) : null, cancelled: !active && history.cancelled ? studentView(history.cancelled) : null, held: history.held.map((row) => studentView(row))
    };
}

// Una hora elegida tiene que estar entre las que se ofrecen ahora.
async function ensureOffered(env, hours, start, now, except = '') {
    if (start && !slotsOf(hours, { now, busy: await Call.busy(env.DB, iso(now), except) }).includes(start)) throw problem('taken');
}

export async function requestCall(env, user, read, now = Date.now()) {
    ensureStudent(user);
    const { hours, version } = await schedule(env);
    const request = read(hours, now);
    const same = (row) => row.starts_at === request.start && JSON.stringify(row.options) === JSON.stringify(request.options);
    const before = await Call.active(env.DB, user.id, iso(now));
    // La misma otra vez (un doble clic, o la respuesta que no llegó): ya está pedida.
    if (before) { if (same(before)) return { repeated: true, row: before }; throw problem('active'); }
    await limit(env, user);
    await ensureOffered(env, hours, request.start, now);
    const at = iso(now);
    const row = { id: newId(), user_id: user.id, active: 1, assigned_to: null, created_by: null, created_at: at, updated_at: at, ...requested(request, hours, now) };
    const [, saved] = await env.DB.batch([
        Call.releaseStatement(env.DB, user.id, at), Call.insertStatement(env.DB, row, request.start ? { capacity: hours.capacity, hours: version } : null),
        ...(row.status === 'confirmed' ? tell(env, 'confirmed', row, now) : [])
    ]);
    if (saved.meta.changes) return { repeated: false, row };
    const other = await Call.active(env.DB, user.id, at);
    if (other && same(other)) return { repeated: true, row: other };
    throw problem(other ? 'active' : 'taken');
}

// Aceptar una fecha propuesta o cambiar la hora y los datos.
export async function changeOwnCall(env, user, id, { action, version }, body, read, now = Date.now()) {
    ensureStudent(user);
    const row = await findOwnCall(env, user, id);
    if (!isLive(row, now)) throw problem('closed');
    if (version && version !== row.updated_at) throw stale();
    await limit(env, user);
    const { hours, version: published } = await schedule(env);
    if (action === 'accept') return change(env, row, { ...rule(() => accepted(row, body.start, now)), phone: phoneFor(row, user) }, { now, room: { capacity: hours.capacity }, kind: 'confirmed' });
    const request = read(hours, now);
    await ensureOffered(env, hours, request.start, now, row.id);
    const next = rule(() => requested(request, hours, now, row));
    return change(env, row, next, { now, room: request.start ? { capacity: hours.capacity, hours: published } : {}, kind: next.status === 'confirmed' ? 'confirmed' : null });
}

export async function cancelOwnCall(env, user, id, now = Date.now()) {
    ensureStudent(user);
    const row = await findOwnCall(env, user, id);
    // Cancelar dos veces no es un error: ya quedó.
    if (row.status === 'cancelled') return row;
    if (!isLive(row, now)) throw problem('closed');
    await limit(env, user);
    return change(env, row, cancelled('student', '', now), { now });
}

// ---------- Equipo ----------

const shown = (staff, row, now) => ({ ...teamView(row, now), ...(abilities.users(staff) ? { userId: row.user_id } : {}) });

export async function teamCalls(env, staff, { view, q, id, chat, limit: size, offset }, now = Date.now()) {
    const at = iso(now);
    const { hours } = await schedule(env);
    const common = async () => ({ counts: await Call.counts(env.DB, at), open: hours.open, team: await TeamDesk.members(env.DB) });
    if (id) return { ...(await common()), calls: [shown(staff, await findCall(env, id), now)] };
    if (chat) { const active = await Call.active(env.DB, (await findChat(env, chat)).user_id, at); return { ...(await common()), calls: active ? [shown(staff, active, now)] : [] }; }
    const [{ rows, total }, dropped, more] = await Promise.all([Call.page(env.DB, { view, q, now: at, limit: size, offset }), view === 'upcoming' && !q && !offset ? Call.dropped(env.DB, at) : [], common()]);
    return { ...more, calls: rows.map((row) => shown(staff, row, now)), dropped: dropped.map((row) => shown(staff, row, now)), total };
}
export const callCounts = (env, now = Date.now()) => Call.counts(env.DB, iso(now));

// Quien atiende debe ser del equipo. Si ya estaba, no se revisa otra vez: su cuenta pudo cambiar después.
async function ensureMember(env, id, before = null) {
    if (id && id !== before && !(await TeamDesk.isMember(env.DB, id))) throw badRequest('Esa persona ya no es del equipo. Elige otra.', { field: 'assigned_to' });
}

// Devuelve { row, action } para el registro. Confirmar encima de otra llamada pide permiso: el equipo puede tener a alguien más.
export async function changeCall(env, staff, id, { action, version, start, options, link, message, reason, assigned_to: assigned }, { confirmed: agreed = false } = {}, now = Date.now()) {
    const row = await findCall(env, id);
    if (!row.active) throw problem('closed');
    if (version !== row.updated_at) throw stale();
    if (['done', 'missed'].includes(action)) return { row: await change(env, row, rule(() => finished(row, action === 'done', now)), { now }), action: `call.${action}` };
    if (!isLive(row, now)) throw problem('closed');
    if (action === 'cancel') return { row: await change(env, row, cancelled('team', reason, now), { now, kind: 'cancelled' }), action: 'call.cancel' };
    await ensureMember(env, assigned, row.assigned_to);
    if (action === 'propose') return { row: await change(env, row, { ...rule(() => proposed(row, { options, message, link }, now)), assigned_to: assigned ?? row.assigned_to ?? staff.id }, { now, kind: 'proposed' }), action: 'call.propose' };
    const changes = { ...rule(() => confirmed(row, { start, link, message }, now)), assigned_to: assigned === undefined ? row.assigned_to ?? staff.id : assigned };
    const was = row.status === 'confirmed';
    // Solo cambió quién la atiende: a la persona no le cambia nada.
    const visible = !was || changes.starts_at !== row.starts_at || changes.link !== row.link || (changes.message && changes.message !== row.message);
    const { hours } = await schedule(env);
    const moves = changes.starts_at !== row.starts_at;
    try {
        const saved = await change(env, row, changes, { now, room: moves && !agreed ? { capacity: hours.capacity } : {}, kind: !visible ? null : was ? 'changed' : 'confirmed' });
        return { row: saved, action: was ? 'call.update' : 'call.confirm' };
    } catch (error) {
        if (error.details?.reason !== 'taken') throw error;
        throw needsConfirmation('A esa hora ya hay otra llamada. ¿Confirmarla de todas formas?', { reason: 'taken' });
    }
}

export async function proposeCall(env, staff, { chat, assigned_to: assigned, link, options, message, topic, channel }, now = Date.now()) {
    const person = await User.find(env.DB, (await findChat(env, chat)).user_id);
    if (person.status !== 'active' || isStaff(person)) throw conflict('Esta cuenta no puede recibir la propuesta: está desactivada o es del equipo.');
    await ensureMember(env, assigned);
    const { hours } = await schedule(env);
    const at = iso(now);
    const base = { id: newId(), user_id: person.id, active: 1, topic, channel, duration: hours.duration, phone: null, note: '', timezone: null, link: '', starts_at: null, previous_at: null };
    // El teléfono de su perfil no se copia: pasa a la llamada cuando la persona acepta (changeOwnCall).
    const row = { ...base, assigned_to: assigned || staff.id, created_by: staff.id, created_at: at, updated_at: at, ...rule(() => proposed(base, { options, message, link: link ?? (channel === 'video' ? hours.link : '') }, now)) };
    const [, saved] = await env.DB.batch([Call.releaseStatement(env.DB, person.id, at), Call.insertStatement(env.DB, row), ...tell(env, 'proposed', row, now)]);
    if (!saved.meta.changes) throw conflict('Esta persona ya tiene una llamada pendiente. Ábrela para cambiarla.');
    return row;
}

// ---------- Horario ----------

export async function teamHours(env, now = Date.now()) {
    const { hours, version } = await schedule(env);
    return { hours, updated_at: version, slots: slotsOf(hours, { now, busy: await Call.busy(env.DB, iso(now)) }) };
}
// Cambiar el horario no cancela nada: si alguna llamada en pie queda fuera, se dice antes de guardar.
export async function saveHours(env, staff, { hours, version }, { confirmed: agreed = false } = {}, now = Date.now()) {
    if (version !== (await schedule(env)).version) throw stale();
    const outside = hours.open ? (await Call.standing(env.DB, iso(now))).filter((call) => !insideHours(hours, call)).length : 0;
    if (outside && !agreed) throw needsConfirmation(outside === 1 ? 'Hay 1 llamada fuera del horario nuevo. No se cancela: sigue en pie hasta que la cambies o la canceles. ¿Guardar el horario?' : `Hay ${outside} llamadas fuera del horario nuevo. No se cancelan: siguen en pie hasta que las cambies o las canceles. ¿Guardar el horario?`, { outside });
    if (!(await Call.saveHours(env.DB, hours, staff.id, version, stamp(now, version)))) throw stale();
    return { outside };
}

// ---------- Tarea diaria ----------

// «Es hoy», una vez por llamada y hora. La tarea corre a las 00:10 de Costa Rica.
export async function announceTodayCalls(env, now = Date.now()) {
    const today = schoolDay(now);
    for (const row of await Call.between(env.DB, schoolMoment(today, '00:00'), schoolMoment(plusDays(today, 1), '00:00'))) {
        if (row.status !== 'confirmed' || Date.parse(row.starts_at) <= now) continue;
        await env.DB.batch(notice(env, { key: `call_today:${row.id}:${row.starts_at}`, user: row.user_id, ...callNotice('today', row, now) }, ['called', row.id, 'confirmed', row.updated_at]));
    }
}
