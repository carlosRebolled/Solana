// Chat del campus, del lado de quien estudia: su conversación con el equipo. No lleva ningún id: siempre es la suya.
import { json, languageOf, notFound, readJson } from '../lib/http.js';
import { asDownload } from '../lib/streaming.js';
import { requireUser, takeAttempt } from '../lib/auth.js';
import { findChatFile, studentChat, sendAsStudent, syncStudent } from '../services/ChatService.js';
import { beforeRequest, fileMessageRequest, messageRequest, syncRequest } from '../requests/chat.js';

export async function show(request, env) {
    const user = await requireUser(env, request);
    return json(await studentChat(env, user, { before: beforeRequest(new URL(request.url)), language: languageOf(request) }));
}

export async function store(request, env) {
    const user = await requireUser(env, request);
    const { repeated, ...sent } = await sendAsStudent(env, user, messageRequest(await readJson(request)), languageOf(request));
    return json(sent, { status: repeated ? 200 : 201 });
}

export async function storeFile(request, env) {
    const user = await requireUser(env, request);
    await takeAttempt(env, { [`chatfile:${user.id}`]: 20 });
    const { repeated, ...sent } = await sendAsStudent(env, user, await fileMessageRequest(request), languageOf(request));
    return json(sent, { status: repeated ? 200 : 201 });
}

// Archivo de un mensaje (/api/chat-files/<id>), siempre como descarga.
export async function download(request, env, { id }) {
    const file = await findChatFile(env, await requireUser(env, request), id);
    const object = await env.FILES.get(file.key);
    if (!object) throw notFound('No se encontró el archivo.');
    return asDownload(object, file);
}

export async function sync(request, env) {
    const user = await requireUser(env, request);
    return json(await syncStudent(env, user, syncRequest(await readJson(request)), languageOf(request)));
}
