// El chat del equipo con quien dirige y la lluvia de ideas de una organización.
import { json, readJson } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requireUser } from '../lib/auth.js';
import { directorOf, memberOf } from '../policies/OrganizationPolicy.js';
import * as talk from '../services/TeamTalkService.js';
import { beforeRequest, commentRequest, ideaRequest, messageRequest } from '../requests/teamTalk.js';

export async function threads(request, env, { id }) {
    const user = await requireUser(env, request);
    const { member } = await directorOf(env, user, id);
    return json({ threads: await talk.threads(env, id, member) });
}
export async function messages(request, env, { id, person }) {
    const user = await requireUser(env, request);
    const { member } = await memberOf(env, user, id);
    return json(await talk.messages(env, id, member, person, beforeRequest(new URL(request.url).searchParams)));
}
export async function write(request, env, { id, person }) {
    const user = await requireUser(env, request);
    const { organization, member } = await memberOf(env, user, id);
    return json(await talk.write(env, { organization, member, by: user, asked: person, body: messageRequest(await readJson(request)) }), { status: 201 });
}
export async function read(request, env, { id, person }) {
    const user = await requireUser(env, request);
    const { member } = await memberOf(env, user, id);
    await talk.read(env, id, member, person);
    return json({ ok: true });
}

export async function ideas(request, env, { id }) {
    const user = await requireUser(env, request);
    const { member } = await memberOf(env, user, id);
    return json({ ideas: await talk.ideas(env, id, member) });
}
export async function idea(request, env, { id, idea: ideaId }) {
    const user = await requireUser(env, request);
    const { member } = await memberOf(env, user, id);
    return json({ idea: await talk.idea(env, id, member, ideaId) });
}
export async function createIdea(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await talk.createIdea(env, { organization, by: user, ...ideaRequest(await readJson(request)) });
    await audit(env, request, user, 'organization.idea', id, { idea: result.id });
    return json(result, { status: 201 });
}
export async function updateIdea(request, env, { id, idea: ideaId }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await talk.updateIdea(env, id, ideaId, ideaRequest(await readJson(request)));
    await audit(env, request, user, 'organization.idea_update', id, { idea: ideaId });
    return json({ ok: true });
}
export async function deleteIdea(request, env, { id, idea: ideaId }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await talk.deleteIdea(env, id, ideaId);
    await audit(env, request, user, 'organization.idea_delete', id, { idea: ideaId });
    return json({ ok: true });
}
export async function comment(request, env, { id, idea: ideaId }) {
    const user = await requireUser(env, request);
    const { organization } = await memberOf(env, user, id);
    return json(await talk.comment(env, { organization, by: user, idea: ideaId, body: commentRequest(await readJson(request)) }), { status: 201 });
}
export async function editComment(request, env, { id, idea: ideaId, comment: commentId }) {
    const user = await requireUser(env, request);
    const { member } = await memberOf(env, user, id);
    await talk.editComment(env, id, member, ideaId, commentId, commentRequest(await readJson(request)));
    return json({ ok: true });
}
export async function deleteComment(request, env, { id, idea: ideaId, comment: commentId }) {
    const user = await requireUser(env, request);
    const { member } = await memberOf(env, user, id);
    await talk.deleteComment(env, id, member, ideaId, commentId);
    if (member.role === 'director') await audit(env, request, user, 'organization.idea_comment_delete', id, { idea: ideaId });
    return json({ ok: true });
}
