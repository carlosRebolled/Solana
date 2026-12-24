// Trabajo en equipo del panel: tareas, notas, lo que se pasa a la administración y la agenda. Todo es interno: ninguna de estas
// lecturas se usa en las rutas del estudiante. Del equipo se muestran los nombres, nunca los correos.
import { badRequest, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { takeAttempt } from '../lib/auth.js';
import { schoolToday } from '../lib/courseSale.js';
import { abilities } from '../policies/StaffPolicy.js';
import { canChange, ensureCanOpen } from '../policies/TeamPolicy.js';
import { TeamTask } from '../models/TeamTask.js';
import { TeamNote } from '../models/TeamNote.js';
import { TeamHandoff } from '../models/TeamHandoff.js';
import { TeamDesk } from '../models/TeamDesk.js';
import { Feedback } from '../models/Feedback.js';
import { Call } from '../models/Call.js';
import { plusDays, schoolMoment, schoolTime } from '../../../site/js/call-rules.js';

const WRITES_PER_WINDOW = 120; // tareas y notas cada 15 minutos por persona (ver takeAttempt)
export const limitWriting = (env, user) => takeAttempt(env, { [`team:${user.id}`]: WRITES_PER_WINDOW });

// Lo pasado a la administración ya no le cuenta como pendiente a quien no la atiende.
export const setsAside = (user) => !abilities.mail(user);

// ---------- Lo que se muestra ----------

export const taskRow = (user, row) => ({
    id: row.id, title: row.title, detail: row.detail, due_on: row.due_on, assignee: row.assigned_to ? { id: row.assigned_to, name: row.assignee } : null, forMe: row.assigned_to === user.id,
    link: row.link_type ? { type: row.link_type, id: row.link_id, title: row.link_title ?? null, title_en: row.link_title_en ?? null } : null,
    author: row.author ?? null, mine: row.created_by === user.id, canChange: canChange(user, row.created_by), created_at: row.created_at, updated_at: row.updated_at, done_at: row.done_at, finisher: row.finisher ?? null
});
const noteRow = (user, row) => ({ id: row.id, body: row.body, author: row.author ?? null, at: row.created_at, mine: row.author_id === user.id, canDelete: canChange(user, row.author_id) });
const handoffRow = (user, row) => ({
    id: row.id, reason: row.reason, note: row.note, from: row.from_name ?? null, mine: row.from_id === user.id, at: row.created_at,
    open: row.answered_at === null, answer: row.answer, answeredBy: row.answered_name ?? null, answeredAt: row.answered_at, seen: Boolean(row.seen_at)
});
// Para el inicio: además, de quién es el mensaje o la conversación.
const handoffCard = (user, row) => ({ ...handoffRow(user, row), type: row.feedback_id ? 'feedback' : 'chat', target: row.feedback_id ?? row.chat_id, person: row.student ?? (row.message_name || null), text: row.message ?? '' });

// Lo que el equipo tiene anotado sobre estos mensajes, conversaciones, cursos o artículos: { id: { notes, tasks, handoff } }.
export async function desksOf(env, user, type, ids) {
    const db = env.DB;
    const passes = ['feedback', 'chat'].includes(type);
    const [notes, tasks, handoffs] = await db.batch([TeamNote.listStatement(db, type, ids), TeamTask.linkedStatement(db, type, ids), ...(passes ? [TeamHandoff.listStatement(db, type, ids)] : [])]);
    const column = type === 'feedback' ? 'feedback_id' : 'chat_id';
    return Object.fromEntries(ids.map((id) => {
        const last = (handoffs?.results ?? []).filter((row) => row[column] === id).at(-1);
        return [id, { notes: notes.results.filter((row) => row.target === id).map((row) => noteRow(user, row)), tasks: tasks.results.filter((row) => row.link_id === id).map((row) => taskRow(user, row)), handoff: last ? handoffRow(user, last) : null }];
    }));
}
export const deskOf = async (env, user, type, id) => (await desksOf(env, user, type, [id]))[id];

export async function ensureTarget(env, user, type, id) {
    ensureCanOpen(user, type);
    if (!(await TeamTask.linkExists(env.DB, type, id))) throw notFound('Eso ya no existe. Vuelve a cargar la página.');
}

// ---------- Tareas ----------

// La responsable debe ser del equipo y el enlace debe existir. Lo que ya estaba así no se revisa otra vez: su cuenta pudo cambiar
// después, y eso no impide corregir el título.
export async function ensureTask(env, user, data, before = null) {
    if (data.link_type) ensureCanOpen(user, data.link_type);
    if (data.assigned_to && data.assigned_to !== before?.assigned_to && !(await TeamDesk.isMember(env.DB, data.assigned_to))) throw badRequest('Esa persona ya no es del equipo. Elige otra.', { field: 'assigned_to' });
    const same = data.link_type === before?.link_type && data.link_id === before?.link_id;
    if (data.link_type && !same && !(await TeamTask.linkExists(env.DB, data.link_type, data.link_id))) throw badRequest('Eso ya no existe. Quita el enlace o elige otro.', { field: 'link' });
}

// ---------- Pasar a la administración ----------

// Pasa un mensaje o una conversación. Si ya estaba pasado, no cambia nada. Devuelve la fecha y qué se hizo, para el registro.
export async function handOff(env, user, type, id, { escalated, reason, note, answer, done }) {
    const pending = await TeamHandoff.pending(env.DB, type, id);
    if (escalated) {
        if (pending) return { at: pending.created_at, action: null };
        const at = new Date().toISOString();
        await env.DB.batch(TeamHandoff.passStatements(env.DB, type, id, { id: newId(), reason, note, userId: user.id, at }));
        return { at, action: 'escalate', detail: { reason } };
    }
    // Sin nada pendiente (otra persona ya lo devolvió), solo se quita la marca.
    // La administración devuelve lo que otra persona le pasó, con su respuesta. En los demás casos, se retoma y ya.
    const returns = pending && !setsAside(user) && pending.from_id && pending.from_id !== user.id;
    await env.DB.batch([
        ...(returns ? TeamHandoff.settleStatements(env.DB, type, id, { userId: user.id, answer }) : TeamHandoff.withdrawStatements(env.DB, type, id)),
        ...(done && type === 'feedback' ? Feedback.resolveStatements(env.DB, id, user.id) : [])
    ]);
    return { at: null, action: returns ? 'return' : { feedback: 'release', chat: 'retake' }[type], detail: returns && done ? { status: 'resolved' } : null };
}

// ---------- Inicio y agenda ----------

const DAY = 864e5;

// Tarjetas del inicio y número del menú.
export async function deskSummary(env, user) {
    const db = env.DB;
    const [mine, counts, returned, week, waiting] = await db.batch([
        TeamTask.mineStatement(db, user.id, 5), TeamTask.countsStatement(db, user.id, schoolToday()), TeamHandoff.returnedStatement(db, user.id, 10), TeamDesk.weekStatement(db, user.id, new Date(Date.now() - 7 * DAY).toISOString()),
        ...(setsAside(user) ? [] : [TeamHandoff.waitingStatement(db, 20)])
    ]);
    const { mine: open, late } = counts.results[0];
    return {
        tasks: mine.results.map((row) => taskRow(user, row)), open, late, returned: returned.results.map((row) => handoffCard(user, row)), week: week.results[0],
        ...(waiting ? { waiting: waiting.results.map((row) => handoffCard(user, row)) } : {})
    };
}

// Lo que tiene fecha entre dos días (de Costa Rica) y, aparte, los borradores del blog, que todavía no la tienen.
export async function agenda(env, user, { from, to }) {
    const db = env.DB;
    const { courses, notices, posts, drafts, waiting } = await TeamDesk.dated(db, from, to);
    const tasks = (await TeamTask.betweenStatement(db, from, to).all()).results;
    const calls = abilities.calls(user) ? await Call.between(db, schoolMoment(from, '00:00'), schoolMoment(plusDays(to, 1), '00:00')) : [];
    const items = [
        ...courses.map((row) => ({ type: 'course', id: row.id, date: row.launch_date, title: row.title_es, title_en: row.title_en, status: row.status })),
        ...notices.map((row) => ({ type: 'notice', id: row.id, date: row.event_on, time: row.event_time, title: row.title_es, title_en: row.title_en })),
        ...waiting.map((row) => ({ type: 'scheduled', id: row.id, date: schoolToday(new Date(row.send_at)), time: schoolTime(row.send_at), title: row.title_es, title_en: row.title_en })),
        ...posts.map((row) => { const upcoming = Date.parse(row.published_at) > Date.now(); return { type: 'post', id: row.id, date: schoolToday(new Date(row.published_at)), time: upcoming ? schoolTime(row.published_at) : null, title: row.title_es, title_en: row.title_en, upcoming }; }),
        ...calls.map((row) => ({ type: 'call', id: row.id, date: schoolToday(new Date(row.starts_at)), time: schoolTime(row.starts_at), title: row.name, title_en: row.name, assignee: row.assignee ?? null, done: row.status === 'done' })),
        ...tasks.map((row) => ({ type: 'task', id: row.id, date: row.due_on, title: row.title, title_en: row.title, done: Boolean(row.done_at), task: taskRow(user, row) }))
    ].filter((item) => item.date >= from && item.date <= to).sort((a, b) => a.date.localeCompare(b.date) || String(a.time ?? '').localeCompare(String(b.time ?? '')));
    return { items, drafts: drafts.map((row) => ({ id: row.id, title: row.title_es, title_en: row.title_en, author: row.author ?? null, updated_at: row.updated_at })) };
}
