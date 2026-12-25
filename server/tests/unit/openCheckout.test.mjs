// La tarjeta se abre al llegar a la página de pago, así que cada visita pide un pedido. Aquí se revisa que las visitas no creen
// pedidos de más, no parezcan ventas ni deudas, y que nada de eso cambie lo que se cobra. PayPal es falso.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { startCheckout, captureCheckout, cancelCheckout } from '../../src/services/CheckoutService.js';
import { dashboard, userDetail } from '../../src/services/AdminService.js';
import { deleteUser } from '../../src/services/UserService.js';
import { deleteCourse } from '../../src/services/CourseService.js';
import { payerOf } from '../../src/lib/paypal.js';
import { contentSecurityPolicy, securityHeaders } from '../../src/lib/http.js';
import { createSession } from '../../src/lib/auth.js';
import { Credit } from '../../src/models/Credit.js';
import { Order } from '../../src/models/Order.js';
import { TERMS_VERSION } from '../../src/config/legal.js';

const PAYPAL = { PAYPAL_CLIENT_ID: 'cliente-de-prueba', PAYPAL_SECRET: 'secreto-de-prueba' };
const ana = { id: 'ana', full_name: 'Ana María Mora Jiménez', first_name: 'Ana María', last_name: 'Mora Jiménez', terms_version: TERMS_VERSION, terms_accepted_at: '2026-11-01T00:00:00.000Z' };
const buyer = { name: ana.full_name, email: 'ana@example.test', country: 'CR' };
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const count = async (env, where = '1') => (await one(env, `SELECT COUNT(*) AS n FROM orders WHERE ${where}`)).n;
const visit = (env, courses = ['campo'], extra = {}) => startCheckout(env, ana, { method: 'paypal', buyer, courses, ...extra });

async function shop(vars = PAYPAL) {
    const env = createEnv(vars);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: ['campo', 'aves', 'rios'].map((id) => ({ id, topic: 'campo', price_cents: 3900 })),
        users: [{ id: 'ana' }, { id: 'admin', role: 'admin' }]
    });
    return env;
}

// `refuse(body)`: con qué estado contesta PayPal a una orden que no le gusta. `slow`: tarda, como la de verdad.
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function fakePaypal({ refuse = () => 0, slow = 0 } = {}) {
    const created = [];
    globalThis.fetch = async (url, init) => {
        const path = new URL(url).pathname;
        if (path.endsWith('/oauth2/token')) return Response.json({ access_token: 'x' });
        if (path === '/v2/checkout/orders') {
            const body = JSON.parse(init.body);
            created.push({ key: init.headers['PayPal-Request-Id'], ...body });
            const id = `PP-${created.length}`;
            if (slow) await new Promise((resolve) => { setTimeout(resolve, slow); });
            return refuse(body) ? Response.json({ details: [{ issue: 'INVALID_PARAMETER_VALUE' }] }, { status: refuse(body) }) : Response.json({ id });
        }
        if (path.endsWith('/capture')) return Response.json({ status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ id: 'CAP-1', status: 'COMPLETED', amount: created.at(-1).purchase_units[0].amount }] } }] });
        throw new Error(`Llamada inesperada: ${path}`);
    };
    return created;
}

test('recargar la página sigue con el mismo pedido y la misma orden de PayPal', async () => {
    const env = await shop();
    const created = fakePaypal();
    const first = await visit(env, ['campo', 'aves']);
    const again = await visit(env, ['aves', 'campo'], { expectedTotal: 7800 });
    assert.deepEqual({ ...again, reused: undefined }, { ...first, reused: undefined }, 'los mismos datos, aunque cambie el orden de los cursos');
    assert.deepEqual([first.reused, again.reused, created.length, await count(env)], [undefined, true, 1, 1]);
    assert.equal((await captureCheckout(env, await Order.find(env.DB, again.order))).status, 'paid');
});

test('si algo cambia, el pedido anterior se cancela y solo queda abierto el nuevo', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO coupons (code, kind, value) VALUES ('DIEZ', 'percent', 10)").run();
    await Credit.addStatement(env.DB, { userId: 'ana', amount: 500, reason: 'admin', reference: 'x' }).run();
    const created = fakePaypal();
    const steps = [
        () => visit(env), () => visit(env, ['campo', 'aves']), () => visit(env, ['campo', 'aves'], { coupon: 'diez' }), () => visit(env, ['campo', 'aves'], { coupon: 'DIEZ', useCredits: true }),
        () => startCheckout(env, ana, { method: 'paypal', buyer: { ...buyer, email: 'otro@example.test' }, courses: ['campo'] }), () => visit(env, ['campo'], { fresh: true }), () => visit(env, ['campo'], { fresh: true })
    ];
    for (const [index, step] of steps.entries()) {
        const { order, reused } = await step();
        assert.deepEqual([reused, created.length, (await one(env, "SELECT group_concat(id) AS ids FROM orders WHERE status = 'pending'")).ids], [undefined, index + 1, order], `paso ${index + 1}`);
    }
    // El precio cambió: no se sigue con el de antes.
    const old = await visit(env);
    await env.DB.prepare("UPDATE courses SET price_cents = 4900 WHERE id = 'campo'").run();
    await assert.rejects(visit(env, ['campo'], { expectedTotal: 3900 }), { status: 409, code: 'total_changed' });
    assert.equal((await Order.find(env.DB, old.order)).status, 'cancelled');
    assert.equal((await visit(env, ['campo'], { expectedTotal: 4900 })).total, 49);
});

test('confirmar un pedido que otra pestaña ya cerró no cobra y se dice con su propio código', async () => {
    const env = await shop();
    fakePaypal();
    const first = await visit(env);
    const read = await Order.find(env.DB, first.order); // esta pestaña lo leyó cuando todavía estaba abierto
    await visit(env, ['campo', 'aves']);
    const refusal = { status: 409, code: 'order_closed', message: /se cambió en otra pestaña\. No se cobró nada/ };
    await assert.rejects(async () => captureCheckout(env, await Order.find(env.DB, first.order)), refusal);
    await assert.rejects(captureCheckout(env, read), refusal);
    // Con un cobro en marcha no se puede asegurar que no se cobró: se contesta como siempre.
    await env.DB.prepare('UPDATE orders SET capturing_at = ? WHERE id = ?').bind(new Date().toISOString(), first.order).run();
    await assert.rejects(async () => captureCheckout(env, await Order.find(env.DB, first.order)), { status: 409, code: 'conflict' });
});

test('un pedido viejo, cancelado o con un cobro en marcha no se reutiliza', async () => {
    const env = await shop();
    const created = fakePaypal();
    const old = await visit(env);
    await env.DB.prepare('UPDATE orders SET created_at = ?').bind(new Date(Date.now() - 2.1 * 3600e3).toISOString()).run();
    const second = await visit(env);
    assert.notEqual(second.order, old.order, 'PayPal vence sus órdenes a las tres horas');
    await cancelCheckout(env, await Order.find(env.DB, second.order));
    const third = await visit(env);
    assert.notEqual(third.order, second.order);
    await Order.claimCapture(env.DB, third.order);
    await assert.rejects(visit(env), { status: 409, message: /se está confirmando/ });
    assert.equal(created.length, 3);
});

test('dos visitas a la vez esperan la misma orden de PayPal; si esa falla, cada una lo intenta', async () => {
    const env = await shop();
    let created = fakePaypal({ slow: 250 });
    const results = await Promise.all([visit(env), visit(env), visit(env)]);
    assert.deepEqual([new Set(results.map((row) => row.paypalOrderId)).size, created.length, await count(env)], [1, 1, 1]);
    assert.ok(results.every((row) => row.paypalOrderId && row.status === 'pending'));

    const other = await shop();
    let failures = 1;
    created = fakePaypal({ slow: 50, refuse: () => (failures-- > 0 ? 500 : 0) });
    const mixed = await Promise.allSettled([visit(other), visit(other)]);
    assert.deepEqual(mixed.map((row) => row.reason?.status ?? row.value.status).sort(), [502, 'pending']);
    assert.equal(await count(other, "status = 'pending'"), 1);
});

test('los créditos apartados por el pedido abierto cuentan al volver, y no quedan retenidos por una visita vieja', async () => {
    const env = await shop();
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('rewards', '{\"maxPercent\":100}')").run();
    await Credit.addStatement(env.DB, { userId: 'ana', amount: 1000, reason: 'admin', reference: 'x' }).run();
    const created = fakePaypal();
    const first = await visit(env, ['campo'], { useCredits: true });
    assert.deepEqual([first.credits, await Credit.balance(env.DB, 'ana')], [1000, 0]);
    const again = await visit(env, ['campo'], { useCredits: true });
    assert.deepEqual([again.order, again.credits, created.length], [first.order, 1000, 1]);
    await visit(env);
    assert.equal(await Credit.balance(env.DB, 'ana'), 1000, 'sin usarlos, vuelven');
    // La visita de ayer con otro curso ya no los retiene.
    await visit(env, ['aves'], { useCredits: true });
    await env.DB.prepare("UPDATE orders SET created_at = '2026-01-01T00:00:00Z'").run();
    assert.equal((await visit(env, ['rios'], { useCredits: true })).credits, 1000);
});

// Hace algo justo antes de la primera consulta que coincide: así se prueba lo que pasa entre dos pestañas sin depender del azar.
function before(env, pattern, action) {
    const prepare = env.DB.prepare;
    let done = false;
    env.DB.prepare = (sql) => {
        const statement = prepare(sql);
        if (done || !pattern.test(sql)) return statement;
        const wrap = (inner) => ({
            ...inner, execute: () => inner.execute(), bind: (...values) => wrap(inner.bind(...values)),
            ...Object.fromEntries(['first', 'all', 'run'].map((method) => [method, async () => {
                if (!done) {
                    done = true;
                    await action();
                }
                return inner[method]();
            }]))
        });
        return wrap(statement);
    };
}
async function shopWithCredits() {
    const env = await shop();
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('rewards', '{\"maxPercent\":100}')").run();
    await Credit.addStatement(env.DB, { userId: 'ana', amount: 1000, reason: 'admin', reference: 'x' }).run();
    return env;
}

test('los créditos apartados en una visita sin pagar sirven para otro curso', async () => {
    const env = await shopWithCredits();
    fakePaypal();
    const first = await visit(env, ['campo'], { useCredits: true });
    const plain = await visit(env, ['rios']);
    const other = await visit(env, ['aves'], { useCredits: true });
    assert.deepEqual([other.credits, other.total], [first.credits, first.total]);
    assert.equal((await Order.find(env.DB, first.order)).status, 'cancelled');
    assert.equal((await Order.find(env.DB, plain.order)).status, 'pending', 'la que no apartó créditos sigue igual');
});

test('otra pestaña apartó los créditos de este mismo pago: se sigue con su pedido, sin decir que el total cambió', async () => {
    const env = await shopWithCredits();
    const created = fakePaypal();
    let first;
    before(env, /AS balance/, async () => { first = await visit(env, ['campo'], { useCredits: true, expectedTotal: 2900 }); });
    const second = await visit(env, ['campo'], { useCredits: true, expectedTotal: 2900 });
    assert.deepEqual([second.order, second.total, second.reused, created.length], [first.order, 29, true, 1]);
});

test('un pedido cancelado mientras PayPal creaba su orden no se entrega como si se pudiera pagar', async () => {
    const env = await shop();
    fakePaypal();
    // Otra pestaña abrió un pago distinto con el mismo curso.
    before(env, /SET provider_order_id/, () => visit(env, ['campo', 'aves']));
    await assert.rejects(visit(env), { status: 409, message: /otra pestaña/ });
    assert.equal(await count(env, "status = 'pending'"), 1);

    // La otra pestaña abrió el mismo: las dos siguen con ese.
    const same = await shop();
    let twin;
    before(same, /SET provider_order_id/, async () => { twin = await visit(same, ['campo'], { fresh: true }); });
    const mine = await visit(same);
    assert.deepEqual([mine.order, mine.paypalOrderId], [twin.order, twin.paypalOrderId]);
});

test('si cambió el precio de cada curso, el pedido no se reutiliza aunque la suma sea la misma', async () => {
    const env = await shop();
    fakePaypal();
    const first = await visit(env, ['campo', 'aves']);
    await env.DB.batch([env.DB.prepare("UPDATE courses SET price_cents = 2900 WHERE id = 'campo'"), env.DB.prepare("UPDATE courses SET price_cents = 4900 WHERE id = 'aves'")]);
    const second = await visit(env, ['campo', 'aves']);
    assert.notEqual(second.order, first.order);
    assert.deepEqual((await Order.items(env.DB, second.order)).map((item) => item.price_cents).sort(), [2900, 4900]);
});

test('esperar la orden de otra pestaña gasta pocas consultas', async () => {
    const env = await shop();
    fakePaypal({ slow: 3000 });
    const first = visit(env);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    const prepare = env.DB.prepare;
    let queries = 0;
    env.DB.prepare = (sql) => {
        if (/^SELECT \* FROM orders WHERE id/.test(sql.trim())) queries += 1;
        return prepare(sql);
    };
    const [one, two] = [await visit(env), await first];
    assert.equal(one.order, two.order);
    assert.ok(queries <= 6, `${queries} consultas`);
});

test('el pedido guarda la versión y la fecha en que la cuenta aceptó las condiciones, no la de la visita', async () => {
    const env = await shop();
    fakePaypal();
    const { order } = await visit(env);
    const saved = await Order.find(env.DB, order);
    assert.deepEqual([saved.terms_version, saved.terms_accepted_at], [ana.terms_version, ana.terms_accepted_at]);
});

test('por la API: sin casilla con las condiciones al día (201 y luego 200), con casilla si faltan', async () => {
    const env = await shop();
    fakePaypal();
    const cookie = (await createSession(env, new Request('http://localhost/'), 'ana')).split(';')[0];
    const call = (method, path, body) => worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Cookie: cookie, 'X-Solara': '1', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, {});
    const current = async () => (await (await call('GET', '/api/me')).json()).user.termsCurrent;
    await env.DB.prepare("UPDATE users SET terms_version = '0.9'").run();
    assert.equal(await current(), false);
    const refused = await call('POST', '/api/checkout', { courses: ['campo'] });
    assert.deepEqual([refused.status, (await refused.json()).error.details.field, await count(env)], [400, 'acceptTerms', 0]);
    await env.DB.prepare('UPDATE users SET terms_version = ?').bind(TERMS_VERSION).run();
    assert.equal(await current(), true);
    const statuses = [];
    for (let time = 0; time < 2; time += 1) statuses.push((await call('POST', '/api/checkout', { courses: ['campo'] })).status);
    assert.deepEqual([statuses, await count(env)], [[201, 200], 1]);
});

test('crear órdenes nuevas sin parar tiene un límite; recargar no cuenta', async () => {
    const env = await shop();
    fakePaypal();
    for (let time = 0; time < 60; time += 1) await visit(env, ['campo'], { fresh: true });
    await assert.rejects(visit(env, ['campo'], { fresh: true }), { status: 429 });
    const other = await shop();
    const created = fakePaypal();
    for (let time = 0; time < 70; time += 1) await visit(other);
    assert.equal(created.length, 1);
});

test('una visita sin pago no parece una venta: ni en el resumen ni en la ficha, y no impide borrar', async () => {
    const env = await shop();
    fakePaypal();
    const paid = await visit(env, ['aves']);
    await captureCheckout(env, await Order.find(env.DB, paid.order));
    const cancelled = await visit(env, ['campo'], { fresh: true });
    const open = await visit(env, ['campo', 'rios']);
    const stats = await dashboard(env, { id: 'admin', role: 'admin' });
    assert.deepEqual(stats.recentOrders.map((row) => row.id), [paid.order]);
    assert.deepEqual([stats.revenue.orders, stats.revenue.total], [1, 39]);
    const { orders } = await userDetail(env, 'ana');
    assert.deepEqual(orders.map((row) => row.id).sort(), [paid.order, open.order].sort(), 'el cancelado sin cobro no sale');
    assert.deepEqual((await Order.search(env.DB, { q: cancelled.order, limit: 10, offset: 0 })).rows.map((row) => row.id), [cancelled.order], 'pero se encuentra');
    // El curso solo tiene visitas; el pagado no se borra.
    await deleteCourse(env, 'campo', { user: { id: 'admin', role: 'admin' } });
    assert.equal(await count(env), 1, 'solo queda el pagado');
    await assert.rejects(deleteCourse(env, 'aves', { user: { id: 'admin', role: 'admin' } }), /tiene ventas o estudiantes/);
    await assert.rejects(deleteUser(env, 'ana'), /Desactiva la cuenta/);

    const visitor = await shop();
    fakePaypal();
    await visit(visitor);
    await deleteUser(visitor, 'ana');
    assert.equal(await count(visitor), 0, 'su pedido sin pagar se va con la cuenta');
});

test('datos de quien compra para PayPal: solo lo que admite', () => {
    assert.deepEqual(payerOf({ name: 'Ana Mora', email: 'a@b.co', country: 'CR' }), { email_address: 'a@b.co', name: { given_name: 'Ana', surname: 'Mora' }, address: { country_code: 'CR' } });
    assert.deepEqual(payerOf({ name: 'x', firstName: ' Ana  María ', lastName: 'Mora Jiménez', email: 'a@b.co' }).name, { given_name: 'Ana María', surname: 'Mora Jiménez' });
    assert.deepEqual(payerOf({ name: 'Cher', email: 'a@b.co', country: null }), { email_address: 'a@b.co' }, 'con una sola palabra no se inventa un apellido');
    for (const country of ['CRI', 'cr', '1', 'C2', 'CN', '']) assert.equal(payerOf({ name: 'Ana Mora', email: 'a@b.co', country }).address, undefined, country);
    assert.equal(payerOf({ name: 'Ana Mora', email: `${'a'.repeat(250)}@b.co` }), null);
    assert.equal(payerOf(), null);
    const long = payerOf({ name: `Ana\u0000 ${'m'.repeat(300)}`, email: 'a@b.co' }).name;
    assert.deepEqual([long.given_name, long.surname.length], ['Ana', 140]);
});

test('si PayPal no acepta esos datos, la compra sigue sin ellos; otro rechazo no se esconde', async () => {
    const env = await shop();
    const created = fakePaypal({ refuse: (body) => (body.payer ? 422 : 0) });
    const { order, paypalOrderId } = await visit(env);
    assert.deepEqual(created[0].payer.name, { given_name: 'Ana María', surname: 'Mora Jiménez' }, 'como están en la cuenta');
    assert.deepEqual([created.length, created[1].payer, paypalOrderId, (await Order.find(env.DB, order)).status], [2, undefined, 'PP-2', 'pending']);
    assert.notEqual(created[0].key, created[1].key, 'otra clave: PayPal no repite el rechazo');
    const failing = fakePaypal({ refuse: () => 422 });
    await assert.rejects(visit(env, ['aves']), { status: 502 });
    assert.deepEqual([failing.length, await count(env, "status = 'pending'")], [2, 1]);
    const down = fakePaypal({ refuse: () => 500 });
    await assert.rejects(visit(env, ['rios']), { status: 502 });
    assert.equal(down.length, 1, 'con PayPal caído no se insiste');
});

test('las cabeceras permiten el formulario de PayPal, el real y el de prueba, y nada más', () => {
    const rule = (name) => contentSecurityPolicy.split('; ').find((entry) => entry.startsWith(`${name} `));
    for (const name of ['script-src', 'connect-src', 'frame-src']) assert.ok(rule(name).split(' ').includes('https://*.paypal.com'), name);
    const headers = new Headers();
    securityHeaders(headers);
    assert.match(headers.get('Permissions-Policy'), /payment=\(self "https:\/\/www\.paypal\.com" "https:\/\/www\.sandbox\.paypal\.com"\)/);
    assert.match(headers.get('Permissions-Policy'), /camera=\(\)/);
});
