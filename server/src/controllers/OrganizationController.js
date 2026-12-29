// «Mi organización» en el campus: entrar con una invitación, ver el equipo y, quienes dirigen, administrarlo.
import { json, languageOf, readJson } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requireUser } from '../lib/auth.js';
import { directorOf, memberOf } from '../policies/OrganizationPolicy.js';
import * as organizations from '../services/OrganizationService.js';
import { assign } from '../services/TeamTrainingService.js';
import { assignRequest, inviteRequest, joinRequest, memberRequest } from '../requests/organizations.js';

const originOf = (request) => new URL(request.url).origin;

// Público: lo que dice el enlace antes de entrar o crear la cuenta.
export async function invitation(request, env, { token }) {
    return json({ invitation: await organizations.invitationInfo(env, token) });
}

export async function join(request, env) {
    const user = await requireUser(env, request);
    return json(await organizations.join(env, user, joinRequest(await readJson(request))), { status: 201 });
}

export async function show(request, env, { id }) {
    const user = await requireUser(env, request);
    return json({ organization: await organizations.overview(env, originOf(request), await memberOf(env, user, id)) });
}

export async function leave(request, env, { id }) {
    const user = await requireUser(env, request);
    await memberOf(env, user, id);
    await organizations.removeMember(env, id, user.id, user);
    return json({ ok: true });
}

export async function renewLink(request, env, { id }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await organizations.renewLink(env, id);
    await audit(env, request, user, 'organization.link', id);
    return json({ ok: true });
}

export async function invite(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const data = inviteRequest(await readJson(request));
    const result = await organizations.invite(env, { origin: originOf(request), organization, by: user, ...data, language: languageOf(request) });
    await audit(env, request, user, 'organization.invite', id, { people: result.invited.length, role: data.role });
    return json(result, { status: 201 });
}

export async function cancelInvitation(request, env, { id, invitation: pending }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await organizations.cancelInvitation(env, id, pending);
    return json({ ok: true });
}

export async function assignCourse(request, env, { id, course }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const data = assignRequest(await readJson(request));
    const result = await assign(env, { organization, course, by: user, ...data });
    await audit(env, request, user, 'organization.assign', id, { course, everyone: Boolean(data.everyone), people: result.people, due_on: data.due_on });
    return json({ ok: true, ...result });
}

export async function updateMember(request, env, { id, user: person }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    const data = memberRequest(await readJson(request));
    await organizations.updateMember(env, id, person, data);
    await audit(env, request, user, 'organization.member', id, { user: person, role: data.role });
    return json({ ok: true });
}

export async function removeMember(request, env, { id, user: person }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await organizations.removeMember(env, id, person, user);
    await audit(env, request, user, 'organization.remove', id, { user: person });
    return json({ ok: true });
}
