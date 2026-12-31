// Organizaciones: crear la de un campamento, invitar a su equipo, entrar y salir. Los asientos y el último director se revisan
// dentro de la misma consulta que guarda, así dos personas a la vez no pasan del límite.
import { forDirector as adviceFor } from './AdviceService.js';
import { badRequest, conflict, notFound } from '../lib/http.js';
import { newId, randomToken, sha256 } from '../lib/crypto.js';
import { sendMail } from '../lib/mail.js';
import { takeAttempt } from '../lib/auth.js';
import { environmentOf } from '../config/environment.js';
import { Organization } from '../models/Organization.js';
import { OrganizationCourse } from '../models/OrganizationCourse.js';
import { crowd, notesForDirector, notesForMember, recordsOf, requestsForDirector, requestsForMember, tasksForDirector, tasksForMember, snapshot } from './TeamLifeService.js';
import { forDirector as growthFor, manualsFor } from './TeamGrowthService.js';
import { unreadOf } from './TeamTalkService.js';
import { subscriptionOf } from './SubscriptionService.js';
import { changeOf, paymentsOf, surveysOf } from './PilotService.js';
import { OrganizationPilot } from '../models/OrganizationPilot.js';
import { checkTrack, confirmTrack, lessonDates, saveTrack, training } from './TeamTrainingService.js';
import { OrganizationConsent } from '../models/OrganizationConsent.js';
import { ask, deliver, ensureOther, ensureWelcome, newConsent, ownConsent, waitingStates } from './ConsentService.js';
import { isMinor } from '../lib/age.js';
import { organizationInviteMail } from '../views/mail/organizationInvite.js';

const INVITE_DAYS = 14;
// Al terminar el plan, el equipo sigue viendo sus clases estos días (la vista open_enrollments de la base de datos cuenta los mismos).
const GRACE_DAYS = 14;
const INVALID = 'Este enlace no sirve o ya se usó. Pide uno nuevo a quien te invitó.';
const CLOSED = 'El plan de esta organización no está activo. Escríbenos y lo revisamos.';
const FULL = 'Ya no quedan lugares en este equipo. Avísale a quien dirige tu organización.';
const LAST_DIRECTOR = 'La organización necesita al menos una persona que la dirija. Nombra a otra antes de hacer este cambio.';

export const isOpen = (organization, now = new Date()) => Boolean(organization.active) && (!organization.ends_at || organization.ends_at >= now.toISOString());
const newJoinCode = () => randomToken(16);
const inviteLink = (origin, token) => `${origin}/campus.html#organization/${token}`;

// Los enlaces que la administración puede copiar: el de quien dirige, mientras no se use ni venza, y el del equipo.
export const withLinks = (origin, row) => ({ ...Organization.serialize(row), director_link: row.director_token ? inviteLink(origin, row.director_token) : null, join_link: inviteLink(origin, row.join_code) });
export const invitationView = (origin, { token, ...row }) => ({ ...row, link: token && row.expires_at >= new Date().toISOString() ? inviteLink(origin, token) : null });

// Hasta cuándo se ven las clases si el plan ya no está activo: null si se desactivó a mano (se pausan enseguida).
const pausesAt = (organization) => (organization.active && organization.ends_at ? new Date(Date.parse(organization.ends_at) + GRACE_DAYS * 864e5).toISOString() : null);
// Una acción sobre el equipo y, en el mismo lote, los accesos que cambian con ella. Falso si la acción no se pudo hacer.
async function withAccess(env, id, statement, userId, now = new Date().toISOString()) {
    const records = await snapshot(env, id, userId);
    const [result] = await env.DB.batch([statement, ...OrganizationCourse.accessStatements(env.DB, id, now), ...records]);
    return result.meta.changes > 0;
}

export async function createOrganization(env, admin, { courses = [], ...data }) {
    await checkTrack(env, courses);
    const id = newId();
    await Organization.create(env.DB, { id, joinCode: newJoinCode(), createdBy: admin.id, now: new Date().toISOString() }, data);
    await OrganizationPilot.eventStatement(env.DB, id, 'started', data.plan, new Date().toISOString()).run();
    if (courses.length) await saveTrack(env, id, courses);
    return id;
}

// `courses` sin definir deja la ruta como estaba.
export async function updateOrganization(env, id, { courses, ...data }, { before = [], confirmed = false } = {}) {
    if (courses) await checkTrack(env, courses, before);
    const old = await Organization.find(env.DB, id);
    if (courses && !confirmed) await confirmTrack(env, id, courses);
    if (!(await Organization.update(env.DB, id, data))) throw conflict('Hay más personas en el equipo que ese número. Primero hay que sacar a quien ya no esté.', { field: 'seats' });
    const change = changeOf(old, data);
    if (change) await OrganizationPilot.eventStatement(env.DB, id, change, data.plan, new Date().toISOString()).run();
    if (courses) await saveTrack(env, id, courses);
}

// Con equipo no se borra: se desactiva y su historial queda.
export async function removeOrganization(env, id) {
    if (await Organization.delete(env.DB, id)) return { disabled: false };
    await Organization.disable(env.DB, id);
    return { disabled: true };
}

// Crea las invitaciones y las manda por correo. Devuelve el enlace de cada una: si el correo no sale (o en desarrollo, donde no
// se envía ninguno), se puede copiar y mandar por otro lado.
export async function invite(env, { origin, organization, by, emails, role, language }) {
    if (!isOpen(organization)) throw conflict(CLOSED);
    await takeAttempt(env, { [`org-invite:${organization.id}`]: 20 });
    const members = new Set((await Organization.members(env.DB, organization.id)).filter((row) => role === 'staff' || row.role === 'director').map((row) => row.email.toLowerCase()));
    const already = emails.filter((email) => members.has(email));
    const now = new Date();
    const rows = await Promise.all(emails.filter((email) => !members.has(email)).map(async (email) => {
        const token = randomToken(24);
        return { id: newId(), organizationId: organization.id, email, role, token, tokenHash: await sha256(token), invitedBy: by.id, now: now.toISOString(), expiresAt: new Date(now.getTime() + INVITE_DAYS * 864e5).toISOString() };
    }));
    if (rows.length) await env.DB.batch(rows.map((row) => Organization.inviteStatement(env.DB, row)));
    const mails = environmentOf(env).autoMails;
    const invited = await Promise.all(rows.map(async ({ email, token }) => {
        const link = inviteLink(origin, token);
        const sent = mails && await sendMail(env, { to: email, kind: 'organization_invite', ...organizationInviteMail({ organization: organization.name, role, link, days: INVITE_DAYS, language }) });
        return { email, sent, link };
    }));
    return { invited, already };
}

// El enlace compartido o el de una invitación por correo.
export async function openInvitation(env, token) {
    const shared = await Organization.findByCode(env.DB, token);
    if (shared) return { organization: shared, role: 'staff', invitation: null };
    const invitation = await Organization.findInvitation(env.DB, await sha256(token));
    if (!invitation || invitation.expires_at < new Date().toISOString()) throw notFound(INVALID);
    return { organization: await Organization.find(env.DB, invitation.organization_id), role: invitation.role, invitation };
}

// Lo que se ve antes de entrar, también sin cuenta: solo el nombre y con qué permiso.
export async function invitationInfo(env, token) {
    const { organization, role, invitation } = await openInvitation(env, token);
    if (invitation?.accepted_at) throw notFound(INVALID);
    return { name: organization.name, role, open: isOpen(organization), full: role === 'staff' && organization.used >= organization.seats, minors: role === 'staff' && Boolean(organization.minors) };
}

// `guardian`: a quién se le pide el permiso, si la persona tiene 16 o 17 años.
export async function join(env, user, { token, guardian, origin, language }) {
    const { organization, role, invitation } = await openInvitation(env, token);
    const before = await Organization.member(env.DB, organization.id, user.id);
    // Volver a abrir su propio enlace, o un enlace de equipo cuando ya está dentro, no cambia nada.
    if (before && !before.left_at && (invitation?.accepted_by === user.id || role === 'staff' || before.role === 'director')) return { id: organization.id, already: true };
    if (invitation?.accepted_at) throw notFound(INVALID);
    if (!isOpen(organization)) throw conflict(CLOSED);
    if (!invitation && before?.removed_by) throw conflict('Quien dirige esta organización te sacó del equipo. Pídele una invitación por correo para volver.');
    const minor = isMinor(user);
    if (minor) {
        ensureWelcome(organization, role);
        if (!guardian) throw badRequest('Escribe el nombre y el correo de tu madre, padre o tutor.', { field: 'guardian_name' });
        ensureOther(user, guardian);
    }
    const consent = minor ? await newConsent({ organization, user, guardian, language }) : null;
    const now = new Date().toISOString();
    const [saved] = await env.DB.batch([...Organization.joinStatements(env.DB, { id: organization.id, userId: user.id, role, invitation: invitation?.id, waiting: minor ? 1 : 0, now }), ...(consent ? [OrganizationConsent.createStatement(env.DB, consent, now)] : []), ...OrganizationCourse.accessStatements(env.DB, organization.id, now)]);
    if (!saved.meta.changes) throw conflict(role === 'staff' ? FULL : INVALID);
    if (consent) return { id: organization.id, already: false, waiting: true, sent: await deliver(env, origin, consent, { person: user.full_name, organization: organization.name }) };
    return { id: organization.id, already: false };
}

// Lo que ve cada quien: el equipo, el nombre, quién dirige y sus propios cursos; los directores, además, su gente y cómo va, la ruta,
// las invitaciones y el enlace.
export async function overview(env, origin, { organization, member }) {
    // Quien espera el permiso solo ve en qué va.
    if (member.waiting) return { id: organization.id, name: organization.name, role: member.role, open: isOpen(organization), waiting: await ownConsent(env, organization.id, member.user_id) };
    const director = member.role === 'director';
    const [members, { track: courses, of }, plan] = await Promise.all([Organization.members(env.DB, organization.id), training(env, organization.id), lessonDates(env, organization.id)]);
    const track = courses.map((course) => ({ ...course, plan: plan.get(course.id) ?? [] }));
    const open = isOpen(organization);
    const mine = of(member.user_id);
    const own = { unread: await unreadOf(env, organization.id, member), id: organization.id, name: organization.name, role: member.role, joinedAt: member.joined_at, group: member.team_group, seasonOn: organization.season_on, open, pausesAt: open ? null : pausesAt(organization), track: director ? track : track.filter((course) => mine.some((row) => row.course === course.id)).map(({ everyone, ...course }) => ({ ...course, dueOn: mine.find((row) => row.course === course.id).dueOn })), courses: mine, directors: members.filter((row) => row.role === 'director').map((row) => row.full_name) };
    if (!director) return { ...own, manuals: await manualsFor(env, organization.id, member.user_id), endsOn: member.ends_on, tasks: await tasksForMember(env, organization.id, member.user_id), requests: await requestsForMember(env, organization.id, member.user_id), notices: await notesForMember(env, organization.id, member.user_id), crowd: Object.fromEntries(Object.entries(crowd(members, of)).filter(([course]) => mine.some((row) => row.course === course))) };
    const [notices, records, requests, tasks, advice, permissions, growth, surveys, payments, subscription] = await Promise.all([notesForDirector(env, organization.id), recordsOf(env, organization.id), requestsForDirector(env, organization.id), tasksForDirector(env, organization.id, member.user_id), adviceFor(env, organization), waitingStates(env, organization.id), growthFor(env, organization), surveysOf(env, organization.id), paymentsOf(env, organization.id), subscriptionOf(env, organization.id)]);
    return {
        ...own, ...growth.view, surveys, subscription, payments: payments.filter((row) => !row.voided), notices, records, requests, tasks, advice, plan: organization.plan, seats: organization.seats, used: organization.used, endsAt: organization.ends_at, link: inviteLink(origin, organization.join_code),
        members: members.map((row) => ({ id: row.user_id, name: row.full_name, email: row.email, role: row.role, seat: Boolean(row.seat), joinedAt: row.joined_at, group: row.team_group, ...growth.member(row), courses: of(row.user_id), ...(row.waiting ? { permission: permissions.get(row.user_id) ?? 'sent' } : {}) })),
        invitations: (await Organization.invitations(env.DB, organization.id)).map((row) => ({ id: row.id, email: row.email, role: row.role, createdAt: row.created_at, expired: row.expires_at < new Date().toISOString() }))
    };
}

// El enlace compartido anterior deja de servir.
export const renewLink = (env, id) => Organization.setJoinCode(env.DB, id, newJoinCode());

export async function cancelInvitation(env, id, invitation) {
    if (!(await Organization.cancelInvitation(env.DB, id, invitation))) throw notFound('Esa invitación ya no está pendiente.');
}

async function currentMember(env, id, userId) {
    const member = await Organization.member(env.DB, id, userId);
    if (!member || member.left_at) throw notFound('Esta persona ya no está en el equipo.');
    return member;
}

export async function updateMember(env, id, userId, data) {
    const member = await currentMember(env, id, userId);
    if (data.role === 'director' && isMinor((await Organization.members(env.DB, id)).find((row) => row.user_id === userId))) throw conflict('Para dirigir un equipo hay que tener 18 años o más.');
    if (data.role === 'staff' && !data.seat) throw badRequest('Quien no dirige ocupa un lugar en el equipo.', { field: 'seat' });
    if (await withAccess(env, id, Organization.updateMemberStatement(env.DB, id, userId, data), userId)) return;
    // Por qué no se guardó: falta otra persona que dirija o no queda asiento.
    const others = (await Organization.members(env.DB, id)).some((row) => row.role === 'director' && row.user_id !== userId);
    throw conflict(member.role === 'director' && data.role === 'staff' && !others ? LAST_DIRECTOR : FULL);
}

export async function removeMember(env, id, userId, by) {
    await currentMember(env, id, userId);
    if (!(await withAccess(env, id, Organization.leaveStatement(env.DB, id, userId, by.id === userId ? null : by.id, new Date().toISOString()), userId))) throw conflict(LAST_DIRECTOR);
    await OrganizationConsent.cancelStatement(env.DB, id, userId).run();
}

/** Quien dirige pide que el correo del permiso salga otra vez. */
export async function sendConsentAgain(env, { origin, organization, person }) {
    const member = (await Organization.members(env.DB, organization.id)).find((row) => row.user_id === person && row.waiting);
    if (!member) throw notFound('Esa persona no necesita permiso.');
    return ask(env, { origin, organization, user: { id: member.user_id, email: member.email, full_name: member.full_name } });
}
