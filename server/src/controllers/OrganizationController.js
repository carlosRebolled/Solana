// «Mi organización» en el campus: entrar con una invitación, ver el equipo y, quienes dirigen, administrarlo.
import { json, languageOf, readJson } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requireUser } from '../lib/auth.js';
import { directorOf, memberOf } from '../policies/OrganizationPolicy.js';
import * as organizations from '../services/OrganizationService.js';
import { assign, extend, setLessonDates } from '../services/TeamTrainingService.js';
import * as advice from '../services/AdviceService.js';
import * as consents from '../services/ConsentService.js';
import { guardianRequest, signatureRequest } from '../requests/consents.js';
import * as life from '../services/TeamLifeService.js';
import { answerRequest, assignRequest, caseDecisionRequest, caseMessageRequest, caseRequest, congratsRequest, dueRequest, groupRequest, helpRequest, inviteRequest, joinRequest, lessonDatesRequest, markRequest, memberRequest, noteRequest, remindRequest, seasonRequest, taskRequest } from '../requests/organizations.js';

const originOf = (request) => new URL(request.url).origin;

// Público: lo que dice el enlace antes de entrar o crear la cuenta.
export async function invitation(request, env, { token }) {
    return json({ invitation: await organizations.invitationInfo(env, token) });
}

export async function join(request, env) {
    const user = await requireUser(env, request, { waiting: true });
    const body = await readJson(request);
    const guardian = body.guardian_email === undefined ? null : guardianRequest(body);
    return json(await organizations.join(env, user, { token: joinRequest(body), guardian, origin: originOf(request), language: languageOf(request) }), { status: 201 });
}

export async function show(request, env, { id }) {
    const user = await requireUser(env, request, { waiting: true });
    return json({ organization: await organizations.overview(env, originOf(request), await memberOf(env, user, id, { waiting: true })) });
}

export async function leave(request, env, { id }) {
    const user = await requireUser(env, request, { waiting: true });
    await memberOf(env, user, id, { waiting: true });
    await organizations.removeMember(env, id, user.id, user);
    return json({ ok: true });
}

// ---------- Permiso de 16 y 17 años ----------

// La propia persona: corrige el correo de quien firma o lo pide otra vez.
export async function askConsent(request, env, { id }) {
    const user = await requireUser(env, request, { waiting: true });
    const { organization } = await memberOf(env, user, id, { waiting: true });
    const result = await consents.ask(env, { origin: originOf(request), organization, user, guardian: guardianRequest(await readJson(request)), language: languageOf(request) });
    await audit(env, request, user, 'organization.consent_ask', id);
    return json(result);
}
// Quien dirige: lo vuelve a mandar al mismo correo, sin verlo.
export async function remindConsent(request, env, { id, user: person }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await organizations.sendConsentAgain(env, { origin: originOf(request), organization, person });
    await audit(env, request, user, 'organization.consent_send', id, { user: person });
    return json(result);
}
// Quien firma, sin cuenta: el enlace del correo es su llave.
export async function consent(request, env, { token }) {
    return json({ consent: await consents.openConsent(env, token) });
}
export async function signConsent(request, env, { token }) {
    const row = await consents.sign(env, originOf(request), token, signatureRequest(await readJson(request)));
    await audit(env, request, null, 'organization.consent_sign', row.organization_id, { consent: row.id });
    return json({ consent: await consents.openConsent(env, token) }, { status: 201 });
}
export async function withdrawConsent(request, env, { token }) {
    const row = await consents.withdraw(env, token);
    await audit(env, request, null, row.state === 'sent' ? 'organization.consent_decline' : 'organization.consent_withdraw', row.organization_id, { consent: row.id });
    return json({ consent: await consents.openConsent(env, token) });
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
    await audit(env, request, user, 'organization.assign', id, { course, everyone: Boolean(data.everyone), people: result.people, due_on: data.due_on, opens_on: data.opens_on });
    return json({ ok: true, ...result });
}

export async function extendDue(request, env, { id, course }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const data = dueRequest(await readJson(request));
    await extend(env, { organization, course, ...data });
    await audit(env, request, user, 'organization.extend', id, { course, person: data.person, due_on: data.due_on });
    return json({ ok: true });
}

export async function saveLessonDates(request, env, { id, course }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await setLessonDates(env, { organization, course, dates: lessonDatesRequest(await readJson(request)) });
    if (result.changed) await audit(env, request, user, 'organization.lessons', id, { course, lessons: result.changed });
    return json({ ok: true, ...result });
}

export async function createNote(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await life.createNote(env, { organization, by: user, ...noteRequest(await readJson(request)) });
    await audit(env, request, user, 'organization.note', id, { people: result.people });
    return json(result, { status: 201 });
}

export async function readNote(request, env, { id, note }) {
    const user = await requireUser(env, request);
    await memberOf(env, user, id);
    await life.readNote(env, id, note, user);
    return json({ ok: true });
}

export async function deleteNote(request, env, { id, note }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await life.deleteNote(env, id, note);
    await audit(env, request, user, 'organization.note_delete', id);
    return json({ ok: true });
}

export async function remind(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await life.remind(env, { organization, ...remindRequest(await readJson(request)) });
    await audit(env, request, user, 'organization.remind', id, { people: result.sent });
    return json(result);
}

export async function congratulate(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    return json(await life.congratulate(env, { organization, by: user, ...congratsRequest(await readJson(request)) }));
}

export async function createTask(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await life.createTask(env, { organization, by: user, item: taskRequest(await readJson(request)) });
    await audit(env, request, user, 'organization.task', id);
    return json(result, { status: 201 });
}

export async function updateTask(request, env, { id, task }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await life.updateTask(env, id, task, user, taskRequest(await readJson(request)));
    await audit(env, request, user, 'organization.task_update', id);
    return json({ ok: true });
}

export async function markTask(request, env, { id, task }) {
    const user = await requireUser(env, request);
    await memberOf(env, user, id);
    await life.markTask(env, id, task, user, markRequest(await readJson(request)));
    return json({ ok: true });
}

export async function checkTask(request, env, { id, task, user: person }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    const done = markRequest(await readJson(request));
    await life.checkTask(env, id, task, person, user, done);
    await audit(env, request, user, 'organization.task_check', id, { person, done });
    return json({ ok: true });
}

export async function deleteTask(request, env, { id, task }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await life.deleteTask(env, id, task, user);
    await audit(env, request, user, 'organization.task_delete', id);
    return json({ ok: true });
}

export async function createCase(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const result = await advice.ask(env, { organization, by: user, ...caseRequest(await readJson(request)) });
    await audit(env, request, user, 'organization.case', id);
    return json(result, { status: 201 });
}

export async function writeCase(request, env, { id, case: caseId }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    await advice.write(env, { organization, by: user, id: caseId, ...caseMessageRequest(await readJson(request)) });
    return json({ ok: true }, { status: 201 });
}

export async function decideCase(request, env, { id, case: caseId }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    const { action } = caseDecisionRequest(await readJson(request));
    await advice.decide(env, { organization, id: caseId, action });
    await audit(env, request, user, `organization.case_${action}`, id);
    return json({ ok: true });
}

export async function askForHelp(request, env, { id }) {
    const user = await requireUser(env, request);
    const { organization, member } = await memberOf(env, user, id);
    return json(await life.askForHelp(env, { organization, member, name: user.full_name, ...helpRequest(await readJson(request)) }), { status: 201 });
}

export async function answerHelp(request, env, { id, request: asked }) {
    const user = await requireUser(env, request);
    const { organization } = await directorOf(env, user, id);
    await life.answerHelp(env, { organization, by: user, id: asked, reply: answerRequest(await readJson(request)) });
    await audit(env, request, user, 'organization.answer', id);
    return json({ ok: true });
}

export async function setGroup(request, env, { id }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await life.setGroup(env, id, groupRequest(await readJson(request)));
    return json({ ok: true });
}

export async function setSeason(request, env, { id }) {
    const user = await requireUser(env, request);
    await directorOf(env, user, id);
    await life.setSeason(env, id, seasonRequest(await readJson(request)));
    return json({ ok: true });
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
