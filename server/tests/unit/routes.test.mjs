// Rutas de dinero y de cuenta, llamadas como las llama el navegador o PayPal: pasan por el enrutador, la revisión
// de origen y el controlador. También la limpieza diaria. PayPal es falso: no sale nada a internet.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { hashPassword } from '../../src/lib/crypto.js';

const PAYPAL = { PAYPAL_CLIENT_ID: 'cliente-de-prueba', PAYPAL_SECRET: 'secreto-de-prueba', PAYPAL_WEBHOOK_ID: 'WH-PRUEBA' };
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const statusOf = async (env, order) => (await one(env, 'SELECT status FROM orders WHERE id = ?', order)).status;

async function school(vars) {
    const env = createEnv(vars);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'aves', topic: 'campo', price_cents: 3900 }],
        users: [{ id: 'ana', password_hash: await hashPassword('clave-de-ana-1') }, { id: 'beto' }]
    });
    return env;
}
const sessionOf = async (env, id) => (await createSession(env, new Request('http://localhost/'), id)).split(';')[0];
const post = (env, path, { body = '{}', cookie, headers = { 'X-Solara': '1' } } = {}) => worker.fetch(new Request(`http://localhost${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body)
}), env, {});

// PayPal de mentira: crea órdenes y responde lo que se le pida al revisar la firma de un aviso.
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function fakePaypal(verification) {
    const checked = [];
    globalThis.fetch = async (url, init) => {
        const path = new URL(url).pathname;
        if (path.endsWith('/oauth2/token')) return Response.json({ access_token: 'x' });
        if (path === '/v2/checkout/orders') return Response.json({ id: 'PP-1' }, { status: 201 });
        if (path.endsWith('/verify-webhook-signature')) { checked.push(JSON.parse(init.body)); checked.raw = init.body; return Response.json({ verification_status: verification }); }
        throw new Error(`Llamada inesperada: ${path}`);
    };
    return checked;
}

test('aviso de PayPal: da acceso solo si PayPal confirma la firma', async () => {
    const env = await school(PAYPAL);
    fakePaypal('SUCCESS');
    const { order } = await (await post(env, '/api/checkout', { cookie: await sessionOf(env, 'ana'), body: { courses: ['aves'], acceptTerms: true } })).json();
    const event = { event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-1', custom_id: order, amount: { value: '39.00', currency_code: 'USD' } } };
    // PayPal no manda la cabecera X-Solara: lo que vale es la firma.
    const send = () => post(env, '/api/paypal/webhook', { body: event, headers: { 'PAYPAL-TRANSMISSION-ID': 'T-1' } });

    fakePaypal('FAILURE');
    assert.equal((await send()).status, 403);
    assert.equal(await statusOf(env, order), 'pending', 'un aviso falso no entrega el curso');

    const checked = fakePaypal('SUCCESS');
    assert.equal((await send()).status, 200);
    assert.equal(await statusOf(env, order), 'paid');
    assert.ok(await one(env, "SELECT 1 AS ok FROM enrollments WHERE user_id = 'ana' AND course_id = 'aves'"));
    assert.deepEqual([checked[0].webhook_id, checked[0].transmission_id, checked[0].webhook_event], ['WH-PRUEBA', 'T-1', event]);
});

test('aviso de PayPal: se devuelve exacto como llegó, porque reescribirlo puede invalidar la firma', async () => {
    const env = await school(PAYPAL);
    const checked = fakePaypal('SUCCESS');
    const raw = '{ "event_type":"CUSTOMER.DISPUTE.CREATED",  "resource":{"dispute_id":"PP-D-1","buyer":{"name":"Jos\\u00e9"},"monto":39.00,"link":"https:\\/\\/x"} }';
    assert.equal((await post(env, '/api/paypal/webhook', { body: raw, headers: {} })).status, 200);
    assert.ok(checked.raw.endsWith(`,"webhook_event":${raw}}`), checked.raw);
});

test('aviso de PayPal: sin el identificador del aviso configurado, demasiado grande o mal escrito se rechaza sin preguntar a PayPal', async () => {
    const env = await school({ ...PAYPAL, PAYPAL_WEBHOOK_ID: undefined });
    const checked = fakePaypal('SUCCESS');
    for (const [body, status] of [['{"event_type":"PAYMENT.CAPTURE.COMPLETED"}', 403], [`"${'x'.repeat(256 * 1024)}"`, 400], ['{mal', 400]]) {
        assert.equal((await post(env, '/api/paypal/webhook', { body, headers: {} })).status, status, body.slice(0, 20));
    }
    assert.equal(checked.length, 0);
});

test('cancelar un pedido: el propio se cancela; el ajeno responde como si no existiera y sin sesión no se puede', async () => {
    const env = await school({ DEMO_PAYMENTS: 'true' });
    const ana = await sessionOf(env, 'ana');
    const { order } = await (await post(env, '/api/checkout', { cookie: ana, body: { courses: ['aves'], method: 'demo', acceptTerms: true } })).json();
    const cancel = (id, cookie) => post(env, `/api/checkout/${id}/cancel`, { cookie });
    assert.equal((await cancel(order)).status, 401);
    const foreign = await cancel(order, await sessionOf(env, 'beto'));
    const missing = await cancel('NO-EXISTE', ana);
    assert.deepEqual([foreign.status, await foreign.json()], [404, await missing.json()], 'no revela qué pedidos existen');
    assert.equal(await statusOf(env, order), 'pending');
    assert.equal((await cancel(order, ana)).status, 200);
    assert.equal(await statusOf(env, order), 'cancelled');
    assert.equal((await post(env, `/api/checkout/${order}/capture`, { cookie: ana })).status, 409, 'cancelado, ya no se paga');
});

test('cambiar la contraseña: pide la actual, cierra las demás sesiones y deja abierta esta', async () => {
    const env = await school();
    const here = await sessionOf(env, 'ana');
    const other = await sessionOf(env, 'ana');
    const who = async (cookie) => (await (await worker.fetch(new Request('http://localhost/api/me', { headers: { Cookie: cookie } }), env, {})).json()).user?.id ?? null;
    const change = (current, cookie = here) => post(env, '/api/me/password', { cookie, body: { current, password: 'clave-nueva-de-ana-2' } });
    assert.equal((await change('clave-de-ana-1', '')).status, 401, 'sin sesión');
    assert.equal((await change('no-es-la-actual')).status, 401);
    assert.equal(await who(other), 'ana', 'un intento fallido no cierra nada');
    const changed = await change('clave-de-ana-1');
    assert.equal(changed.status, 200);
    assert.deepEqual([await who(other), await who(changed.headers.get('Set-Cookie').split(';')[0])], [null, 'ana']);
    assert.equal((await post(env, '/api/auth/login', { body: { email: 'ana@example.test', password: 'clave-de-ana-1' } })).status, 401, 'la anterior ya no sirve');
    assert.equal((await post(env, '/api/auth/login', { body: { email: 'ana@example.test', password: 'clave-nueva-de-ana-2' } })).status, 200);
});

test('limpieza diaria: quita lo vencido y cancela los pagos abandonados; lo vigente se queda', async () => {
    const env = await school();
    const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
    const rows = {
        sessions: ['token_hash, user_id, expires_at', "'vieja', 'ana', ?1", "'vigente', 'ana', ?2", ago(1), ago(-1)],
        password_resets: ['token_hash, user_id, expires_at', "'vieja', 'ana', ?1", "'vigente', 'ana', ?2", ago(1), ago(-1)],
        oauth_states: ['state_hash, provider, nonce, return_to, expires_at', "'vieja', 'google', 'n', './campus.html', ?1", "'vigente', 'google', 'n', './campus.html', ?2", ago(1), ago(-1)],
        auth_attempts: ['bucket, at', "'vieja', ?1", "'vigente', ?2", ago(2), ago(0)],
        mail_log: ['kind, provider, ok, sent_at', "'vieja', 'google', 1, ?1", "'vigente', 'google', 1, ?2", ago(91), ago(89)]
    };
    for (const [table, [columns, before, after, ...dates]] of Object.entries(rows)) {
        await env.DB.prepare(`INSERT INTO ${table} (${columns}) VALUES (${before}), (${after})`).bind(...dates).run();
    }
    // Un pedido en revisión de PayPal (con código de cobro) no se cancela aunque sea viejo.
    for (const [id, capture, date] of [['abandonado', null, ago(2)], ['en-revision', 'CAP-1', ago(2)], ['de-hoy', null, ago(0)]]) {
        await env.DB.prepare("INSERT INTO orders (id, user_id, subtotal_cents, total_cents, provider, provider_capture_id, created_at) VALUES (?, 'ana', 3900, 3900, 'paypal', ?, ?)").bind(id, capture, date).run();
    }
    await worker.scheduled({}, env);
    for (const [table, [columns]] of Object.entries(rows)) {
        const { results } = await env.DB.prepare(`SELECT ${columns.split(',')[0]} AS name FROM ${table}`).all();
        assert.deepEqual(results, [{ name: 'vigente' }], table);
    }
    assert.deepEqual([await statusOf(env, 'abandonado'), await statusOf(env, 'en-revision'), await statusOf(env, 'de-hoy')], ['cancelled', 'pending', 'pending']);
});
