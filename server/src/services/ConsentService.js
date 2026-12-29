// Personal de 16 y 17 años. Su cuenta y su lugar en el equipo esperan hasta que la madre, el padre o el tutor firma y Solara lo aprueba:
//   sent (se pidió) → signed (firmado, por revisar) → approved; o declined, rejected o revoked, y se puede pedir otra vez.
// Mientras espera ocupa su asiento, pero no recibe cursos ni avisos. Al cumplir 18 ya no lo necesita.
import { conflict, forbidden, notFound } from '../lib/http.js';
import { newId, randomToken, sha256 } from '../lib/crypto.js';
import { MIN_AGE, isMinor, yearsAfter } from '../lib/age.js';
import { schoolToday } from '../lib/courseSale.js';
import { takeAttempt } from '../lib/auth.js';
import { sendMail } from '../lib/mail.js';
import { environmentOf } from '../config/environment.js';
import { Organization } from '../models/Organization.js';
import { OrganizationConsent } from '../models/OrganizationConsent.js';
import { OrganizationCourse } from '../models/OrganizationCourse.js';
import { consentCopyMail, consentRequestMail } from '../views/mail/guardianConsent.js';
import { CONSENT_VERSION, consentPlain } from '../../../site/js/consent-text.js';
import { notice } from './NotificationService.js';
import { openInvitation } from './OrganizationService.js';
import { snapshot } from './TeamLifeService.js';
import * as say from '../views/notifications.js';

const SIGN_DAYS = 14;
const GONE = 'Este enlace no sirve. Pide uno nuevo a quien te lo mandó.';
const NOT_YET = 'Tu organización todavía no recibe a menores de 18 años en Solara. Habla con quien te invitó.';
const MOVED = 'Este permiso cambió mientras lo veías. Vuelve a cargar la página.';

const consentLink = (origin, token) => `${origin}/permission.html#${token}`;
export const consentState = ({ state, expires_at: until }) => (state === 'sent' && until < new Date().toISOString() ? 'expired' : state);

/** La edad con la que se crea o completa una cuenta desde una invitación: { adult: true } o { adultOn }. */
export async function ageFor(env, birthDate, invitation) {
    const today = schoolToday();
    const adultOn = yearsAfter(birthDate, 18);
    if (adultOn <= today) return { adult: true };
    try {
        if (yearsAfter(birthDate, MIN_AGE) > today) throw forbidden('Para entrar al equipo de una organización hay que tener 16 años o más.');
        if (!invitation) throw forbidden('Para crear una cuenta debes ser mayor de 18 años.');
        const { organization, role } = await openInvitation(env, invitation);
        ensureWelcome(organization, role);
    } catch (error) {
        // El formulario lo dice junto a la fecha.
        error.details = { ...error.details, field: 'birthDate' };
        throw error;
    }
    return { adultOn };
}
export function ensureWelcome(organization, role) {
    if (role === 'director') throw conflict('Para dirigir un equipo hay que tener 18 años o más.');
    if (!organization.minors) throw conflict(NOT_YET);
}

async function fresh() {
    const token = randomToken(24);
    const now = new Date();
    return { token, tokenHash: await sha256(token), now: now.toISOString(), expiresAt: new Date(now.getTime() + SIGN_DAYS * 864e5).toISOString() };
}
export function ensureOther(user, guardian) {
    if (guardian.email === user.email.toLowerCase()) throw conflict('Escribe el correo de tu madre, padre o tutor, no el tuyo.', { field: 'guardian_email' });
}

/** Lo que se guarda al entrar al equipo; el correo sale después, con `deliver`. */
export async function newConsent({ organization, user, guardian, language }) {
    return { id: newId(), organizationId: organization.id, userId: user.id, name: guardian.name, email: guardian.email, language, ...await fresh() };
}
// Verdadero si salió el correo. Si no, el enlace queda en el panel para mandarlo a mano; nunca se le muestra a la persona menor ni a quien dirige.
export async function deliver(env, origin, { id, token, tokenHash, name, email, language }, { person, organization }) {
    if (!environmentOf(env).autoMails) return false;
    const sent = await sendMail(env, { to: email, kind: 'guardian_consent', ...consentRequestMail({ guardian: name, person, organization, link: consentLink(origin, token), days: SIGN_DAYS, language }) });
    if (sent) await OrganizationConsent.markMailed(env.DB, id, tokenHash);
    return sent;
}

/** Pedirlo otra vez. `guardian`: solo la propia persona lo corrige; sin él va al mismo correo. */
export async function ask(env, { origin, organization, user, guardian = null, language = null }) {
    const now = await OrganizationConsent.latest(env.DB, organization.id, user.id);
    if (!now) throw notFound('Esa persona no necesita permiso.');
    if (now.state === 'signed') throw conflict('El permiso ya está firmado. Solara lo está revisando.');
    if (now.state === 'approved') throw conflict('El permiso ya está aprobado.');
    // A quien se negó o lo retiró no se le insiste desde fuera: solo la propia persona puede volver a pedirlo.
    if (!guardian && ['declined', 'revoked'].includes(now.state)) throw conflict('Quien firma no dio su permiso. Solo la persona puede volver a pedirlo desde su campus.');
    const to = guardian ?? { name: now.guardian_name, email: now.guardian_email };
    if (guardian) ensureOther(user, guardian);
    await takeAttempt(env, { [`consent:${organization.id}:${user.id}`]: 4 });
    const consent = { ...await newConsent({ organization, user, guardian: to, language: language ?? now.language }), ...(now.state === 'sent' ? { id: now.id } : {}) };
    if (now.state === 'sent') { if (!(await OrganizationConsent.renew(env.DB, now.id, consent))) throw conflict(MOVED); }
    else if (!(await OrganizationConsent.createStatement(env.DB, consent).run()).meta.changes) throw conflict(MOVED);
    return { sent: await deliver(env, origin, consent, { person: user.full_name, organization: organization.name }) };
}

// ---------- Quien firma: sin cuenta, con su enlace ----------

async function byToken(env, token) {
    const row = await OrganizationConsent.findByToken(env.DB, await sha256(token));
    if (!row || row.state === 'canceled') throw notFound(GONE);
    return row;
}
const guardianView = (row) => ({
    state: consentState(row), person: row.full_name, organization: row.organization_name, guardian: row.guardian_name, version: row.text_version ?? CONSENT_VERSION,
    signedAt: row.signed_at, signedName: row.signed_name, relation: row.relation, document: row.document, reviewedAt: row.reviewed_at, endedAt: row.ended_at, grown: !isMinor(row)
});
export const openConsent = async (env, token) => guardianView(await byToken(env, token));

export async function sign(env, origin, token, { name, relation, language }) {
    const row = await byToken(env, token);
    if (consentState(row) === 'expired') throw conflict('Este enlace venció. Pide que te lo envíen otra vez.');
    if (row.state !== 'sent') throw conflict(MOVED);
    const document = consentPlain({ person: row.full_name, organization: row.organization_name, language });
    if (!(await OrganizationConsent.sign(env.DB, row.id, { name, relation, version: CONSENT_VERSION, document, now: new Date().toISOString() }))) throw conflict(MOVED);
    await tell(env, row, 'signed', { directors: false });
    if (environmentOf(env).autoMails) await sendMail(env, { to: row.guardian_email, kind: 'guardian_consent', ...consentCopyMail({ guardian: name, person: row.full_name, organization: row.organization_name, link: consentLink(origin, token), document, language }) });
    return row;
}
/** «No doy permiso», o retirar el que ya había dado: los cursos se pausan en el mismo momento. */
export async function withdraw(env, token) {
    const row = await byToken(env, token);
    if (!isMinor(row)) throw conflict('Esta persona ya cumplió 18 años: el permiso ya no hace falta.');
    if (!(await change(env, row, OrganizationConsent.endStatement(env.DB, row.id, new Date().toISOString())))) throw conflict(MOVED);
    await tell(env, row, row.state === 'sent' ? 'declined' : 'revoked');
    return row;
}

// ---------- Solara lo revisa en el panel ----------

const adminView = (origin) => (row) => ({
    id: row.id, user: row.user_id, name: row.full_name, email: row.email, adultOn: row.adult_on, here: Boolean(row.here), state: consentState(row), guardian: row.guardian_name, guardianEmail: row.guardian_email,
    mailed: Boolean(row.mailed), sentAt: row.sent_at, expiresAt: row.expires_at, signedAt: row.signed_at, signedName: row.signed_name, relation: row.relation, version: row.text_version, document: row.document,
    reviewer: row.reviewer, reviewedAt: row.reviewed_at, reason: row.reason, endedAt: row.ended_at, link: row.token && consentState(row) === 'sent' ? consentLink(origin, row.token) : null
});
export const forTeam = async (env, origin, id) => (await OrganizationConsent.all(env.DB, id)).map(adminView(origin));

export async function review(env, { organization, id, by, action, reason }) {
    const row = await OrganizationConsent.find(env.DB, organization.id, id);
    if (!row) throw notFound('Permiso no encontrado.');
    const now = new Date().toISOString();
    const saved = await change(env, row, action === 'approve' ? OrganizationConsent.approveStatement(env.DB, id, by.id, now) : OrganizationConsent.rejectStatement(env.DB, id, by.id, reason, now));
    if (!saved) throw conflict('Este permiso ya cambió o la persona salió del equipo. Vuelve a abrir la lista.');
    await tell(env, row, action === 'approve' ? 'approved' : 'rejected', { reason });
    return row;
}
export async function sendAgain(env, { origin, organization, id }) {
    const row = await OrganizationConsent.find(env.DB, organization.id, id);
    if (!row || !row.here) throw notFound('Permiso no encontrado.');
    return ask(env, { origin, organization, user: { id: row.user_id, email: row.email, full_name: row.full_name } });
}

// ---------- Lo común ----------

// El permiso, si la persona espera y sus accesos cambian juntos. Falso si el permiso ya no estaba en ese paso.
async function change(env, { id, organization_id: organization, user_id: user }, statement) {
    const records = await snapshot(env, organization, user);
    const [saved] = await env.DB.batch([statement, OrganizationConsent.memberStatement(env.DB, id, schoolToday()), ...OrganizationCourse.accessStatements(env.DB, organization, new Date().toISOString()), ...records]);
    return saved.meta.changes > 0;
}
// A la persona, y a quien dirige cuando le toca saberlo. El motivo solo lo lee la persona.
async function tell(env, row, step, { directors = true, reason = '' } = {}) {
    const at = new Date().toISOString();
    const people = directors ? (await Organization.members(env.DB, row.organization_id)).filter((member) => member.role === 'director') : [];
    await env.DB.batch([
        ...notice(env, { key: `consent:${row.id}:${step}:${row.user_id}`, user: row.user_id, at, ...say.consentStep({ step, id: row.organization_id, reason }) }),
        ...people.flatMap((member) => notice(env, { key: `consent:${row.id}:${step}:${member.user_id}`, user: member.user_id, at, ...say.teamConsent({ step, id: row.organization_id, name: row.full_name, person: row.user_id }) }))
    ]);
}

/** Tarea diaria: quien cumplió 18 mientras esperaba entra sin permiso. */
export async function releaseAdults(env, today = schoolToday()) {
    const list = await OrganizationConsent.grownUp(env.DB, today);
    for (const { organization_id: organization, user_id: user } of list) {
        await env.DB.batch([OrganizationConsent.releaseStatement(env.DB, organization, user), ...OrganizationCourse.accessStatements(env.DB, organization, new Date().toISOString())]);
    }
    return list.length;
}
/** Lo que ve la persona que espera. */
export async function ownConsent(env, organization, userId) {
    const row = await OrganizationConsent.latest(env.DB, organization, userId);
    return row && { state: consentState(row), guardian: row.guardian_name, guardianEmail: row.guardian_email, mailed: Boolean(row.mailed), sentAt: row.sent_at, expiresAt: row.expires_at, signedAt: row.signed_at, reason: row.reason };
}
/** En qué va cada quien que espera, para quien dirige. */
export async function waitingStates(env, id) {
    return new Map((await OrganizationConsent.latestForTeam(env.DB, id)).map((row) => [row.user_id, consentState(row)]));
}
