// Tareas de los cursos en el panel: crearlas y calificar lo que entregan. Permiso «coursework».
import { isConfirmed, json, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Assignment } from '../../models/Assignment.js';
import { Submission } from '../../models/Submission.js';
import { MAX_ASSIGNMENT_BODY, orderRequest, queueRequest, reviewRequest, saveOptions } from '../../requests/coursework.js';
import { pageRequest } from '../../requests/site.js';
import * as work from '../../services/CourseWorkService.js';

const ability = 'coursework';

export async function index(request, env, { id }) {
    await authorize(env, request, ability);
    return json(await work.courseAssignments(env, id));
}

export async function store(request, env, { id }) {
    const user = await authorize(env, request, ability);
    const body = await readJson(request, MAX_ASSIGNMENT_BODY);
    const { row, announced } = await work.createAssignment(env, user, id, body, saveOptions(body));
    await audit(env, request, user, 'assignment.create', row.id, { title: row.title_es, kind: row.kind, status: row.status });
    return json({ id: row.id, updated_at: row.updated_at, announced }, { status: 201 });
}

export async function reorder(request, env, { id }) {
    const user = await authorize(env, request, ability);
    await work.reorderAssignments(env, orderRequest(await readJson(request), await Assignment.ids(env.DB, id)));
    await audit(env, request, user, 'assignment.reorder', id);
    return json({ ok: true });
}

export async function show(request, env, { id }) {
    await authorize(env, request, ability);
    return json(await work.teamAssignment(env, id));
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, ability);
    const body = await readJson(request, MAX_ASSIGNMENT_BODY);
    const { before, row, announced } = await work.updateAssignment(env, user, id, body, saveOptions(body));
    const action = before.status === row.status ? 'update' : { published: 'publish', archived: 'archive', draft: 'unpublish' }[row.status];
    await audit(env, request, user, `assignment.${action}`, id, { title: row.title_es });
    return json({ ok: true, updated_at: row.updated_at, announced });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, ability);
    const row = await work.deleteAssignment(env, id, { confirmed: isConfirmed(request) });
    await audit(env, request, user, 'assignment.delete', id, { title: row.title_es, course: row.course_id });
    return json({ ok: true });
}

export async function duplicate(request, env, { id }) {
    const user = await authorize(env, request, ability);
    const row = await work.duplicateAssignment(env, user, id);
    await audit(env, request, user, 'assignment.duplicate', row.id, { title: row.title_es });
    return json({ id: row.id, updated_at: row.updated_at }, { status: 201 });
}

// ?only=counts: solo cuántas faltan por revisar (el número del menú).
export async function submissions(request, env) {
    const user = await authorize(env, request, ability);
    const url = new URL(request.url);
    if (url.searchParams.get('only') === 'counts') return json(await Submission.waiting(env.DB));
    return json(await work.queue(env, user, queueRequest(url), pageRequest(url)));
}

// Con los mismos filtros de la lista, para saber cuál es la anterior y la siguiente.
export async function submission(request, env, { id }) {
    const user = await authorize(env, request, ability);
    return json(await work.teamSubmission(env, user, id, queueRequest(new URL(request.url))));
}

export async function review(request, env, { id }) {
    const user = await authorize(env, request, ability);
    const { row, assignment, review: done } = await work.reviewSubmission(env, user, id, reviewRequest(await readJson(request)));
    await audit(env, request, user, done.status === 'returned' ? 'submission.return' : 'submission.grade', id, { title: assignment.title_es, attempt: row.attempt, ...(done.grade === null ? {} : { grade: done.grade }) });
    return json({ ok: true, ...(await work.teamSubmission(env, user, id, queueRequest(new URL(request.url)))) });
}
