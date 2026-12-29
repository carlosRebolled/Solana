// Pagos con PayPal: lo que pasa cuando algo no sale a la primera (fallos a la mitad, cobros en
// revisión, pestañas repetidas, reembolsos parciales). PayPal es falso: no sale nada a internet.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { fulfillOrder, refundFromPanel, purchasesFor } from '../../src/services/OrderService.js';
import { startCheckout, captureCheckout, cancelCheckout, handlePaypalEvent } from '../../src/services/CheckoutService.js';
import { dailyCleanup } from '../../src/services/AdminService.js';
import { orderId } from '../../src/lib/crypto.js';
import { Credit } from '../../src/models/Credit.js';
import { Order } from '../../src/models/Order.js';
import { TERMS_VERSION } from '../../src/config/legal.js';

const PAYPAL = { PAYPAL_CLIENT_ID: 'cliente-de-prueba', PAYPAL_SECRET: 'secreto-de-prueba' };
const ana = { id: 'ana' };
const buyer = { name: 'Ana', email: 'ana@example.test', country: 'CR' };
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const order = (env, id) => Order.find(env.DB, id);
const hasAccess = async (env, course, user = 'ana') => Boolean(await one(env, 'SELECT 1 AS ok FROM enrollments WHERE user_id = ? AND course_id = ?', user, course));
const usd = (value) => ({ value, currency_code: 'USD' });

async function shop(vars) {
    const env = createEnv(vars);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: ['campo', 'aves', 'rios'].map((id) => ({ id, topic: 'campo', price_cents: 3900 })),
        users: [{ id: 'ana' }, { id: 'admin', role: 'admin' }]
    });
    return env;
}

// PayPal de mentira: `capture` decide qué responde al confirmar el cobro y `create`, al crear la orden.
const realFetch = globalThis.fetch;
let paypalOrders = 0;
afterEach(() => { globalThis.fetch = realFetch; });
function fakePaypal({ capture = 'COMPLETED', amount = '39.00', create = 200, onCapture, refund = 201 } = {}) {
    const calls = [];
    globalThis.fetch = async (url, init) => {
        const path = new URL(url).pathname;
        calls.push([init.method, path]);
        if (path.endsWith('/oauth2/token')) return Response.json({ access_token: 'x' });
        if (path === '/v2/checkout/orders') return Response.json({ id: `PP-${(paypalOrders += 1)}` }, { status: create });
        if (path.endsWith('/refund')) return Response.json({ id: 'REEMBOLSO-1' }, { status: refund });
        if (path.endsWith('/capture')) {
            await onCapture?.();
            return Response.json({ status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ id: 'CAP-1', status: capture, amount: usd(amount) }] } }] });
        }
        throw new Error(`Llamada inesperada: ${path}`);
    };
    return calls;
}
const pay = (env, courses = ['campo'], extra = {}) => startCheckout(env, ana, { method: 'paypal', buyer, courses, ...extra });
const refundEvent = (type, value, total = value) => ({
    event_type: type,
    resource: { id: 'R-1', amount: usd(value), seller_payable_breakdown: { total_refunded_amount: usd(total) }, links: [{ rel: 'up', href: 'https://api-m.paypal.com/v2/payments/captures/CAP-1' }] }
});

// PayPal con memoria: cobra cada orden una sola vez, lleva la cuenta de lo cobrado y puede perder sus respuestas.
// `lose` dice cuántas y `how`, de qué manera: sin red, con un 503 o con la respuesta cortada.
// Con `down`, PayPal ni siquiera da el permiso (el paso anterior a cada operación).
function paypalWithMemory({ status = 'COMPLETED', lose = 0, how = 'red', reject = null } = {}) {
    const paypal = { status, lose, how, reject, keys: [], down: false, onCapture: null, orders: new Map(), refunds: [], charged: () => [...paypal.orders.values()].reduce((sum, entry) => sum + (entry.capture ? Number(entry.amount.value) : 0), 0) };
    const answer = (entry) => ({ status: entry.capture ? 'COMPLETED' : 'APPROVED', purchase_units: [entry.capture ? { payments: { captures: [entry.capture] } } : {}] });
    globalThis.fetch = async (url, init) => {
        const path = new URL(url).pathname;
        const entry = paypal.orders.get(path.split('/')[4]);
        if (paypal.down) throw new TypeError('fetch failed');
        if (path.endsWith('/oauth2/token')) return Response.json({ access_token: 'x' });
        if (path === '/v2/checkout/orders') {
            const id = `PP-${(paypalOrders += 1)}`;
            paypal.orders.set(id, { amount: usd(JSON.parse(init.body).purchase_units[0].amount.value) });
            return Response.json({ id });
        }
        if (path.endsWith('/refund')) {
            paypal.refunds.push(JSON.parse(init.body));
            if (paypal.lose > 0) { paypal.lose -= 1; throw new TypeError('fetch failed'); }
            return Response.json({ id: 'REEMBOLSO-1' });
        }
        if (init.method === 'GET') return Response.json(answer(entry));
        paypal.keys.push(init.headers['PayPal-Request-Id']);
        await paypal.onCapture?.();
        if (paypal.reject) return Response.json({ details: [{ issue: paypal.reject }] }, { status: 422 });
        entry.capture ??= { id: `CAP-${paypal.orders.size}`, status: paypal.status, amount: entry.amount };
        if (paypal.lose > 0) {
            paypal.lose -= 1;
            if (paypal.how === 'red') throw new TypeError('fetch failed');
            return paypal.how === '503' ? new Response('', { status: 503 }) : new Response('{"status":"COMP', { status: 201 });
        }
        return Response.json(answer(entry));
    };
    return paypal;
}
const captureNotice = (type, id, capture = 'CAP-1', value = '39.00') => ({ event_type: `PAYMENT.CAPTURE.${type}`, resource: { id: capture, custom_id: id, amount: usd(value) } });
const later = (env) => env.DB.prepare("UPDATE orders SET capturing_at = '2026-01-01T00:00:00.000Z' WHERE capturing_at IS NOT NULL").run();

test('dos pestañas no cobran el mismo curso dos veces, confirmen a la vez, con un cobro en revisión o con otro en marcha', async () => {
    for (const status of ['COMPLETED', 'PENDING']) {
        const env = await shop({ ...PAYPAL });
        const paypal = paypalWithMemory({ status });
        // Con carritos distintos cada pestaña tiene su pedido; vale el último que se abrió.
        const tabs = [await pay(env), await pay(env, ['campo', 'aves'])].map((tab) => tab.order);
        assert.equal(new Set(tabs).size, 2);
        const results = await Promise.allSettled(tabs.map(async (id) => captureCheckout(env, await order(env, id))));
        assert.deepEqual([paypal.charged(), results.map((result) => result.reason?.status ?? 'cobrado')], [78, [409, 'cobrado']], status);
        assert.equal(await hasAccess(env, 'campo'), status === 'COMPLETED');
        // Con el mismo carrito, las dos comparten el pedido y la orden de PayPal: confirmar en ambas cobra una vez.
        const twins = await shop({ ...PAYPAL });
        const shared = paypalWithMemory({ status });
        const [first, second] = await Promise.all([pay(twins), pay(twins)]);
        assert.deepEqual([first.order, first.paypalOrderId], [second.order, second.paypalOrderId]);
        const answers = await Promise.all([1, 2].map(async () => captureCheckout(twins, await order(twins, first.order))));
        assert.deepEqual([shared.charged(), new Set(answers.map((answer) => answer.status)).size], [39, 1], status);
        assert.deepEqual([(await one(twins, 'SELECT COUNT(*) AS n FROM enrollments')).n, (await one(twins, 'SELECT COUNT(*) AS n FROM orders')).n], [status === 'COMPLETED' ? 1 : 0, 1], status);
    }
    // La segunda pestaña empieza y confirma mientras PayPal todavía cobra la primera.
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory();
    const { order: id } = await pay(env);
    let second = null;
    paypal.onCapture = async () => { second ??= await pay(env).catch((error) => error); };
    assert.equal((await captureCheckout(env, await order(env, id))).status, 'paid');
    assert.deepEqual([second.status, paypal.charged()], [409, 39]);
    assert.match(second.message, /se está confirmando con PayPal/);
});

test('si otro intento termina de cobrar mientras se revisa, se dice que está pagado y no que no hubo cobro', async () => {
    // Pagado entre la lectura del pedido y el cobro.
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory();
    const { order: id } = await pay(env);
    const old = await order(env, id);
    await captureCheckout(env, old);
    assert.deepEqual([await captureCheckout(env, old), paypal.charged()], [{ order: id, status: 'paid' }, 39]);

    // Pagado mientras PayPal contestaba que todavía no tenía el cobro.
    const other = await shop({ ...PAYPAL });
    const slow = paypalWithMemory();
    const { order: second } = await pay(other);
    let release;
    slow.onCapture = () => new Promise((resolve) => { release = resolve; });
    const first = captureCheckout(other, await order(other, second));
    while (!release) await new Promise((resolve) => { setTimeout(resolve, 5); });
    await later(other);
    const check = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        const response = await check(url, init);
        if (init?.method === 'GET') { release(); await first; }
        return response;
    };
    assert.deepEqual([(await captureCheckout(other, await order(other, second))).status, (await first).status, slow.charged()], ['paid', 'paid', 39]);
    assert.equal(await hasAccess(other, 'campo'), true);
});

test('si el banco rechaza la tarjeta, el pedido sigue abierto y con otra tarjeta se cobra una sola vez', async () => {
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory({ reject: 'INSTRUMENT_DECLINED' });
    const { order: id } = await pay(env);
    await assert.rejects(async () => captureCheckout(env, await order(env, id)), (error) => error.status === 402 && error.code === 'card_declined');
    const waiting = await order(env, id);
    assert.deepEqual([waiting.status, waiting.capturing_at, paypal.charged(), await hasAccess(env, 'campo')], ['pending', null, 0, false]);
    paypal.reject = null;
    paypal.lose = 1;
    assert.equal((await captureCheckout(env, await order(env, id))).status, 'paid');
    assert.deepEqual([paypal.charged(), await hasAccess(env, 'campo')], [39, true]);
    const [declined, first, again] = paypal.keys;
    assert.notEqual(first, declined, 'otra tarjeta lleva otra clave, para que PayPal no repita el rechazo');
    assert.equal(again, first, 'si solo se perdió la respuesta, la clave es la misma');
});

test('cancelar mientras PayPal cobra no suelta los créditos para otro pedido', async () => {
    const env = await shop({ ...PAYPAL });
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('rewards', '{\"maxPercent\":100}')").run();
    await Credit.addStatement(env.DB, { userId: 'ana', amount: 1900, reason: 'admin', reference: 'x' }).run();
    const paypal = paypalWithMemory();
    const first = await pay(env, ['campo'], { useCredits: true });
    let second = null;
    paypal.onCapture = async () => {
        if (second) return;
        await cancelCheckout(env, await order(env, first.order));
        second = await pay(env, ['aves'], { useCredits: true });
    };
    assert.equal((await captureCheckout(env, await order(env, first.order))).status, 'paid');
    assert.deepEqual([first.credits, second.credits], [1900, 0]);
    assert.ok((await Credit.balance(env.DB, 'ana')) >= 0);
});

test('si se pierde la respuesta de PayPal se le pregunta otra vez, sin cobrar de nuevo', async () => {
    for (const how of ['red', '503', 'cortada']) {
        const env = await shop({ ...PAYPAL });
        const paypal = paypalWithMemory({ lose: 1, how });
        const { order: id } = await pay(env);
        assert.equal((await captureCheckout(env, await order(env, id))).status, 'paid', how);
        assert.equal(paypal.charged(), 39);
    }
});

test('sin respuesta de PayPal no se puede pagar otra vez hasta saber cómo quedó el cobro', async () => {
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory({ lose: 9 });
    const { order: id } = await pay(env);
    await assert.rejects(captureCheckout(env, await order(env, id)), { status: 502, code: 'payment_unconfirmed' });
    assert.match((await order(env, id)).note, /no se sabe si el cobro se hizo/);
    await assert.rejects(pay(env), { status: 409, message: /se está confirmando/ });
    // Más tarde vuelve a intentarlo: PayPal dice que sí se cobró, así que recibe el curso y no paga de nuevo.
    await later(env);
    await assert.rejects(pay(env), { status: 409, message: /Ya tienes acceso/ });
    assert.deepEqual([(await order(env, id)).status, paypal.charged(), await hasAccess(env, 'campo')], ['paid', 39, true]);
    assert.match((await order(env, id)).note, /PayPal confirmó el cobro\.$/);
});

test('si PayPal cobra y se cae, el pedido no lo olvida: no se cobra otra vez y «Revisar mi pago» entrega el curso', async () => {
    // Se cae justo al cobrar (el segundo intento ya no consigue permiso) o después, al tocar «Revisar mi pago».
    for (const moment of ['al cobrar', 'al revisar']) {
        const env = await shop({ ...PAYPAL });
        const paypal = paypalWithMemory({ lose: moment === 'al cobrar' ? 1 : 2 });
        if (moment === 'al cobrar') paypal.onCapture = () => { paypal.down = true; };
        const { order: id } = await pay(env);
        const capture = async () => captureCheckout(env, await order(env, id));
        await assert.rejects(capture(), { status: 502, code: 'payment_unconfirmed' }, moment);
        paypal.down = true;
        await assert.rejects(capture(), { status: 502, code: 'payment_unconfirmed' }, `${moment}: sigue sin saberse`);
        assert.ok((await order(env, id)).capturing_at, moment);
        // Desde otro dispositivo tampoco se puede pagar otra vez, aunque PayPal ya funcione.
        paypal.down = false;
        paypal.onCapture = null;
        await assert.rejects(pay(env), { status: 409, message: /se está confirmando/ }, moment);
        assert.equal((await capture()).status, 'paid', moment);
        assert.deepEqual([paypal.charged(), await hasAccess(env, 'campo')], [39, true], moment);
    }
});

test('un cobro sin respuesta que sí se hizo se entrega aunque después se acabe el cupón o el curso salga de la venta', async () => {
    const changes = {
        cupón: "UPDATE coupons SET used = 1 WHERE code = 'UNO'",
        venta: "UPDATE courses SET status = 'archived' WHERE id = 'campo'"
    };
    for (const [change, sql] of Object.entries(changes)) {
        const env = await shop({ ...PAYPAL });
        await env.DB.prepare("INSERT INTO coupons (code, kind, value, max_uses) VALUES ('UNO', 'amount', 900, 1)").run();
        const paypal = paypalWithMemory({ lose: 2 });
        const { order: id } = await pay(env, ['campo'], { coupon: 'UNO' });
        await assert.rejects(captureCheckout(env, await order(env, id)), { code: 'payment_unconfirmed' }, change);
        await env.DB.prepare(sql).run();
        assert.equal((await captureCheckout(env, await order(env, id))).status, 'paid', change);
        assert.deepEqual([paypal.charged(), await hasAccess(env, 'campo')], [30, true], change);
    }
    // Si PayPal contesta que no se cobró, sí se cancela y se avisa.
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory();
    const { order: id } = await pay(env);
    await Order.claimCapture(env.DB, id);
    await env.DB.prepare(changes.venta).run();
    await assert.rejects(captureCheckout(env, await order(env, id)), { status: 409, message: /ya no está a la venta. No se hizo ningún cobro/ });
    assert.deepEqual([paypal.charged(), (await order(env, id)).status], [0, 'cancelled']);
});

test('si PayPal nunca llegó a cobrar, se puede volver a pagar', async () => {
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory();
    const { order: id } = await pay(env);
    // El Worker se detuvo después de anotar el cobro y antes de pedirlo.
    await Order.claimCapture(env.DB, id);
    await later(env);
    const { order: again } = await pay(env);
    assert.equal((await order(env, id)).status, 'cancelled');
    assert.equal((await captureCheckout(env, await order(env, again))).status, 'paid');
    assert.equal(paypal.charged(), 39);
});

test('un «no» de PayPal deja volver a intentarlo enseguida; una orden ya cobrada se entrega', async () => {
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory({ reject: 'ORDER_NOT_APPROVED' });
    const { order: id } = await pay(env);
    await assert.rejects(captureCheckout(env, await order(env, id)), { status: 502, code: 'paypal_error' });
    assert.equal((await order(env, id)).capturing_at, null);
    const { order: again } = await pay(env);
    // El primer intento cobró, pero no se supo; al repetir, PayPal contesta que esa orden ya estaba cobrada.
    const entry = [...paypal.orders.values()].at(-1);
    entry.capture = { id: 'CAP-9', status: 'COMPLETED', amount: entry.amount };
    paypal.reject = 'ORDER_ALREADY_CAPTURED';
    assert.equal((await captureCheckout(env, await order(env, again))).status, 'paid');
    assert.equal((await order(env, again)).provider_capture_id, 'CAP-9');
});

test('la limpieza diaria le pregunta a PayPal por los cobros que siguen sin respuesta', async () => {
    const cases = [['COMPLETED', 'paid'], ['DECLINED', 'failed'], ['REFUNDED', 'refunded'], ['PENDING', 'pending'], [null, 'cancelled'], ['PARTIALLY_REFUNDED', 'paid']];
    for (const [answer, expected] of cases) {
        const env = await shop({ ...PAYPAL });
        const paypal = paypalWithMemory({ status: 'PENDING' });
        const { order: id } = await pay(env);
        if (answer) await captureCheckout(env, await order(env, id));
        else await Order.claimCapture(env.DB, id);
        await dailyCleanup(env);
        assert.equal((await order(env, id)).status, 'pending', 'el mismo día no se toca');
        await env.DB.prepare("UPDATE orders SET created_at = '2026-01-01T00:00:00Z'").run();
        const [entry] = paypal.orders.values();
        if (answer) entry.capture.status = answer;
        await dailyCleanup(env);
        assert.deepEqual([(await order(env, id)).status, await hasAccess(env, 'campo')], [expected, expected === 'paid'], String(answer));
    }
});

test('un cobro devuelto antes de dar el acceso queda cerrado, suelta los créditos y un aviso atrasado no lo entrega', async () => {
    for (const type of ['REFUNDED', 'REVERSED']) {
        const env = await shop({ ...PAYPAL });
        await Credit.addStatement(env.DB, { userId: 'ana', amount: 500, reason: 'admin', reference: 'x' }).run();
        const paypal = paypalWithMemory({ status: 'PENDING' });
        const { order: id, total } = await pay(env, ['campo'], { useCredits: true });
        await captureCheckout(env, await order(env, id));
        assert.equal(await Credit.balance(env.DB, 'ana'), 0);
        await handlePaypalEvent(env, refundEvent(`PAYMENT.CAPTURE.${type}`, total.toFixed(2)));
        await handlePaypalEvent(env, captureNotice('COMPLETED', id, 'CAP-1', total.toFixed(2)));
        assert.deepEqual([(await order(env, id)).status, await hasAccess(env, 'campo'), await Credit.balance(env.DB, 'ana')], ['refunded', false, 500], type);
        assert.equal((await Order.incomeLines(env.DB, { fromIso: null, beforeIso: null })).length, 0, 'no cuenta como ingreso');
        paypal.status = 'COMPLETED';
        assert.equal((await pay(env)).status, 'pending', 'se puede volver a pagar');
    }
    // El reembolso avisa antes que el cobro: el pedido todavía no tiene el número de cobro de PayPal.
    const env = await shop({ ...PAYPAL });
    paypalWithMemory();
    const { order: id } = await pay(env);
    const early = refundEvent('PAYMENT.CAPTURE.REFUNDED', '39.00');
    early.resource.custom_id = id;
    await handlePaypalEvent(env, early);
    await handlePaypalEvent(env, captureNotice('COMPLETED', id));
    assert.deepEqual([(await order(env, id)).status, await hasAccess(env, 'campo')], ['refunded', false]);
});

test('una devolución parcial durante la revisión queda anotada y el pedido sigue su curso', async () => {
    const env = await shop({ ...PAYPAL });
    paypalWithMemory({ status: 'PENDING' });
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REFUNDED', '10.00', '10.00'));
    assert.equal((await order(env, id)).status, 'pending');
    await handlePaypalEvent(env, captureNotice('COMPLETED', id));
    const { status, note } = await order(env, id);
    assert.equal(status, 'paid');
    assert.deepEqual(note.split('\n').slice(1), ['Reembolso parcial en PayPal: USD 10.00 de USD 39.00.', 'PayPal confirmó el cobro.']);
});

test('no se cobra un curso que dejó de estar a la venta con el pago abierto', async () => {
    for (const status of ['draft', 'coming_soon', 'archived']) {
        const env = await shop({ ...PAYPAL });
        const paypal = paypalWithMemory();
        const { order: id } = await pay(env);
        await env.DB.prepare("UPDATE courses SET status = ? WHERE id = 'campo'").bind(status).run();
        await assert.rejects(captureCheckout(env, await order(env, id)), { status: 409, message: /ya no está a la venta/ });
        assert.deepEqual([paypal.charged(), (await order(env, id)).status], [0, 'cancelled'], status);
    }
});

test('«Reembolsar» pide a PayPal lo que falte y respeta lo decidido aunque se pierda su respuesta', async () => {
    const env = await shop({ ...PAYPAL });
    const paypal = paypalWithMemory();
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    paypal.lose = 1;
    await assert.rejects(refundFromPanel(env, id, { recordOnly: false, revoke: false, note: 'Cortesía' }), { status: 502 });
    assert.deepEqual(paypal.refunds, [{}], 'sin monto: PayPal devuelve el resto');
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REFUNDED', '39.00'));
    const { status, note } = await order(env, id);
    assert.deepEqual([status, note, await hasAccess(env, 'campo')], ['refunded', 'Cortesía', true]);

    // Se repite con PayPal caído: tampoco se sabe si el primer intento devolvió el dinero, así que vale lo decidido.
    const { order: second } = await pay(env, ['aves']);
    await captureCheckout(env, await order(env, second));
    paypal.lose = 1;
    const refund = () => refundFromPanel(env, second, { recordOnly: false, revoke: false });
    await assert.rejects(refund(), { status: 502 });
    paypal.down = true;
    await assert.rejects(refund(), { status: 502 });
    await handlePaypalEvent(env, { ...refundEvent('PAYMENT.CAPTURE.REFUNDED', '39.00'), resource: { ...refundEvent('PAYMENT.CAPTURE.REFUNDED', '39.00').resource, links: [], custom_id: second } });
    assert.deepEqual([(await order(env, second)).status, await hasAccess(env, 'aves')], ['refunded', true]);
});

test('si algo falla al entregar, el pedido no queda pagado a medias y se puede volver a intentar', async () => {
    const env = await shop({ ...PAYPAL });
    await env.DB.prepare("INSERT INTO coupons (code, kind, value) VALUES ('DIEZ', 'percent', 10)").run();
    fakePaypal({ amount: '35.10' });
    const { order: id } = await pay(env, ['campo'], { coupon: 'DIEZ' });
    env.DB.sqlite.exec("CREATE TRIGGER falla BEFORE INSERT ON enrollments BEGIN SELECT RAISE(ABORT, 'falla de prueba'); END");
    await assert.rejects(captureCheckout(env, await order(env, id)), /falla de prueba/);
    assert.equal((await order(env, id)).status, 'pending', 'sin acceso, tampoco queda pagado');
    assert.equal((await one(env, "SELECT used FROM coupons WHERE code = 'DIEZ'")).used, 0);
    env.DB.sqlite.exec('DROP TRIGGER falla');
    // El aviso de PayPal que llega después lo entrega completo.
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-1', custom_id: id, amount: usd('35.10') } });
    assert.equal((await order(env, id)).status, 'paid');
    assert.ok(await hasAccess(env, 'campo'));
    assert.equal((await one(env, "SELECT used FROM coupons WHERE code = 'DIEZ'")).used, 1);
});

test('un cobro que PayPal deja en revisión no da acceso ni se cobra dos veces, y se entrega cuando PayPal lo confirma', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal({ capture: 'PENDING' });
    const { order: id } = await pay(env);
    assert.deepEqual(await captureCheckout(env, await order(env, id)), { order: id, status: 'pending', inReview: true });
    assert.equal(await hasAccess(env, 'campo'), false);
    await assert.rejects(pay(env, ['campo', 'aves']), { status: 409 }, 'no se puede pagar otra vez el mismo curso');
    assert.equal((await pay(env, ['aves'])).status, 'pending', 'otros cursos sí');
    // Ni la persona ni la limpieza diaria cancelan un cobro en revisión.
    await env.DB.prepare("UPDATE orders SET created_at = '2020-01-01T00:00:00Z'").run();
    await cancelCheckout(env, await order(env, id));
    await dailyCleanup(env);
    assert.equal((await order(env, id)).status, 'pending');
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-1', custom_id: id, amount: usd('39.00') } });
    assert.equal((await order(env, id)).status, 'paid');
    assert.ok(await hasAccess(env, 'campo'));
});

test('si PayPal rechaza el cobro en revisión, el pedido se cierra y se puede volver a pagar', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal({ capture: 'PENDING' });
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    await handlePaypalEvent(env, { event_type: 'PAYMENT.CAPTURE.DENIED', resource: { id: 'CAP-1', custom_id: id, amount: usd('39.00') } });
    assert.equal((await order(env, id)).status, 'failed');
    assert.equal((await pay(env)).status, 'pending');
});

test('un cobro rechazado o por otro monto no da acceso', async () => {
    const env = await shop({ ...PAYPAL });
    for (const answer of [{ capture: 'DECLINED' }, { amount: '1.00' }]) {
        fakePaypal(answer);
        const { order: id } = await pay(env);
        await assert.rejects(captureCheckout(env, await order(env, id)), { status: 402 });
        assert.equal((await order(env, id)).status, 'failed');
    }
    assert.equal(await hasAccess(env, 'campo'), false);
});

test('si otra pestaña cancela el pedido mientras PayPal cobra, el curso pagado se entrega igual', async () => {
    const env = await shop({ ...PAYPAL });
    let id = null;
    fakePaypal({ onCapture: async () => cancelCheckout(env, await order(env, id)) });
    ({ order: id } = await pay(env));
    assert.deepEqual(await captureCheckout(env, await order(env, id)), { order: id, status: 'paid' });
    assert.ok(await hasAccess(env, 'campo'));
});

test('dos avisos del mismo pago al mismo tiempo cuentan una sola vez el cupón, el acceso y los créditos', async () => {
    const env = await shop({ ...PAYPAL });
    await env.DB.prepare("INSERT INTO coupons (code, kind, value) VALUES ('DIEZ', 'percent', 10)").run();
    fakePaypal();
    const { order: id } = await pay(env, ['campo'], { coupon: 'DIEZ' });
    await Promise.all([1, 2, 3].map(() => fulfillOrder(env, id, { captureId: 'CAP-1' })));
    assert.equal((await one(env, "SELECT used FROM coupons WHERE code = 'DIEZ'")).used, 1);
    assert.equal((await one(env, "SELECT COUNT(*) AS n FROM credit_ledger WHERE reason = 'purchase'")).n, 1);
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM enrollments')).n, 1);
});

test('un reembolso parcial en PayPal queda anotado una vez y no quita el acceso; el completo sí', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal();
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REFUNDED', '10.00'));
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REFUNDED', '10.00')); // PayPal repite sus avisos
    const partial = await order(env, id);
    assert.equal(partial.status, 'paid');
    assert.equal(partial.note, 'Reembolso parcial en PayPal: USD 10.00 de USD 39.00. El acceso sigue activo.');
    assert.ok(await hasAccess(env, 'campo'));
    // Lo devuelto se resta de los ingresos del panel y del Excel, una sola vez.
    const [line] = await Order.incomeLines(env.DB, { fromIso: null, beforeIso: null });
    const [sales, daily] = await Promise.all([Order.salesStatements(env.DB, '2020-01-01')[0].first(), Order.dailyStatement(env.DB, '2020-01-01').first()]);
    assert.deepEqual([line.total, line.refunded, sales.total, sales.recent, daily.total], [39, 10, 2900, 2900, 2900]);
    // La segunda devolución completa el total: ahora sí es un reembolso completo.
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REFUNDED', '29.00', '39.00'));
    assert.equal((await order(env, id)).status, 'refunded');
    assert.equal(await hasAccess(env, 'campo'), false);
});

test('un contracargo que ganó la persona cuenta como reembolso y quita el acceso', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal();
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REVERSED', '39.00'));
    assert.match((await order(env, id)).note, /disputa o contracargo/);
    assert.equal((await order(env, id)).status, 'refunded');
    assert.equal(await hasAccess(env, 'campo'), false);
});

test('un reembolso del panel que conserva el acceso se respeta cuando llega el aviso de PayPal', async () => {
    const env = await shop({ ...PAYPAL });
    const calls = fakePaypal();
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    assert.deepEqual(await refundFromPanel(env, id, { recordOnly: false, revoke: false, note: 'Cortesía' }), { paypalRefundId: 'REEMBOLSO-1' });
    assert.ok(calls.some(([, path]) => path === '/v2/payments/captures/CAP-1/refund'));
    await handlePaypalEvent(env, refundEvent('PAYMENT.CAPTURE.REFUNDED', '39.00'));
    assert.equal((await order(env, id)).status, 'refunded');
    assert.equal((await order(env, id)).note, 'Cortesía');
    assert.ok(await hasAccess(env, 'campo'));
});

test('«Solo registrar» funciona aunque PayPal no esté conectado; sin esa opción, avisa', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal();
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    delete env.PAYPAL_SECRET;
    await assert.rejects(refundFromPanel(env, id, { recordOnly: false, revoke: true, note: null }), { status: 503 });
    assert.equal((await order(env, id)).status, 'paid');
    assert.deepEqual(await refundFromPanel(env, id, { recordOnly: true, revoke: true, note: null }), { paypalRefundId: null });
    assert.equal((await order(env, id)).status, 'refunded');
    assert.equal(await hasAccess(env, 'campo'), false);
});

test('los mismos créditos no se pueden apartar en dos pagos a la vez', async () => {
    const env = await shop({ DEMO_PAYMENTS: 'true' });
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('rewards', '{\"maxPercent\":100}')").run();
    await Credit.addStatement(env.DB, { userId: 'ana', amount: 1000, reason: 'admin', reference: 'x' }).run();
    const results = await Promise.allSettled(['campo', 'aves', 'rios'].map((course) => startCheckout(env, ana, { method: 'demo', buyer, courses: [course], useCredits: true })));
    const reserved = (await one(env, "SELECT COALESCE(SUM(credits_used), 0) AS n FROM orders WHERE status = 'pending'")).n;
    assert.ok(reserved <= 1000, `apartados: ${reserved}`);
    assert.ok(results.every((result) => result.status === 'fulfilled' || result.reason.status === 409));
    assert.ok((await Credit.balance(env.DB, 'ana')) >= 0);
});

test('si PayPal no responde al crear la orden, el pedido se suelta y los créditos vuelven', async () => {
    const env = await shop({ ...PAYPAL });
    await Credit.addStatement(env.DB, { userId: 'ana', amount: 500, reason: 'admin', reference: 'x' }).run();
    fakePaypal({ create: 500 });
    await assert.rejects(pay(env, ['campo'], { useCredits: true }), { status: 502 });
    assert.equal((await one(env, 'SELECT status FROM orders')).status, 'cancelled');
    assert.equal(await Credit.balance(env.DB, 'ana'), 500);
});

test('las líneas de un pedido con descuento suman exactamente lo que se pagó', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, discount_cents, total_cents, provider, status, paid_at) VALUES ('SOL-3', 'ana', 11700, 1000, 10700, 'paypal', 'paid', '2026-02-01T00:00:00Z')").run();
    for (const course of ['campo', 'aves', 'rios']) await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-3', ?, ?, 3900)").bind(course, course).run();
    const lines = await purchasesFor(env, 'ana');
    assert.equal(lines.length, 3);
    assert.equal(Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100), 10700);
    assert.ok(lines.every((line) => line.provider === 'paypal'));
});

test('de noche en Costa Rica, el pedido lleva el día de la escuela y la compra va con su hora', async () => {
    assert.match(orderId(new Date('2026-12-23T03:30:00Z')), /^SOL-20261222-[A-Z0-9]{6}$/);
    const env = await shop();
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider, status, paid_at) VALUES ('SOL-N', 'ana', 3900, 3900, 'paypal', 'paid', '2026-12-23T03:30:00Z')").run();
    await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-N', 'campo', 'Campo', 3900)").run();
    const [line] = await purchasesFor(env, 'ana');
    assert.equal(line.paidAt, '2026-12-23T03:30:00Z');
});

test('si el precio cambió con la página abierta, no se cobra y se informa el total nuevo', async () => {
    const env = await shop({ ...PAYPAL });
    const calls = fakePaypal();
    await assert.rejects(pay(env, ['campo', 'aves'], { expectedTotal: 5800 }), (error) => {
        assert.deepEqual([error.status, error.code, error.details], [409, 'total_changed', { total: 78, subtotal: 78, discount: 0, currency: 'USD' }]);
        assert.match(error.message, /\$78\.00\sUSD/);
        return true;
    });
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM orders')).n, 0);
    assert.deepEqual(calls, [], 'no se llamó a PayPal');
    assert.equal((await pay(env, ['campo', 'aves'], { expectedTotal: 7800 })).status, 'pending');
});

test('justo antes de cobrar se revisa que la persona no tenga ya el curso y que al cupón le queden usos', async () => {
    const env = await shop({ ...PAYPAL });
    await env.DB.prepare("INSERT INTO coupons (code, kind, value, max_uses) VALUES ('UNO', 'percent', 10, 1)").run();
    const calls = fakePaypal({ amount: '35.10' });
    // Con el pago abierto recibe el curso por una beca.
    const first = await pay(env, ['campo']);
    await env.DB.prepare("INSERT INTO enrollments (user_id, course_id, source) VALUES ('ana', 'campo', 'scholarship')").run();
    await assert.rejects(captureCheckout(env, await order(env, first.order)), { status: 409, message: /Ya tienes acceso a uno de los cursos de este pedido/ });
    // El último uso del cupón se lo llevó otra persona.
    const second = await pay(env, ['aves'], { coupon: 'UNO' });
    await env.DB.prepare('UPDATE coupons SET used = 1').run();
    await assert.rejects(captureCheckout(env, await order(env, second.order)), { status: 409, message: /ya no tiene usos/ });
    assert.ok(!calls.some(([, path]) => path.endsWith('/capture')), 'no se cobró');
    for (const { order: id } of [first, second]) assert.equal((await order(env, id)).status, 'cancelled');
});

test('el pedido guarda las condiciones que la persona aceptó al comprar', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal();
    const { order: accepted } = await pay(env, ['campo'], { acceptTerms: true });
    const saved = await order(env, accepted);
    assert.equal(saved.terms_version, TERMS_VERSION);
    assert.ok(Date.parse(saved.terms_accepted_at) > Date.now() - 60000);
    // Sin la casilla, quedan las que ya había aceptado en su cuenta (aquí, ninguna).
    const { order: other } = await pay(env, ['aves']);
    assert.equal((await order(env, other)).terms_version, null);
    const before = { ...ana, terms_version: '0.9', terms_accepted_at: '2026-01-02T00:00:00Z' };
    const { order: third } = await startCheckout(env, before, { method: 'paypal', buyer, courses: ['rios'] });
    assert.deepEqual([(await order(env, third)).terms_version, (await order(env, third)).terms_accepted_at], ['0.9', '2026-01-02T00:00:00Z']);
});

test('una disputa abierta o resuelta en PayPal queda anotada una sola vez, sin cambiar el pedido', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal();
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    const dispute = (type, extra = {}) => ({ event_type: type, resource: { dispute_id: 'PP-D-1', disputed_transactions: [{ seller_transaction_id: 'CAP-1' }, { seller_transaction_id: 'DE-OTRO' }], ...extra } });
    await handlePaypalEvent(env, dispute('CUSTOMER.DISPUTE.CREATED'));
    await handlePaypalEvent(env, dispute('CUSTOMER.DISPUTE.CREATED'));
    await handlePaypalEvent(env, dispute('CUSTOMER.DISPUTE.RESOLVED', { dispute_outcome: { outcome_code: 'RESOLVED_SELLER_FAVOUR' } }));
    await handlePaypalEvent(env, dispute('CUSTOMER.DISPUTE.UPDATED'));
    const { note, status } = await order(env, id);
    assert.deepEqual(note.split('\n').map((line) => line.replace(/ por este.*|\. Revisa.*/, '')), ['PayPal abrió la disputa PP-D-1', 'PayPal resolvió la disputa PP-D-1 (RESOLVED_SELLER_FAVOUR)']);
    assert.equal(status, 'paid');
    assert.ok(await hasAccess(env, 'campo'));
});

test('si el curso se pagó dos veces, reembolsar un pedido no quita el acceso del otro', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal();
    const { order: first } = await pay(env);
    await captureCheckout(env, await order(env, first));
    // Un segundo cobro del mismo curso (por ejemplo, dos pestañas).
    await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider, status) VALUES ('SOL-REPE', 'ana', 3900, 3900, 'paypal', 'pending')").run();
    await env.DB.prepare("INSERT INTO order_items (order_id, course_id, title, price_cents) VALUES ('SOL-REPE', 'campo', 'campo', 3900)").run();
    await fulfillOrder(env, 'SOL-REPE', { captureId: 'CAP-2', confirmedPayment: true });
    assert.match((await order(env, 'SOL-REPE')).note, /Pago repetido/);
    await refundFromPanel(env, first, { recordOnly: true, revoke: true, note: null });
    assert.equal((await one(env, "SELECT order_id FROM enrollments WHERE user_id = 'ana' AND course_id = 'campo'")).order_id, 'SOL-REPE');
    await refundFromPanel(env, 'SOL-REPE', { recordOnly: true, revoke: true, note: null });
    assert.equal(await hasAccess(env, 'campo'), false);
});

test('si PayPal no puede reembolsar, el pedido sigue pagado y se puede volver a intentar', async () => {
    const env = await shop({ ...PAYPAL });
    fakePaypal({ refund: 422 });
    const { order: id } = await pay(env);
    await captureCheckout(env, await order(env, id));
    await assert.rejects(refundFromPanel(env, id, { recordOnly: false, revoke: false, note: null }), { status: 502 });
    const { status, keep_access: keep } = await order(env, id);
    assert.deepEqual([status, keep], ['paid', 0]);
    assert.ok(await hasAccess(env, 'campo'));
});

test('sin conexión con PayPal el error es claro y no queda un pedido abierto', async () => {
    const env = await shop({ ...PAYPAL });
    globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
    await assert.rejects(pay(env), { status: 502, message: 'No se pudo conectar con PayPal.' });
    assert.equal((await one(env, 'SELECT status FROM orders')).status, 'cancelled');
});

test('ingresos: lo reembolsado cuenta en su fecha aunque se haya pagado antes, y se separa lo que salió de créditos', async () => {
    const env = await shop();
    const insert = (id, provider, status, paid, refunded, discount = 0, credits = 0) => env.DB.prepare(`INSERT INTO orders (id, user_id, subtotal_cents, discount_cents, credits_value_cents, total_cents, provider, status, paid_at, refunded_at)
        VALUES (?, 'ana', 3900, ?, ?, ?, ?, ?, ?, ?)`).bind(id, discount, credits, 3900 - discount, provider, status, paid, refunded).run();
    await insert('ENE', 'paypal', 'paid', '2026-01-10T00:00:00Z', null);
    await insert('ENE-REEMBOLSADO-FEB', 'paypal', 'refunded', '2026-01-20T00:00:00Z', '2026-02-03T00:00:00Z');
    await insert('FEB', 'paypal', 'paid', '2026-02-10T00:00:00Z', null, 1000, 610);
    const ids = async (from, before) => (await Order.incomeLines(env.DB, { fromIso: from, beforeIso: before })).map((row) => row.id);
    assert.deepEqual(await ids('2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z'), ['ENE-REEMBOLSADO-FEB', 'FEB']);
    assert.deepEqual(await ids('2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z'), ['ENE', 'ENE-REEMBOLSADO-FEB']);
    assert.deepEqual(await ids(null, null), ['ENE', 'ENE-REEMBOLSADO-FEB', 'FEB']);
    const [line] = (await Order.incomeLines(env.DB, { fromIso: '2026-02-05T00:00:00Z', beforeIso: null }));
    assert.deepEqual([line.id, line.discount, line.credits_value, line.total], ['FEB', 10, 6.1, 29]);
});

test('las ventas por día del panel no suman los pagos de demostración', async () => {
    const env = await shop();
    const today = new Date().toISOString();
    for (const [id, provider] of [['REAL', 'paypal'], ['PRUEBA', 'demo']]) {
        await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider, status, paid_at) VALUES (?, 'ana', 3900, 3900, ?, 'paid', ?)").bind(id, provider, today).run();
    }
    const { results } = await Order.dailyStatement(env.DB, '2020-01-01').all();
    assert.deepEqual(results.map((row) => [row.orders, row.total]), [[1, 3900]]);
});
