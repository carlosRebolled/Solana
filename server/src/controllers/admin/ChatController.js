// Chat del campus, del lado del equipo: lo atienden administración y colaboradores. Un colaborador ve el nombre y los
// cursos de quien escribe, nunca su correo ni su cuenta, y no puede empezar una conversación.
import { json, languageOf, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { abilities, authorize } from '../../policies/StaffPolicy.js';
import { Chat } from '../../models/Chat.js';
import { changeChat, chatRow, findChat, openChatWith, replyInChat, replyToFeedback, syncTeam, teamChat } from '../../services/ChatService.js';
import { beforeRequest, changeRequest, feedbackReplyRequest, fileMessageRequest, listRequest, messageRequest, openRequest, syncRequest } from '../../requests/chat.js';
import { pageRequest } from '../../requests/site.js';
import { handoffRequest } from '../../requests/team.js';
import { deskOf, handOff, setsAside } from '../../services/TeamService.js';
import { bool } from '../../lib/validate.js';

const AUDIT = { closed: 'chat.close', reopened: 'chat.reopen', assigned: 'chat.assign', released: 'chat.release' };

export async function index(request, env) {
    const user = await authorize(env, request, 'chat');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const { rows, total, counts, next } = await Chat.page(env.DB, { ...listRequest(url), byEmail: abilities.users(user), aside: setsAside(user), ...page });
    return json({ chats: rows.map((row) => chatRow(user, row)), total, page: page.page, pageSize: page.pageSize, waiting: counts.waiting, counts, next: next && chatRow(user, next) });
}

export async function show(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    return json(await teamChat(env, user, id, { before: beforeRequest(new URL(request.url)), language: languageOf(request) }));
}

export async function store(request, env) {
    await authorize(env, request, 'chat');
    await authorize(env, request, 'users');
    const { id, created } = await openChatWith(env, openRequest(await readJson(request)));
    return json({ id }, { status: created ? 201 : 200 });
}

export async function update(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    const { done, name, chat } = await changeChat(env, user, id, changeRequest(await readJson(request)));
    for (const change of done) await audit(env, request, user, AUDIT[change], id, { name });
    return json({ ok: true, chat });
}

// «Pasar a la administración» una conversación, retomarla o devolverla con una respuesta (igual que un mensaje).
export async function escalate(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    const data = handoffRequest(await readJson(request));
    const { name } = await findChat(env, id);
    const { action, detail } = await handOff(env, user, 'chat', id, data);
    if (action) await audit(env, request, user, `chat.${action}`, id, { name, ...detail });
    return json({ chat: chatRow(user, await findChat(env, id)), desk: await deskOf(env, user, 'chat', id) });
}

export async function reply(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    const { message, repeated } = await replyInChat(env, user, id, messageRequest(await readJson(request)), languageOf(request));
    return json({ message }, { status: repeated ? 200 : 201 });
}

export async function replyFile(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    const { message, repeated } = await replyInChat(env, user, id, await fileMessageRequest(request), languageOf(request));
    return json({ message }, { status: repeated ? 200 : 201 });
}

export async function sync(request, env, { id }) {
    const user = await authorize(env, request, 'chat');
    return json(await syncTeam(env, user, id, syncRequest(await readJson(request)), languageOf(request)));
}

// La manda cada 30 s el panel abierto: dice si esta persona está disponible y trae lo que espera respuesta.
export async function presence(request, env) {
    const user = await authorize(env, request, 'chat');
    await Chat.setPresence(env.DB, user.id, bool((await readJson(request)).available));
    return json(await Chat.pulse(env.DB, setsAside(user)));
}

export async function replyFeedback(request, env, { id }) {
    const user = await authorize(env, request, 'feedback');
    const { repeated, ...sent } = await replyToFeedback(env, user, id, feedbackReplyRequest(await readJson(request)), languageOf(request));
    return json(sent, { status: repeated ? 200 : 201 });
}
