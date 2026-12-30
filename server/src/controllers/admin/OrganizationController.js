// Organizaciones desde el panel: crear la de un campamento, cambiar su plan e invitar a quien la dirige. Solo administradores.
import { json, readJson, notFound, languageOf, isConfirmed } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { ensureUnchanged } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Organization } from '../../models/Organization.js';
import * as organizations from '../../services/OrganizationService.js';
import * as consents from '../../services/ConsentService.js';
import { reviewRequest } from '../../requests/consents.js';
import * as advice from '../../services/AdviceService.js';
import * as pilots from '../../services/PilotService.js';
import { caseReplyRequest, directorRequest, organizationRequest, paymentRequest, stepRequest, supportRequest } from '../../requests/organizations.js';

const originOf = (request) => new URL(request.url).origin;

async function found(env, id) {
    return (await Organization.find(env.DB, id)) ?? (() => { throw notFound('Organización no encontrada.'); })();
}

export async function index(request, env) {
    await authorize(env, request, 'sales');
    return json({ organizations: (await Organization.all(env.DB)).map((row) => organizations.withLinks(originOf(request), row)) });
}

export async function show(request, env, { id }) {
    await authorize(env, request, 'sales');
    const organization = await found(env, id);
    const [members, invitations] = await Promise.all([Organization.members(env.DB, id), Organization.invitations(env.DB, id)]);
    return json({ organization: organizations.withLinks(originOf(request), organization), members: members.map((row) => ({ ...row, seat: Boolean(row.seat) })), invitations: invitations.map((row) => organizations.invitationView(originOf(request), row)) });
}

export async function save(request, env, params) {
    const user = await authorize(env, request, 'sales');
    const body = await readJson(request);
    const data = organizationRequest(body);
    if (!params.id) {
        const id = await organizations.createOrganization(env, user, data);
        await audit(env, request, user, 'organization.create', id, data);
        return json({ id }, { status: 201 });
    }
    const before = Organization.serialize(await found(env, params.id));
    ensureUnchanged(body.before, before, { ...data, active: Boolean(data.active), minors: Boolean(data.minors) }, Object.keys(data));
    await organizations.updateOrganization(env, params.id, data, { before: before.courses, confirmed: isConfirmed(request) });
    await audit(env, request, user, 'organization.update', params.id, data);
    return json({ ok: true });
}

/** El tablero: uso de cada organización y números del negocio. */
export async function business(request, env) {
    await authorize(env, request, 'sales');
    return json(await pilots.business(env));
}
export async function pilot(request, env, { id }) {
    await authorize(env, request, 'sales');
    await found(env, id);
    return json({ pilot: { ...await pilots.pilotOf(env, id), payments: await pilots.paymentsOf(env, id) } });
}
export async function recordPayment(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    const organization = await found(env, id);
    const data = paymentRequest(await readJson(request));
    const payment = await pilots.recordPayment(env, organization, data, user);
    await audit(env, request, user, 'organization.payment', id, { payment: payment.id, cents: data.cents });
    return json(payment, { status: 201 });
}
export async function voidPayment(request, env, { id, payment }) {
    const user = await authorize(env, request, 'sales');
    await pilots.voidPayment(env, id, payment);
    await audit(env, request, user, 'organization.payment_void', id, { payment });
    return json({ ok: true });
}
export async function markStep(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    await found(env, id);
    const { step, done } = stepRequest(await readJson(request));
    await pilots.markStep(env, id, step, done, user);
    await audit(env, request, user, 'organization.pilot_step', id, { step, done });
    return json({ ok: true });
}

export async function inviteDirector(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    const organization = await found(env, id);
    const result = await organizations.invite(env, { origin: originOf(request), organization, by: user, ...directorRequest(await readJson(request)), language: languageOf(request) });
    await audit(env, request, user, 'organization.invite', id, { people: result.invited.length, role: 'director' });
    return json(result, { status: 201 });
}

// Los permisos de 16 y 17 años de una organización: verlos, aprobarlos o no, y volver a mandarlos.
export async function listConsents(request, env, { id }) {
    await authorize(env, request, 'sales');
    await found(env, id);
    return json({ consents: await consents.forTeam(env, originOf(request), id) });
}
export async function reviewConsent(request, env, { id, consent }) {
    const user = await authorize(env, request, 'sales');
    const organization = await found(env, id);
    const data = reviewRequest(await readJson(request));
    await consents.review(env, { organization, id: consent, by: user, ...data });
    await audit(env, request, user, `organization.consent_${data.action}`, id, { consent });
    return json({ ok: true });
}
export async function sendConsent(request, env, { id, consent }) {
    const user = await authorize(env, request, 'sales');
    const result = await consents.sendAgain(env, { origin: originOf(request), organization: await found(env, id), id: consent });
    await audit(env, request, user, 'organization.consent_send', id, { consent });
    return json(result);
}

export async function cases(request, env, { id }) {
    await authorize(env, request, 'sales');
    return json(await advice.forTeam(env, await found(env, id)));
}

export async function replyCase(request, env, { id, case: caseId }) {
    const user = await authorize(env, request, 'sales');
    const organization = await found(env, id);
    const data = caseReplyRequest(await readJson(request));
    await advice.reply(env, { organization, by: user, id: caseId, ...data });
    await audit(env, request, user, 'organization.case_reply', id, { action: data.action, minutes: data.minutes });
    return json({ ok: true }, { status: 201 });
}

export async function saveSupport(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    await found(env, id);
    const minutes = supportRequest(await readJson(request));
    await advice.setMinutes(env, id, minutes);
    await audit(env, request, user, 'organization.support', id, { minutes });
    return json({ ok: true });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'sales');
    const { name } = await found(env, id);
    const { disabled } = await organizations.removeOrganization(env, id);
    await audit(env, request, user, disabled ? 'organization.disable' : 'organization.delete', id, { name });
    return json({ ok: true, ...(disabled ? { disabled } : {}) });
}
