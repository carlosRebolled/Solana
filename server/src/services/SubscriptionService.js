// La suscripción de una organización con PayPal: empezar, ponerse al día con lo que PayPal dice y cancelar. PayPal es la fuente: el aviso
// (webhook), la tarea diaria y la vuelta de PayPal hacen lo mismo, releer la suscripción, así que repetirse no cambia nada.
import { conflict, forbidden, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { schoolToday } from '../lib/courseSale.js';
import { paypalEnabled, paypalEnvironment } from '../lib/paypal.js';
import * as paypal from '../lib/paypalSubscriptions.js';
import { environmentOf } from '../config/environment.js';
import { addDays } from '../../../site/js/coursework-rules.js';
import { PLANS } from '../../../site/js/organization-plans.js';
import { Organization } from '../models/Organization.js';
import { OrganizationPilot } from '../models/OrganizationPilot.js';
import { OrganizationSubscription } from '../models/OrganizationSubscription.js';
import { send } from './TeamLifeService.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';

export const GRACE_DAYS = 14; // lo que siguen abiertas las clases después de un cobro que no pasó
export const subscriptionsOpen = (env) => environmentOf(env).organizationSubscriptions && paypalEnabled(env);
const charging = (row) => ['active', 'failed'].includes(row?.status);

export async function subscriptionOf(env, id) {
    const row = await OrganizationSubscription.current(env.DB, id);
    return { open: subscriptionsOpen(env), test: paypalEnvironment(env) === 'sandbox', current: row && { plan: row.plan, every: row.every, status: row.status, nextOn: row.next_on, pausesOn: row.failed_at ? addDays(row.failed_at.slice(0, 10), GRACE_DAYS) : null } };
}

/** Prepara la suscripción en PayPal y devuelve la página donde se aprueba. Nada cambia en el plan hasta que PayPal la confirma. */
export async function startSubscription(env, { organization, by, plan, every, origin }) {
    if (!subscriptionsOpen(env)) throw forbidden('Las suscripciones todavía no están abiertas. Escríbenos por el chat.');
    if (charging(await OrganizationSubscription.current(env.DB, organization.id))) throw conflict('Esta organización ya tiene una suscripción. Cancélala antes de empezar otra.');
    const { [every]: cents, seats, en: name } = PLANS[plan];
    const used = (await Organization.members(env.DB, organization.id)).filter((row) => row.seat).length;
    if (used > seats) throw conflict('Tu equipo tiene más personas que ese plan. Elige uno más grande o saca a quien ya no esté.', { field: 'plan' });
    const key = { environment: paypalEnvironment(env), plan, every, cents };
    let planId = await OrganizationSubscription.planId(env.DB, key);
    if (!planId) {
        await OrganizationSubscription.keepPlan(env.DB, { ...key, id: await paypal.createPlan(env, { plan, name, every, cents }) });
        planId = await OrganizationSubscription.planId(env.DB, key);
    }
    const { id, approve } = await paypal.createSubscription(env, { planId, organizationId: organization.id, requestId: newId(), returnUrl: `${origin}/campus.html#organization` });
    await OrganizationSubscription.create(env.DB, { id, organizationId: organization.id, plan, every, by: by.id, at: new Date().toISOString() });
    return { approve };
}

const STATUS = { ACTIVE: 'active', SUSPENDED: 'failed', CANCELLED: 'cancelled', EXPIRED: 'cancelled' };

/** Lee la suscripción en PayPal y deja igual lo de aquí: cobros con su recibo, plan, asientos y hasta cuándo está abierta. */
export async function syncSubscription(env, id, now = new Date()) {
    const row = await OrganizationSubscription.find(env.DB, id);
    const organization = row && await Organization.find(env.DB, row.organization_id);
    if (!organization) return null;
    const remote = await paypal.readSubscription(env, id);
    const missed = Number(remote.billing_info?.failed_payments_count ?? 0) > 0;
    let status = STATUS[remote.status] ?? 'pending';
    if (status === 'active' && missed) status = 'failed';
    if (status === 'pending') return status;
    const charges = await paypal.readCharges(env, id, new Date(new Date(row.created_at) - 864e5).toISOString(), now.toISOString());
    const step = row.every === 'year' ? 12 : 3;
    const after = (day) => { const date = new Date(`${day}T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + step); return date.toISOString().slice(0, 10); };
    const last = charges.map((charge) => schoolToday(new Date(charge.at))).sort().at(-1);
    // Hasta cuándo está pagado: el próximo cobro que dice PayPal o, si ya no habrá otro, lo que cubre el último.
    const paidTo = status === 'active' && remote.billing_info?.next_billing_time ? schoolToday(new Date(remote.billing_info.next_billing_time)) : last ? after(last) : null;
    const failedAt = status === 'failed' ? row.failed_at ?? now.toISOString() : null;
    const { seats } = PLANS[row.plan];
    const at = now.toISOString();
    const batch = [OrganizationSubscription.setStatement(env.DB, id, { status, nextOn: paidTo, failedAt }),
        ...charges.map((charge) => { const paidOn = schoolToday(new Date(charge.at)); return OrganizationSubscription.chargeStatement(env.DB, { id: `SOL-${charge.id}`, organizationId: organization.id, plan: row.plan, seats, cents: charge.cents, reference: charge.id, paidOn, from: paidOn, to: addDays(after(paidOn), -1), at }); })];
    // El plan cambia solo si hay un cobro de verdad.
    if (last) {
        const until = status === 'failed' ? addDays(failedAt.slice(0, 10), GRACE_DAYS) : status === 'active' ? addDays(paidTo, GRACE_DAYS) : paidTo;
        batch.push(OrganizationSubscription.planStatement(env.DB, organization.id, { plan: row.plan, seats: Math.max(seats, organization.plan === row.plan ? organization.seats : 0), monthly: Math.round(PLANS[row.plan][row.every] / step), endsAt: `${until}T23:59:59-06:00` }));
        const known = new Set((await OrganizationPilot.payments(env.DB, organization.id)).map((payment) => payment.reference));
        const kind = organization.plan === 'pilot' ? 'converted' : known.size && charges.some((charge) => !known.has(charge.id)) ? 'renewed' : null;
        if (kind) batch.push(OrganizationPilot.eventStatement(env.DB, organization.id, kind, row.plan, at));
    }
    await env.DB.batch(batch);
    if (status === 'failed' && !row.failed_at) {
        const directors = (await Organization.members(env.DB, organization.id)).filter((member) => member.role === 'director').map((member) => member.user_id);
        await send(env, directors, (user) => notice(env, { key: `team_charge:${id}:${user}:${at.slice(0, 10)}`, user, ...say.teamChargeFailed({ id: organization.id, organization: organization.name, until: addDays(at.slice(0, 10), GRACE_DAYS) }) }));
    }
    return status;
}

/** Cancelar no devuelve dinero: el plan sigue abierto hasta la fecha ya pagada y no se cobra más. */
export async function stopSubscription(env, organizationId) {
    const row = await OrganizationSubscription.current(env.DB, organizationId);
    if (!charging(row)) throw notFound('No hay una suscripción para cancelar.');
    await paypal.cancelSubscription(env, row.id);
    await syncSubscription(env, row.id);
}
/** Al volver de PayPal: la última suscripción, si todavía no se sabía que se aprobó. */
export async function refreshSubscription(env, organizationId) {
    const row = await OrganizationSubscription.current(env.DB, organizationId);
    return { status: row?.status === 'pending' ? await syncSubscription(env, row.id) : row?.status ?? null };
}
/** Un aviso de PayPal sobre una suscripción; dice si era de aquí. */
export async function subscriptionEvent(env, type, resource) {
    const id = type.startsWith('BILLING.SUBSCRIPTION.') ? resource.id : type.startsWith('PAYMENT.SALE.') ? resource.billing_agreement_id : null;
    if (!id) return false;
    await syncSubscription(env, id);
    return true;
}
/** Cada día, por si un aviso de PayPal no llegó. Si PayPal no contesta por una, sigue con las demás. */
export async function reviewSubscriptions(env) {
    if (!paypalEnabled(env)) return;
    for (const row of await OrganizationSubscription.open(env.DB)) await syncSubscription(env, row.id).catch((error) => console.error('Suscripción de PayPal', row.id, error.message));
}
