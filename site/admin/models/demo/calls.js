// Llamadas del panel en la demostración: las mismas rutas que el servidor (controllers/admin/CallController.js). Se guardan en
// js/demo-calls.js, junto con las que se piden desde el campus de demostración en este mismo navegador.
import { load, withExamples } from './store.js';
import { demoAccount } from '../../../js/data.js';
import { readDemoChat } from '../../../js/demo-chat.js';
import { activeOf, addCall, apply, busyOf, changeDemoCalls, hasRoom, readDemoCalls, stampAfter } from '../../../js/demo-calls.js';
import { CHANNELS, CallProblem, PROBLEMS, TOPICS, cancelled, cleanHours, cleanMessage, cleanReason, confirmed, finished, holdsTime, insideHours, isLive, proposed, schoolDay, schoolTime, slotsOf, teamView } from '../../../js/call-rules.js';
import { tr } from '../../core/language.js';

const LIVE = 'demo-vivo'; // la conversación de quien prueba la demostración (chat.js)
const VIEWS = {
    requests: (row) => isLive(row) && ['requested', 'proposed'].includes(row.status),
    upcoming: (row) => row.active && row.status === 'confirmed' && Date.parse(row.ends_at) > Date.now(),
    past: (row) => !isLive(row)
};
const when = (row) => row.starts_at ?? row.options[0] ?? row.created_at;
const ORDER = {
    requests: (a, b) => (a.status === 'proposed') - (b.status === 'proposed') || when(a).localeCompare(when(b)),
    upcoming: (a, b) => when(a).localeCompare(when(b)),
    past: (a, b) => (b.active && b.status === 'confirmed') - (a.active && a.status === 'confirmed') || when(b).localeCompare(when(a))
};
const chats = () => { withExamples('chats'); return load().chats; };
const nameOf = (id) => (id === demoAccount.id ? tr('Estudiante de demostración', 'Student Demo') : load().users.find((user) => user.id === id)?.full_name ?? null);
const noteOf = (row) => (row.id === 'ejemplo-1' ? tr('Ejemplo: tengo dudas con la práctica de la primera clase.', 'Example: I have questions about the first lesson’s practice.') : row.note);
const chatOf = (id) => (id === demoAccount.id ? (readDemoChat().messages.length ? LIVE : null) : chats().find((chat) => chat.userId === id)?.id ?? null);

// Con quién es una llamada, para el registro de cambios (lists.js).
export const callPerson = (id) => nameOf(readDemoCalls().calls.find((row) => row.id === id)?.user_id);

// Confirmadas y hechas entre dos días, para la agenda del equipo (team.js).
export const callsBetween = (from, to) => readDemoCalls().calls.filter((row) => ['confirmed', 'done'].includes(row.status) && schoolDay(row.starts_at) >= from && schoolDay(row.starts_at) <= to)
    .map((row) => ({ type: 'call', id: row.id, date: schoolDay(row.starts_at), time: schoolTime(row.starts_at), title: nameOf(row.user_id), title_en: nameOf(row.user_id), assignee: nameOf(row.assigned_to), done: row.status === 'done' }));

// `tools`: las utilidades de server.js (permisos, validación, registro), para no repetirlas aquí.
export function callRoutes({ route, authorize, fail, reject, notFound, conflict, needsConfirmation, stale, commit, text, oneOf, paginate, page, matches, ABILITIES }) {
    const problem = (code) => { const [message, , field, status = 400] = PROBLEMS[code]; reject(status, status === 409 ? 'conflict' : 'bad_request', message, { ...(field ? { field } : {}), reason: code }); };
    const rule = (run) => { try { return run(); } catch (error) { if (error instanceof CallProblem) problem(error.code); throw error; } };
    const show = (user, row) => ({ ...teamView({ ...row, note: noteOf(row), name: nameOf(row.user_id), chat_id: chatOf(row.user_id), assignee: nameOf(row.assigned_to), author: nameOf(row.created_by) }), ...(ABILITIES.users(user) && row.user_id !== demoAccount.id ? { userId: row.user_id } : {}) });
    const known = (state) => state.calls.filter((row) => nameOf(row.user_id));
    const counts = (state) => ({ waiting: known(state).filter((row) => VIEWS.requests(row) && row.status === 'requested').length, ...Object.fromEntries(Object.entries(VIEWS).map(([view, rule]) => [view, known(state).filter(rule).length])) });
    const team = () => load().users.filter((person) => ABILITIES.calls(person) && person.status === 'active').map((person) => ({ id: person.id, name: person.full_name }));
    const member = (id) => { if (id && !team().some((person) => person.id === id)) fail(400, 'Esa persona ya no es del equipo. Elige otra.', 'assigned_to'); return id || null; };
    const answer = (user, row) => ({ call: show(user, row), counts: counts(readDemoCalls()) });

    route('GET', '/api/admin/calls', (params, body, query) => {
        const user = authorize('calls');
        const state = readDemoCalls();
        if (query.get('only') === 'counts') return { counts: counts(state) };
        const common = { counts: counts(state), open: state.hours.open, team: team() };
        const id = query.get('id');
        if (id) return { ...common, calls: [show(user, known(state).find((row) => row.id === id) ?? notFound('Llamada no encontrada.'))] };
        const chat = query.get('chat');
        if (chat) { const active = known(state).find((row) => isLive(row) && chatOf(row.user_id) === chat); return { ...common, calls: active ? [show(user, active)] : [] }; }
        const view = Object.hasOwn(VIEWS, query.get('view') ?? '') ? query.get('view') : 'requests';
        const { rows, ...pages } = paginate(known(state).filter((row) => VIEWS[view](row) && matches(query.get('q') ?? '', nameOf(row.user_id))).sort(ORDER[view]), page(query));
        const dropped = view === 'upcoming' && !query.get('q') ? known(state).filter((row) => row.status === 'cancelled' && row.cancelled_by === 'student' && row.confirmed_at && Date.parse(row.starts_at) > Date.now()) : [];
        return { ...common, calls: rows.map((row) => show(user, row)), dropped: dropped.map((row) => show(user, row)), ...pages };
    });
    route('GET', '/api/admin/calls/hours', () => { authorize('calls'); return hours(); });
    const hours = () => { const state = readDemoCalls(); return { hours: state.hours, updated_at: state.hoursAt, example: state.hoursAt === null, slots: slotsOf(state.hours, { busy: busyOf(state) }) }; };
    route('PUT', '/api/admin/calls/hours', (params, body, query, agreed) => {
        const user = authorize('calls');
        const next = rule(() => cleanHours(body.hours));
        const outside = changeDemoCalls((state) => {
            if ((body.updated_at ?? null) !== state.hoursAt) stale();
            const total = next.open ? known(state).filter((row) => holdsTime(row) && Date.parse(row.ends_at) > Date.now() && !insideHours(next, row)).length : 0;
            if (total && !agreed) needsConfirmation(total === 1 ? 'Hay 1 llamada fuera del horario nuevo. No se cancela: sigue en pie hasta que la cambies o la canceles. ¿Guardar el horario?' : `Hay ${total} llamadas fuera del horario nuevo. No se cancelan: siguen en pie hasta que las cambies o las canceles. ¿Guardar el horario?`, { outside: total });
            state.hours = next;
            state.hoursAt = stampAfter(state.hoursAt);
            return total;
        });
        commit(user, 'call.hours', null);
        return { ...hours(), outside };
    });
    route('POST', '/api/admin/calls', (params, body) => {
        const user = authorize('calls');
        const chat = text(body.chat, 'chat', { max: 60, required: true });
        const person = chat === LIVE && readDemoChat().messages.length ? demoAccount.id : chats().find((item) => item.id === chat)?.userId ?? notFound('Conversación no encontrada.');
        const channel = oneOf(body.channel, CHANNELS, 'channel', 'video');
        const row = changeDemoCalls((state) => {
            if (activeOf(state, person)) conflict('Esta persona ya tiene una llamada pendiente. Ábrela para cambiarla.');
            const base = { topic: oneOf(body.topic, Object.keys(TOPICS), 'topic', 'other'), channel, duration: state.hours.duration, phone: null, note: '', timezone: null, link: channel === 'video' ? state.hours.link : '', starts_at: null, assigned_to: member(body.assigned_to) ?? user.id, created_by: user.id };
            const added = addCall(state, { user_id: person, ...base, ...rule(() => proposed(base, body, Date.now())) });
            return apply(state, added, {}, 'proposed');
        });
        commit(user, 'call.propose', row.id);
        return answer(user, row);
    });
    route('PUT', '/api/admin/calls/:id', ({ id }, body, query, agreed) => {
        const user = authorize('calls');
        const action = oneOf(body.action, ['confirm', 'propose', 'cancel', 'done', 'missed'], 'action');
        const reason = action === 'cancel' ? rule(() => cleanReason(body.reason)) : '';
        const [row, logged] = changeDemoCalls((state) => {
            const call = known(state).find((item) => item.id === id) ?? notFound('Llamada no encontrada.');
            if (!call.active) problem('closed');
            if (body.updated_at !== call.updated_at) stale();
            if (['done', 'missed'].includes(action)) return [apply(state, call, rule(() => finished(call, action === 'done', Date.now()))), `call.${action}`];
            if (!isLive(call)) problem('closed');
            if (action === 'cancel') return [apply(state, call, cancelled('team', reason, Date.now()), 'cancelled'), 'call.cancel'];
            const assigned = body.assigned_to === undefined ? call.assigned_to ?? user.id : member(body.assigned_to);
            if (action === 'propose') return [apply(state, call, { ...rule(() => proposed(call, body, Date.now())), assigned_to: assigned }, 'proposed'), 'call.propose'];
            const changes = { ...rule(() => confirmed(call, { start: body.start || null, link: body.link, message: cleanMessage(body.message) }, Date.now())), assigned_to: assigned };
            const was = call.status === 'confirmed';
            const moves = changes.starts_at !== call.starts_at;
            if (moves && !agreed && !hasRoom(state, changes.starts_at, call.duration, call.id)) needsConfirmation('A esa hora ya hay otra llamada. ¿Confirmarla de todas formas?', { reason: 'taken' });
            const visible = !was || moves || changes.link !== call.link || (changes.message && changes.message !== call.message);
            return [apply(state, call, changes, visible ? (was ? 'changed' : 'confirmed') : null), was ? 'call.update' : 'call.confirm'];
        });
        commit(user, logged, id);
        return answer(user, row);
    });
}
