// Pilotos y medidas del servicio: los pasos y encuestas de cada organización, su uso y los números del negocio.
import { conflict, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { schoolToday } from '../lib/courseSale.js';
import { Organization } from '../models/Organization.js';
import { OrganizationSubscription } from '../models/OrganizationSubscription.js';
import { PLANS } from '../../../site/js/organization-plans.js';
import { OrganizationPilot } from '../models/OrganizationPilot.js';
import { periods } from './AdviceService.js';
import { send } from './TeamLifeService.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';
import { addDays } from '../../../site/js/coursework-rules.js';
import { RENEWAL_DAYS, boardOf } from '../../../site/js/team-rules.js';

export const surveysOf = async (env, id) => (await OrganizationPilot.surveys(env.DB, id)).map(({ answered_at: at, ...row }) => ({ ...row, at }));
export async function answerSurvey(env, id, row, by) {
    if (!(await OrganizationPilot.answer(env.DB, id, row, by.id, new Date().toISOString()))) throw conflict('Esa encuesta ya se respondió.');
    if (row.moment === 'start') await OrganizationPilot.setStep(env.DB, id, 'survey', true, by.id, new Date().toISOString());
}
export async function pilotOf(env, id) {
    const [steps, surveys] = await Promise.all([OrganizationPilot.steps(env.DB, id), surveysOf(env, id)]);
    return { steps: Object.fromEntries(steps.map((row) => [row.step, row.done_at])), surveys };
}
export const markStep = (env, id, step, done, by) => OrganizationPilot.setStep(env.DB, id, step, done, by.id, new Date().toISOString());

/** Qué cambió para el negocio al guardar una organización: pasó del piloto a un plan, renovó o terminó. */
export function changeOf(before, after) {
    if (before.active && !after.active) return 'ended';
    if (before.plan === 'pilot' && after.plan !== 'pilot') return 'converted';
    return after.plan !== 'pilot' && before.ends_at && (!after.ends_at || after.ends_at > before.ends_at) ? 'renewed' : null;
}

/** El tablero. */
export async function business(env, now = new Date()) {
    const [rows, events] = await Promise.all([OrganizationPilot.usage(env.DB, periods(schoolToday(now)).month), OrganizationPilot.events(env.DB)]);
    return boardOf(rows, events, now);
}

// ---------- Pagos y avisos de renovación ----------

const paymentView = (row) => ({ id: row.id, plan: row.plan, seats: row.seats, cents: row.amount_cents, method: row.method, reference: row.reference, paidOn: row.paid_on, from: row.period_from, to: row.period_to, voided: Boolean(row.voided_at) });
export const paymentsOf = async (env, id) => (await OrganizationPilot.payments(env.DB, id)).map(paymentView);
/** Anota un pago ya recibido. No cobra nada ni cambia la fecha del plan. */
export async function recordPayment(env, organization, data, by) {
    const id = `SOL-${newId().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
    await OrganizationPilot.addPayment(env.DB, { id, organizationId: organization.id, plan: organization.plan, seats: organization.seats, by: by.id, at: new Date().toISOString(), ...data });
    return { id };
}
export async function voidPayment(env, id, payment) {
    if (!(await OrganizationPilot.voidPayment(env.DB, id, payment, new Date().toISOString()))) throw notFound('Ese pago ya no está o ya se anuló.');
}

/** A quien dirige se le avisa en su campus 30 y 7 días antes de que termine su plan. El aviso no cobra ni renueva nada. */
export async function announceRenewals(env, today = schoolToday()) {
    let sent = 0;
    for (const organization of (await Organization.all(env.DB)).filter((row) => row.active && row.ends_at)) {
        const paid = await OrganizationSubscription.current(env.DB, organization.id);
        const renews = paid?.status === 'active' && paid.next_on;
        if (paid?.status === 'failed') continue; // ya tiene su propio aviso
        const ends = renews || schoolToday(new Date(organization.ends_at));
        const days = RENEWAL_DAYS.find((value) => addDays(today, value) === ends);
        if (!days) continue;
        const directors = (await Organization.members(env.DB, organization.id)).filter((row) => row.role === 'director').map((row) => row.user_id);
        sent += await send(env, directors, (user) => notice(env, { key: `team_renewal:${organization.id}:${user}:${ends}:${days}`, user, ...say.teamRenewal({ id: organization.id, organization: organization.name, ends, pilot: organization.plan === 'pilot', charge: renews ? `$${PLANS[paid.plan][paid.every] / 100} USD` : '' }) }));
    }
    return sent;
}
