// Tareas de los cursos, del lado de quien estudia. Nunca se manda de quién es: siempre es la persona de la sesión.
import { json, notFound, readJson } from '../lib/http.js';
import { requireUser, takeAttempt } from '../lib/auth.js';
import { asDownload } from '../lib/streaming.js';
import { findOwnFile } from '../policies/CourseWorkPolicy.js';
import { MAX_WORK_BODY, draftRequest, submitRequest, workFileRequest } from '../requests/coursework.js';
import * as work from '../services/CourseWorkService.js';

export async function index(request, env) {
    return json(await work.studentList(env, await requireUser(env, request)));
}

export async function show(request, env, { id }) {
    return json(await work.studentDetail(env, await requireUser(env, request), id));
}

export async function saveDraft(request, env, { id }) {
    const user = await requireUser(env, request);
    return json(await work.saveDraft(env, user, id, draftRequest(await readJson(request, MAX_WORK_BODY))));
}

export async function uploadFile(request, env, { id }) {
    const user = await requireUser(env, request);
    // Antes de recibir el archivo: subir pesa, también lo que después se rechaza.
    await takeAttempt(env, { [`workfile:${user.id}`]: 60 });
    return json(await work.addFile(env, user, id, await workFileRequest(request)), { status: 201 });
}

export async function removeFile(request, env, { id, file }) {
    return json(await work.removeFile(env, await requireUser(env, request), id, file));
}

export async function submit(request, env, { id }) {
    const user = await requireUser(env, request);
    const result = await work.submitWork(env, user, id, submitRequest(await readJson(request, MAX_WORK_BODY)));
    return json(result, { status: result.repeated ? 200 : 201 });
}

// Archivo de una entrega (/api/submission-files/<id>): para su dueño y el equipo, siempre como descarga.
export async function download(request, env, { id }) {
    const file = await findOwnFile(env, await requireUser(env, request), id);
    const object = await env.FILES.get(file.key);
    if (!object) throw notFound('No se encontró el archivo.');
    return asDownload(object, file);
}
