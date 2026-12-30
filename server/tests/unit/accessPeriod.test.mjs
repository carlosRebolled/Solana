// Acceso de 12 meses a los cursos comprados y extensión por el 30 % del precio vigente (condiciones, punto 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { startCheckout } from '../../src/services/CheckoutService.js';
import { fulfillOrder, refundOrder } from '../../src/services/OrderService.js';
import { announceEndingAccess } from '../../src/services/NotificationService.js';
import { profile } from '../../src/services/AccountService.js';
import { Enrollment } from '../../src/models/Enrollment.js';
import { TERMS_VERSION } from '../../src/config/legal.js';

const DAY = 864e5;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const ana = { id: 'ana', full_name: 'Ana Mora', first_name: 'Ana', last_name: 'Mora', role: 'student', terms_version: TERMS_VERSION, terms_accepted_at: ago(400) };
const buyer = { name: 'Ana Mora', email: 'ana@example.test', country: 'CR' };
const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();

async function school() {
    const env = createEnv({ APP_ENV: 'development', DEMO_PAYMENTS: 'true' });
    await seed(env, { schools: [{ id: 'campo', topic: 'campo' }], courses: ['campo', 'aves'].map((id) => ({ id, topic: 'campo', price_cents: 3900 })), users: [{ id: 'ana' }] });
    return env;
}
const give = (env, course, days, source = 'purchase') => run(env, 'INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES (?, ?, ?, ?)', 'ana', course, source, ago(days));
const buy = async (env, courses = ['campo']) => {
    const order = await startCheckout(env, ana, { method: 'demo', buyer, courses });
    await fulfillOrder(env, order.order);
    return order;
};

test('una compra abre las clases 12 meses; una beca no vence', async () => {
    const env = await school();
    await give(env, 'campo', 300);
    await give(env, 'aves', 900, 'scholarship');
    const rows = await Enrollment.forUser(env.DB, 'ana');
    assert.equal(rows.length, 2);
    assert.equal(rows.find((row) => row.course_id === 'aves').expires_at, null);
    assert.ok(Date.parse(rows.find((row) => row.course_id === 'campo').expires_at) > Date.now() + 60 * DAY);
    await run(env, "UPDATE enrollments SET granted_at = ? WHERE course_id = 'campo'", ago(370));
    assert.equal(await Enrollment.exists(env.DB, 'ana', 'campo'), false);
    assert.equal(await Enrollment.exists(env.DB, 'ana', 'aves'), true);
});

test('en Early Bird los 12 meses cuentan desde que abre el curso', async () => {
    const env = await school();
    await give(env, 'campo', 370);
    await run(env, "UPDATE courses SET launch_date = ? WHERE id = 'campo'", ago(100).slice(0, 10));
    assert.equal(await Enrollment.exists(env.DB, 'ana', 'campo'), true);
});

test('un acceso terminado se extiende por el 30 % y abre otros 12 meses, sin perder la compra', async () => {
    const env = await school();
    await give(env, 'campo', 370);
    const order = await buy(env);
    assert.equal(order.total, 11.7);
    const row = (await Enrollment.forUser(env.DB, 'ana'))[0];
    assert.ok(Date.parse(row.expires_at) > Date.now() + 360 * DAY);
    assert.equal((await one(env, 'SELECT extension FROM order_items WHERE order_id = ?', order.order)).extension, 1);
    // Con el acceso abierto no se puede pagar otra vez.
    await assert.rejects(startCheckout(env, ana, { method: 'demo', buyer, courses: ['campo'] }), /Ya tienes acceso/);
});

test('reembolsar la extensión la quita sin borrar la compra original', async () => {
    const env = await school();
    await give(env, 'campo', 370);
    const order = await buy(env);
    await refundOrder(env, order.order);
    assert.equal(await Enrollment.exists(env.DB, 'ana', 'campo'), false);
    assert.equal((await Enrollment.expired(env.DB, 'ana')).length, 1);
});

test('la cuenta recibe el vencimiento y la lista de accesos terminados', async () => {
    const env = await school();
    await give(env, 'campo', 370);
    await give(env, 'aves', 10);
    const user = await one(env, "SELECT * FROM users WHERE id = 'ana'");
    const me = await profile(env, user);
    assert.deepEqual(me.expired.map((row) => row.course), ['campo']);
    assert.ok(me.enrollments[0].expiresAt);
});

test('avisa 30 y 7 días antes y al terminar, una sola vez cada uno', async () => {
    const env = await school();
    await give(env, 'campo', 345);
    const keys = async () => (await env.DB.prepare("SELECT event_key FROM notifications WHERE event_key LIKE 'access_%' ORDER BY event_key").all()).results.map((row) => row.event_key.split(':')[0]);
    await announceEndingAccess(env); await announceEndingAccess(env);
    assert.deepEqual(await keys(), ['access_30']);
    await run(env, "UPDATE enrollments SET granted_at = ?", ago(361));
    await announceEndingAccess(env);
    assert.deepEqual(await keys(), ['access_30', 'access_7']);
    await run(env, "UPDATE enrollments SET granted_at = ?", ago(366));
    await announceEndingAccess(env); await announceEndingAccess(env);
    assert.deepEqual(await keys(), ['access_0', 'access_30', 'access_7']);
});
