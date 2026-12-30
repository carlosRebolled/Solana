// La suscripción de una organización con PayPal (simulado aquí), los pagos anotados a mano, sus recibos y el aviso antes de renovar.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { announceRenewals } from '../../src/services/PilotService.js';
import { reviewSubscriptions, subscriptionEvent, syncSubscription } from '../../src/services/SubscriptionService.js';
import { addDays } from '../../../site/js/coursework-rules.js';
import { schoolToday } from '../../src/lib/courseSale.js';
import { api, inbox, one, school } from '../support/coursework.mjs';
import { seed } from '../support/fakes.mjs';

const PANEL = '/api/admin/organizations';
const today = schoolToday();
const noon = (day) => `${day}T18:00:00Z`;
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

async function camp({ keys = true, ...extra } = {}) {
    const env = await school();
    if (keys) Object.assign(env, { PAYPAL_CLIENT_ID: 'prueba', PAYPAL_SECRET: 'prueba', PAYPAL_ENV: 'sandbox' });
    await seed(env, { users: ['dora', 'luz'].map((id) => ({ id, name: id })) });
    const call = (who, method, path, body) => api(env, who, method, path, body);
    const { id } = await call('jefa', 'POST', PANEL, { name: 'Roble', plan: 'pilot', seats: 8, contact: '', notes: '', courses: ['campo'], ...extra });
    const { invited: [{ link }] } = await call('jefa', 'POST', `${PANEL}/${id}/directors`, { email: 'dora@example.test' });
    await call('dora', 'POST', '/api/me/organizations', { token: link.split('#organization/')[1], accept: true });
    const path = `/api/me/organizations/${id}`;
    const seen = async () => (await call('dora', 'GET', path)).organization;
    await call('luz', 'POST', '/api/me/organizations', { token: (await seen()).link.split('#organization/')[1], accept: true });
    return { env, call, id, path, seen, subscribe: (body = { plan: 'essential', every: 'quarter' }) => call('dora', 'POST', `${path}/subscription`, body) };
}

/** PayPal de mentira: `state` es lo que PayPal sabe de cada suscripción. */
function fakePaypal() {
    const state = { calls: [], subscriptions: {}, down: false };
    globalThis.fetch = async (url, init) => {
        const { pathname } = new URL(url);
        const body = init.body?.startsWith?.('{') ? JSON.parse(init.body) : null;
        if (state.down) throw new Error('sin conexión');
        if (pathname.endsWith('/oauth2/token')) return Response.json({ access_token: 'x' });
        state.calls.push({ method: init.method, pathname, body });
        if (pathname === '/v1/catalogs/products') return Response.json({ id: 'PROD-1' }, { status: 201 });
        if (pathname === '/v1/billing/plans') return Response.json({ id: `P-${state.calls.length}` }, { status: 201 });
        if (pathname === '/v1/billing/subscriptions') {
            const id = `I-${Object.keys(state.subscriptions).length + 1}`;
            state.subscriptions[id] = { status: 'APPROVAL_PENDING', next: null, missed: 0, sales: [] };
            return Response.json({ id, links: [{ rel: 'approve', href: `https://www.sandbox.paypal.com/approve/${id}` }] }, { status: 201 });
        }
        const [, id, part] = pathname.match(/^\/v1\/billing\/subscriptions\/([^/]+)(?:\/(\w+))?$/) ?? [];
        const row = state.subscriptions[id];
        if (!row) throw new Error(`Llamada inesperada: ${pathname}`);
        if (part === 'cancel') { row.status = 'CANCELLED'; row.next = null; return new Response(null, { status: 204 }); }
        if (part === 'transactions') return Response.json({ transactions: row.sales.map((sale) => ({ id: sale.id, status: 'COMPLETED', time: noon(sale.day), amount_with_breakdown: { gross_amount: { value: sale.value, currency_code: 'USD' } } })) });
        return Response.json({ id, status: row.status, billing_info: { failed_payments_count: row.missed, ...(row.next ? { next_billing_time: noon(row.next) } : {}) } });
    };
    return state;
}
const approve = (state, id = 'I-1', next = addDays(today, 91)) => Object.assign(state.subscriptions[id], { status: 'ACTIVE', next, sales: [{ id: 'VENTA-1', day: today, value: '147.00' }] });
const payments = async (env) => (await env.DB.prepare('SELECT * FROM organization_payments ORDER BY paid_on').all()).results;

test('suscribirse: nada cambia hasta que PayPal cobra; después quedan el plan, los asientos, la fecha y un solo recibo', async () => {
    const state = fakePaypal();
    const { env, call, path, seen, subscribe } = await camp();
    assert.match((await subscribe()).approve, /sandbox\.paypal\.com/);
    const plan = state.calls.find((entry) => entry.pathname === '/v1/billing/plans').body;
    assert.deepEqual(plan.billing_cycles[0].frequency, { interval_unit: 'MONTH', interval_count: 3 });
    assert.equal(plan.billing_cycles[0].pricing_scheme.fixed_price.value, '147.00');
    assert.deepEqual([(await seen()).plan, (await seen()).subscription.current.status], ['pilot', 'pending']);

    approve(state);
    await call('dora', 'PUT', `${path}/subscription`);
    assert.equal((await seen()).subscription.current.status, 'active');
    // El aviso y la tarea diaria releen lo mismo: no repiten el cobro.
    assert.equal(await subscriptionEvent(env, 'PAYMENT.SALE.COMPLETED', { id: 'VENTA-1', billing_agreement_id: 'I-1' }), true);
    await reviewSubscriptions(env);
    const now = await seen();
    assert.deepEqual([now.plan, now.seats, now.subscription.current.status, now.subscription.current.nextOn], ['essential', 10, 'active', addDays(today, 91)]);
    assert.deepEqual(now.payments.map((row) => [row.cents, row.reference, row.paidOn]), [[14700, 'VENTA-1', today]]);
    assert.equal(schoolToday(new Date(now.endsAt)), addDays(today, 105), 'la próxima fecha y 14 días más');
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM organization_events WHERE kind = 'converted'")).n, 1);
    assert.equal((await one(env, 'SELECT monthly_cents AS n FROM organizations')).n, 4900);
});

test('el plan de PayPal se crea una vez por precio, y no se puede tener dos suscripciones', async () => {
    const state = fakePaypal();
    const { subscribe } = await camp();
    await subscribe(); await subscribe();
    assert.equal(state.calls.filter((entry) => entry.pathname === '/v1/billing/plans').length, 1);
    await subscribe({ plan: 'essential', every: 'year' });
    assert.equal(state.calls.filter((entry) => entry.pathname === '/v1/billing/plans').length, 2);
});

test('con una suscripción que cobra no se empieza otra', async () => {
    const state = fakePaypal();
    const { env, subscribe } = await camp();
    await subscribe(); approve(state); await syncSubscription(env, 'I-1');
    assert.equal((await subscribe()).status, 409);
});

test('un cobro que no pasa: 14 días de aviso, un solo aviso a quien dirige, y se arregla cuando PayPal cobra', async () => {
    const state = fakePaypal();
    const { env, seen, subscribe } = await camp();
    await subscribe(); approve(state); await syncSubscription(env, 'I-1');
    state.subscriptions['I-1'].missed = 1;
    await syncSubscription(env, 'I-1'); await reviewSubscriptions(env);
    let now = await seen();
    assert.equal(now.subscription.current.status, 'failed');
    assert.equal(schoolToday(new Date(now.endsAt)), addDays(now.subscription.current.pausesOn, 0));
    assert.equal((await inbox(env, 'dora')).filter((row) => /no pudo cobrar/.test(row.title_es)).length, 1);
    assert.equal((await inbox(env, 'luz')).filter((row) => /no pudo cobrar/.test(row.title_es)).length, 0, 'el equipo no ve temas de pago');
    Object.assign(state.subscriptions['I-1'], { missed: 0, next: addDays(today, 180) });
    state.subscriptions['I-1'].sales.push({ id: 'VENTA-2', day: today, value: '147.00' });
    await syncSubscription(env, 'I-1');
    now = await seen();
    assert.deepEqual([now.subscription.current.status, now.subscription.current.pausesOn, now.payments.length], ['active', null, 2]);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM organization_events WHERE kind = 'renewed'")).n, 1);
});

test('cancelar: PayPal deja de cobrar y el plan sigue abierto hasta lo pagado', async () => {
    const state = fakePaypal();
    const { env, call, path, seen, subscribe } = await camp();
    assert.equal((await call('dora', 'DELETE', `${path}/subscription`)).status, 404);
    await subscribe(); approve(state); await syncSubscription(env, 'I-1');
    await call('dora', 'DELETE', `${path}/subscription`);
    const now = await seen();
    assert.equal(state.subscriptions['I-1'].status, 'CANCELLED');
    assert.equal(now.subscription.current.status, 'cancelled');
    assert.equal(now.open, true);
    const until = new Date(noon(today)); until.setUTCMonth(until.getUTCMonth() + 3);
    assert.equal(schoolToday(new Date(now.endsAt)), until.toISOString().slice(0, 10));
});

test('si PayPal no contesta, nada cambia', async () => {
    const state = fakePaypal();
    const { env, seen, subscribe } = await camp();
    await subscribe(); approve(state); await syncSubscription(env, 'I-1');
    const before = await seen();
    state.down = true;
    await reviewSubscriptions(env);
    assert.deepEqual((await seen()).subscription, before.subscription);
    assert.equal((await seen()).endsAt, before.endsAt);
});

test('quién puede y cuándo: sin claves o en producción sin abrirlas está cerrado; el equipo nunca; el plan debe alcanzar', async () => {
    fakePaypal();
    const closed = await camp({ keys: false });
    assert.equal((await closed.seen()).subscription.open, false);
    assert.equal((await closed.subscribe()).status, 403);
    const { env, call, path, subscribe, seen } = await camp();
    env.APP_ENV = 'production'; env.PAYPAL_ENV = 'live';
    assert.equal((await seen()).subscription.open, false);
    env.ORGANIZATION_SUBSCRIPTIONS = 'true';
    assert.equal((await seen()).subscription.open, true);
    env.APP_ENV = 'development'; env.PAYPAL_ENV = 'sandbox';
    assert.equal((await call('luz', 'POST', `${path}/subscription`, { plan: 'essential', every: 'year' })).status, 403);
    for (const body of [{ plan: 'pilot', every: 'year' }, { plan: 'enterprise', every: 'year' }, { plan: 'essential', every: 'week' }]) assert.equal((await subscribe(body)).status, 400);
});

test('pagos anotados a mano: solo el equipo de ventas; quien dirige ve los vigentes; anular no borra', async () => {
    const { env, call, id, seen } = await camp({ keys: false });
    const pay = (body = {}) => call('jefa', 'POST', `${PANEL}/${id}/payments`, { amount_cents: 23760, method: 'transfer', reference: 'T-9', paid_on: today, period_from: today, period_to: addDays(today, 89), ...body });
    const { id: receipt } = await pay();
    assert.match(receipt, /^SOL-/);
    assert.equal((await pay({ period_to: addDays(today, -1) })).status, 400);
    assert.equal((await pay({ amount_cents: 0 })).status, 400);
    assert.equal((await pay({ paid_on: '' })).status, 400);
    assert.equal((await call('dora', 'POST', `${PANEL}/${id}/payments`, {})).status, 403);
    assert.deepEqual((await seen()).payments.map((row) => [row.id, row.cents, row.method]), [[receipt, 23760, 'transfer']]);
    await call('jefa', 'DELETE', `${PANEL}/${id}/payments/${receipt}`);
    assert.equal((await call('jefa', 'DELETE', `${PANEL}/${id}/payments/${receipt}`)).status, 404);
    assert.deepEqual((await seen()).payments, []);
    assert.equal((await payments(env)).length, 1);
    assert.equal((await call('jefa', 'GET', `${PANEL}/${id}/pilot`)).pilot.payments[0].voided, true);
});

test('aviso de renovación: 30 y 7 días antes, una vez, solo a quien dirige; con suscripción dice cuánto se cobra', async () => {
    const state = fakePaypal();
    const { env, subscribe } = await camp({ ends_at: `${addDays(today, 30)}T23:59:59-06:00` });
    const notes = async (who) => (await inbox(env, who)).filter((row) => /por terminar|se renueva pronto/.test(row.title_es));
    assert.equal(await announceRenewals(env), 1);
    await announceRenewals(env);
    assert.equal((await notes('dora')).length, 1);
    assert.match((await notes('dora'))[0].body_es, /No se cobra solo/);
    assert.equal((await notes('luz')).length, 0);
    assert.equal(await announceRenewals(env, addDays(today, 10)), 0);
    await subscribe(); approve(state, 'I-1', addDays(today, 7)); await syncSubscription(env, 'I-1');
    await announceRenewals(env);
    assert.match((await notes('dora')).map((row) => row.body_es).join(' '), /PayPal cobrará \$147 USD/);
});
