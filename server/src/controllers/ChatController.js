// Chat del campus, del lado de quien estudia: su conversación con el equipo. No lleva ningún id: siempre es la suya.
import { json, readJson } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { studentChat, sendAsStudent, syncStudent } from '../services/ChatService.js';
import { beforeRequest, messageRequest, syncRequest } from '../requests/chat.js';

const languageOf = (request) => (request.headers.get('X-Solara-Language') === 'en' ? 'en' : 'es');

export async function show(request, env) {
    const user = await requireUser(env, request);
    return json(await studentChat(env, user, { before: beforeRequest(new URL(request.url)), language: languageOf(request) }));
}

export async function store(request, env) {
    const user = await requireUser(env, request);
    const { repeated, ...sent } = await sendAsStudent(env, user, messageRequest(await readJson(request)), languageOf(request));
    return json(sent, { status: repeated ? 200 : 201 });
}

export async function sync(request, env) {
    const user = await requireUser(env, request);
    return json(await syncStudent(env, user, syncRequest(await readJson(request)), languageOf(request)));
}
