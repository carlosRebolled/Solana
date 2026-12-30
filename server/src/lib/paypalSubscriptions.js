// Suscripciones de PayPal (Billing v1) para los planes de organizaciones. Las llamadas y sus errores son los de paypal.js.
import { call, paypalEnvironment } from './paypal.js';

const money = (cents) => ({ value: (cents / 100).toFixed(2), currency_code: 'USD' });
const path = (id) => `/v1/billing/subscriptions/${encodeURIComponent(id)}`;

/** Crea en PayPal el producto y el plan de un precio. Las claves de la petición evitan crearlos dos veces si se repite. */
export async function createPlan(env, { plan, name, every, cents }) {
    const key = `solara-${paypalEnvironment(env)}-${plan}-${every}-${cents}`;
    const product = await call(env, '/v1/catalogs/products', { requestId: `${key}-producto`, body: { name: `Solara ${name}`, type: 'SERVICE', category: 'EDUCATIONAL_AND_TEXTBOOKS' } });
    const { id } = await call(env, '/v1/billing/plans', { requestId: key, body: {
        product_id: product.id, name: `Solara ${name}`, status: 'ACTIVE',
        billing_cycles: [{ frequency: every === 'year' ? { interval_unit: 'YEAR', interval_count: 1 } : { interval_unit: 'MONTH', interval_count: 3 }, tenure_type: 'REGULAR', sequence: 1, total_cycles: 0, pricing_scheme: { fixed_price: money(cents) } }],
        // PayPal insiste con un cobro fallido; Solara decide aparte cuándo se pausan las clases.
        payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 3 }
    } });
    return id;
}
export async function createSubscription(env, { planId, organizationId, requestId, returnUrl }) {
    const data = await call(env, '/v1/billing/subscriptions', { requestId, body: { plan_id: planId, custom_id: organizationId, application_context: { brand_name: 'Solara', shipping_preference: 'NO_SHIPPING', user_action: 'SUBSCRIBE_NOW', return_url: returnUrl, cancel_url: returnUrl } } });
    return { id: data.id, approve: data.links?.find((link) => link.rel === 'approve')?.href ?? null };
}
export const readSubscription = (env, id) => call(env, path(id), { method: 'GET' });
export async function readCharges(env, id, from, to) {
    const data = await call(env, `${path(id)}/transactions?start_time=${encodeURIComponent(from)}&end_time=${encodeURIComponent(to)}`, { method: 'GET' });
    return (data.transactions ?? []).filter((row) => row.status === 'COMPLETED').map((row) => ({ id: row.id, at: row.time, cents: Math.round(Number(row.amount_with_breakdown?.gross_amount?.value) * 100) })).filter((row) => row.cents > 0);
}
export const cancelSubscription = (env, id) => call(env, `${path(id)}/cancel`, { body: { reason: 'Cancelada desde el campus' }, empty: true });
