// La vida de un equipo: avisos con «Enterado», recordatorios, grupos, inicio de temporada y el registro de lo que cada persona hizo.
import { conflict, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { schoolToday } from '../lib/courseSale.js';
import { Organization } from '../models/Organization.js';
import { OrganizationNote } from '../models/OrganizationNote.js';
import { OrganizationTask } from '../models/OrganizationTask.js';
import { OrganizationRequest } from '../models/OrganizationRequest.js';
import { OrganizationRecord } from '../models/OrganizationRecord.js';
import { training } from './TeamTrainingService.js';
import { notice } from './NotificationService.js';
import { isOpen } from './OrganizationService.js';
import { schoolDay } from '../../../site/js/coursework-rules.js';
import * as say from '../views/notifications.js';

const NOTES = 50; // avisos guardados a la vez por organización
const AT_ONCE = 20;
// Con menos personas, «2 de 3 terminaron» diría cómo va alguien en particular.
const CROWD = 5;

// Manda un aviso a cada quien, por tandas. Devuelve cuántos se crearon: el mismo aviso no se repite.
export async function send(env, list, noticeOf) {
    let sent = 0;
    for (let from = 0; from < list.length; from += AT_ONCE) {
        const groups = list.slice(from, from + AT_ONCE).map(noticeOf);
        const results = await env.DB.batch(groups.flat());
        let first = 0;
        for (const group of groups) { sent += results[first].meta.changes ? 1 : 0; first += group.length; }
    }
    return sent;
}

export async function createNote(env, { organization, by, title, body, group }) {
    if (await OrganizationNote.count(env.DB, organization.id) >= NOTES) throw conflict(`Ya hay ${NOTES} avisos. Borra los que ya no sirvan.`);
    const [id, at] = [newId(), new Date().toISOString()];
    await OrganizationNote.createStatement(env.DB, { id, organizationId: organization.id, title, body, group, by: by.id, at }).run();
    const people = await OrganizationNote.readers(env.DB, id);
    await send(env, people, (user) => notice(env, { key: `team_note:${id}:${user}`, user, at, ...say.teamNote({ organization: organization.name, id: organization.id, title }) }));
    return { id, people: people.length };
}
export async function readNote(env, id, note, user) {
    if (!(await OrganizationNote.read(env.DB, id, note, user.id, new Date().toISOString()))) throw notFound('Ese aviso ya no está.');
}
export async function deleteNote(env, id, note) {
    if (!(await OrganizationNote.delete(env.DB, id, note))) throw notFound('Ese aviso ya no está.');
}

// Un aviso en el campus de cada persona con lo que le falta y hoy puede ver. Una vez por día y persona; a quien ya terminó no le llega.
export async function remind(env, { organization, people }) {
    const today = schoolToday();
    const { track, of } = await training(env, organization.id);
    const here = new Set((await Organization.members(env.DB, organization.id)).map((row) => row.user_id));
    const left = (user) => of(user).filter((row) => row.state !== 'finished');
    const pending = people.filter((user) => here.has(user)).map((user) => ({ user, courses: left(user).filter((row) => row.access === 'open').map((row) => ({ ...track.find((course) => course.id === row.course), dueOn: row.dueOn })) })).filter(({ courses }) => courses.length);
    const sent = await send(env, pending, ({ user, courses }) => notice(env, { key: `team_reminder:${organization.id}:${user}:${today}`, user, ...say.teamReminder({ organization: organization.name, id: organization.id, courses }) }));
    return { sent, already: pending.length - sent, done: people.filter((user) => !here.has(user) || !left(user).length).length, closed: people.filter((user) => here.has(user) && left(user).length && left(user).every((row) => row.access !== 'open')).length };
}

/** Quien dirige felicita a alguien por terminar un curso. Una vez por persona y curso; `sent`: falso si ya se le había felicitado. */
export async function congratulate(env, { organization, by, person, course: courseId }) {
    const { track, of } = await training(env, organization.id, person);
    if (!of(person).some((row) => row.course === courseId && row.state === 'finished')) throw conflict('Esa persona todavía no ha terminado ese curso.');
    const course = track.find((row) => row.id === courseId);
    return { sent: await send(env, [person], (user) => notice(env, { key: `team_kudos:${organization.id}:${user}:${courseId}`, user, ...say.teamKudos({ id: organization.id, name: by.full_name, course }) })) > 0 };
}

const SUMMARY_DAYS = 3; // si la tarea del día 1 falla, sale al día siguiente
/** A principios de mes, un aviso en el campus de quien dirige con cómo cerró el mes anterior. Una vez por mes y persona; sin cursos asignados no sale. */
export async function monthlySummary(env, today = schoolToday()) {
    if (Number(today.slice(8)) > SUMMARY_DAYS) return 0;
    const month = new Date(Date.parse(`${today.slice(0, 8)}01T12:00:00.000Z`) - 864e5).toISOString().slice(0, 7);
    let sent = 0;
    for (const organization of (await Organization.all(env.DB)).filter((row) => isOpen(row) && schoolDay(row.created_at) < `${today.slice(0, 8)}01`)) {
        const [members, { of }] = await Promise.all([Organization.members(env.DB, organization.id), training(env, organization.id)]);
        const people = members.map((member) => of(member.user_id)).filter((rows) => rows.length);
        if (!people.length) continue;
        const totals = {
            finished: people.flat().filter((row) => row.finishedAt && schoolDay(row.finishedAt).startsWith(month)).length,
            late: people.filter((rows) => rows.some((row) => row.late)).length,
            ready: people.filter((rows) => rows.every((row) => row.state === 'finished')).length, people: people.length
        };
        sent += await send(env, members.filter((member) => member.role === 'director').map((member) => member.user_id),
            (user) => notice(env, { key: `team_month:${organization.id}:${user}:${month}`, user, ...say.teamMonth({ organization: organization.name, id: organization.id, month, ...totals }) }));
    }
    return sent;
}

export async function setGroup(env, id, { group, people }) {
    if (!(await Organization.setGroup(env.DB, id, group, people))) throw notFound('Esas personas ya no están en el equipo.');
}
export const setSeason = (env, id, day) => Organization.setSeason(env.DB, id, day);

// ---------- Calendario del equipo ----------

const TASKS = 200; // por organización
export async function createTask(env, { organization, by, item }) {
    const id = newId();
    if (!(await OrganizationTask.create(env.DB, { id, organizationId: organization.id, ...item, by: by.id, at: new Date().toISOString() }, TASKS))) throw conflict(`El calendario ya tiene ${TASKS} cosas. Borra las que ya no sirvan.`);
    return { id };
}
const GONE = 'Eso ya no está en el calendario.';
export async function updateTask(env, id, task, by, item) {
    if (!(await OrganizationTask.update(env.DB, id, task, by.id, item))) throw notFound(GONE);
}
export async function markTask(env, id, task, user, done) {
    if (!(await OrganizationTask.mark(env.DB, id, task, user.id, done ? new Date().toISOString() : null))) throw notFound(GONE);
}
/** Lo que quien dirige vio hacer en persona. */
export async function checkTask(env, id, task, person, by, done) {
    if (!(await OrganizationTask.mark(env.DB, id, task, person, done ? new Date().toISOString() : null, by.id))) throw notFound(GONE);
}
export async function deleteTask(env, id, task, by) {
    if (!(await OrganizationTask.delete(env.DB, id, task, by.id))) throw notFound(GONE);
}
const taskView = (row) => ({ id: row.id, title: row.title, dueOn: row.due_on, group: row.team_group, inPerson: row.checked_by === 'director', kind: row.kind, startsAt: row.starts_at, endsAt: row.ends_at, detail: row.detail, link: row.link, private: Boolean(row.private) });
export const tasksForDirector = async (env, id, userId) => (await OrganizationTask.forDirector(env.DB, id, userId)).map((row) => ({ ...taskView(row), people: row.people }));
export const tasksForMember = async (env, id, userId) => (await OrganizationTask.forMember(env.DB, id, userId)).map((row) => ({ ...taskView(row), doneAt: row.done_at }));

// ---------- Pedidos de ayuda ----------

const OPEN_REQUESTS = 3; // sin responder a la vez, por persona
const OWN_SHOWN = 5;

/** Una persona del equipo le escribe a quienes dirigen: les llega un aviso en su campus. */
export async function askForHelp(env, { organization, member, name, course, message }) {
    if (member.role === 'director') throw conflict('Ya diriges este equipo.');
    const { track, of } = await training(env, organization.id, member.user_id);
    if (course && !of(member.user_id).some((row) => row.course === course)) throw notFound('Ese curso no está entre los que te asignaron.');
    const [id, at] = [newId(), new Date().toISOString()];
    if (!(await OrganizationRequest.create(env.DB, { id, organizationId: organization.id, userId: member.user_id, course, message, at }, OPEN_REQUESTS))) throw conflict(`Ya tienes ${OPEN_REQUESTS} pedidos sin responder. Espera la respuesta antes de escribir otro.`);
    const directors = (await Organization.members(env.DB, organization.id)).filter((row) => row.role === 'director').map((row) => row.user_id);
    await send(env, directors, (user) => notice(env, { key: `team_request:${id}:${user}`, user, at, ...say.teamRequest({ id: organization.id, name, course: track.find((row) => row.id === course), message }) }));
    return { id };
}
export async function answerHelp(env, { organization, by, id, reply }) {
    const user = await OrganizationRequest.answer(env.DB, organization.id, id, { reply, by: by.id, at: new Date().toISOString() });
    if (!user) throw notFound('Ese pedido ya tiene respuesta o esa persona ya no está en el equipo.');
    await env.DB.batch(notice(env, { key: `team_answer:${id}`, user, ...say.teamAnswer({ organization: organization.name, id: organization.id, reply }) }));
}
const requestView = (row) => ({ id: row.id, course: row.course_id, message: row.message, at: row.created_at });
export const requestsForDirector = async (env, id) => (await OrganizationRequest.pending(env.DB, id)).map((row) => ({ ...requestView(row), person: row.user_id, name: row.full_name }));
export const requestsForMember = async (env, id, userId) => (await OrganizationRequest.own(env.DB, id, userId, OWN_SHOWN)).map((row) => ({ ...requestView(row), reply: row.reply, answeredAt: row.answered_at, answeredBy: row.answered_name }));

// ---------- Registro ----------

// La foto de cómo va cada quien antes de un cambio que quita cursos. Se guarda después del cambio y solo de lo que de verdad se quitó.
export async function snapshot(env, id, userId = null) {
    const [members, { track, of }] = await Promise.all([Organization.members(env.DB, id), training(env, id, userId)]);
    const at = new Date().toISOString();
    return members.filter((member) => !userId || member.user_id === userId).flatMap(({ user_id: user }) => of(user).filter((row) => row.state !== 'new')
        .map((row) => OrganizationRecord.saveStatement(env.DB, { id, userId: user, course: track.find((course) => course.id === row.course), row, at })));
}
export const recordsOf = async (env, id) => (await OrganizationRecord.all(env.DB, id)).map((row) => ({
    person: row.user_id, name: row.full_name, email: row.email, here: Boolean(row.here), course: row.course_id, titleEs: row.title_es, titleEn: row.title_en,
    done: row.done, lessons: row.lessons, state: row.state, grade: row.grade, folio: row.folio, finishedAt: row.finished_at, closedAt: row.closed_at
}));

const noteView = (row) => ({ id: row.id, title: row.title, body: row.body, group: row.team_group, author: row.author, at: row.created_at });
export const notesForDirector = async (env, id) => (await OrganizationNote.forDirector(env.DB, id)).map((row) => ({ ...noteView(row), people: row.people }));
export const notesForMember = async (env, id, userId) => (await OrganizationNote.forMember(env.DB, id, userId)).map((row) => ({ ...noteView(row), readAt: row.read_at }));

/** Cuántas personas han terminado cada curso, sin nombres. Con pocas no se dice. */
export function crowd(members, of) {
    const totals = new Map();
    for (const row of members.flatMap((member) => of(member.user_id))) { const now = totals.get(row.course) ?? { people: 0, finished: 0 }; totals.set(row.course, { people: now.people + 1, finished: now.finished + (row.state === 'finished' ? 1 : 0) }); }
    return Object.fromEntries([...totals].filter(([, { people }]) => people >= CROWD));
}
