// Trabajo en equipo: tareas, agenda, notas y respuestas de la administración. Lo usan los dos roles. Pasar algo a la
// administración va con su mensaje o su conversación (SiteController y ChatController).
import { json, notFound, readJson, stale } from '../../lib/http.js';
import { newId } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { version } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { ensureCanChangeTask, ensureCanDeleteNote } from '../../policies/TeamPolicy.js';
import { TeamTask } from '../../models/TeamTask.js';
import { TeamNote } from '../../models/TeamNote.js';
import { TeamHandoff } from '../../models/TeamHandoff.js';
import { TeamDesk } from '../../models/TeamDesk.js';
import { agenda, deskOf, deskSummary, ensureTarget, ensureTask, limitWriting, taskRow } from '../../services/TeamService.js';
import { agendaRequest, noteRequest, noteTargetRequest, taskDoneRequest, taskRequest, taskViewRequest } from '../../requests/team.js';
import { pageRequest } from '../../requests/site.js';
import { schoolToday } from '../../lib/courseSale.js';

export async function desk(request, env) {
    return json(await deskSummary(env, await authorize(env, request, 'team')));
}

export async function calendar(request, env) {
    const user = await authorize(env, request, 'team');
    return json({ today: schoolToday(), ...(await agenda(env, user, agendaRequest(new URL(request.url)))) });
}

// ---------- Tareas ----------

const findTask = async (env, id) => {
    const row = await TeamTask.find(env.DB, id);
    if (!row) throw notFound('Ese pendiente ya no existe.');
    return row;
};

export async function tasks(request, env) {
    const user = await authorize(env, request, 'team');
    const url = new URL(request.url);
    const view = taskViewRequest(url);
    const { page, pageSize, limit, offset } = pageRequest(url);
    const [{ rows, counts }, team] = await Promise.all([TeamTask.page(env.DB, user.id, { view, limit, offset }), TeamDesk.members(env.DB)]);
    return json({ tasks: rows.map((row) => taskRow(user, row)), total: counts[view], counts: { mine: counts.mine, all: counts.all, done: counts.done }, team, today: schoolToday(), page, pageSize });
}

export async function storeTask(request, env) {
    const user = await authorize(env, request, 'team');
    const data = taskRequest(await readJson(request));
    await ensureTask(env, user, data);
    await limitWriting(env, user);
    const id = newId();
    await TeamTask.create(env.DB, id, data, user.id);
    await audit(env, request, user, 'task.create', id, { title: data.title, due_on: data.due_on });
    return json({ task: taskRow(user, await findTask(env, id)) }, { status: 201 });
}

export async function updateTask(request, env, { id }) {
    const user = await authorize(env, request, 'team');
    const body = await readJson(request);
    const data = taskRequest(body);
    const row = await findTask(env, id);
    ensureCanChangeTask(user, row);
    await ensureTask(env, user, data, row);
    if (!(await TeamTask.update(env.DB, id, data, version(body.updated_at)))) throw stale();
    await audit(env, request, user, 'task.update', id, { title: data.title, due_on: data.due_on });
    return json({ task: taskRow(user, await findTask(env, id)) });
}

// La marca cualquiera del equipo, aunque no la haya creado.
export async function finishTask(request, env, { id }) {
    const user = await authorize(env, request, 'team');
    const done = taskDoneRequest(await readJson(request));
    const row = await findTask(env, id);
    if (await TeamTask.setDone(env.DB, id, done, user.id)) await audit(env, request, user, done ? 'task.done' : 'task.reopen', id, { title: row.title });
    return json({ task: taskRow(user, await findTask(env, id)) });
}

export async function destroyTask(request, env, { id }) {
    const user = await authorize(env, request, 'team');
    const row = await findTask(env, id);
    ensureCanChangeTask(user, row);
    if (!(await TeamTask.delete(env.DB, id))) throw notFound('Ese pendiente ya no existe.');
    await audit(env, request, user, 'task.delete', id, { title: row.title });
    return json({ ok: true });
}

// ---------- Notas ----------

// Lo anotado sobre un mensaje, una conversación, un curso o un artículo: notas, tareas abiertas y si se pasó a la administración.
export async function notes(request, env) {
    const user = await authorize(env, request, 'team');
    const { type, id } = noteTargetRequest(Object.fromEntries(new URL(request.url).searchParams));
    await ensureTarget(env, user, type, id);
    return json(await deskOf(env, user, type, id));
}

// En el registro queda sobre qué se escribió, no lo que dice: puede hablar de un estudiante.
export async function storeNote(request, env) {
    const user = await authorize(env, request, 'team');
    const { type, id, body } = noteRequest(await readJson(request));
    await ensureTarget(env, user, type, id);
    await limitWriting(env, user);
    await TeamNote.create(env.DB, type, id, body, user.id);
    await audit(env, request, user, `${type}.note`, id);
    return json(await deskOf(env, user, type, id), { status: 201 });
}

export async function destroyNote(request, env, { id }) {
    const user = await authorize(env, request, 'team');
    const note = await TeamNote.find(env.DB, id);
    if (!note) throw notFound('Esa nota ya no existe.');
    ensureCanDeleteNote(user, note);
    await TeamNote.delete(env.DB, id);
    await audit(env, request, user, `${note.type}.unnote`, note.target);
    return json(await deskOf(env, user, note.type, note.target));
}

// «Entendido»: quien pasó algo a la administración ya vio la respuesta.
export async function seeHandoff(request, env, { id }) {
    const user = await authorize(env, request, 'team');
    const row = await TeamHandoff.find(env.DB, id);
    if (!row || row.from_id !== user.id) throw notFound('Esa respuesta ya no existe.');
    await TeamHandoff.seen(env.DB, id, user.id);
    return json({ ok: true });
}
