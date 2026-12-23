// Conectar PayPal (server/scripts/paypal-keys.mjs) y cuándo queda encendido. PayPal es falso: no sale nada a internet.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkKeys, ensureWebhook, setPaypalEnv, wrongPlace, WEBHOOK_EVENTS, WEBHOOK_URL } from '../../scripts/paypal-keys.mjs';
import { paypalEnabled, paypalStatus } from '../../src/lib/paypal.js';

const LIVE = 'https://api-m.paypal.com';
const SANDBOX = 'https://api-m.sandbox.paypal.com';
const keys = { clientId: 'cliente', secret: 'secreto' };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// PayPal de mentira: `valid` es el servicio que reconoce las claves y `webhooks`, los avisos ya registrados.
function fakePaypal({ valid = LIVE, webhooks = [], fail = null } = {}) {
    const calls = [];
    globalThis.fetch = async (url, init) => {
        const { origin, pathname } = new URL(url);
        calls.push({ origin, method: init.method, path: pathname, headers: init.headers, body: init.body?.startsWith?.('{') || init.body?.startsWith?.('[') ? JSON.parse(init.body) : init.body });
        if (pathname === '/v1/oauth2/token') return origin === valid ? Response.json({ access_token: 'permiso' }) : Response.json({ error: 'invalid_client' }, { status: 401 });
        if (fail) return Response.json(fail, { status: 400 });
        if (init.method === 'GET') return Response.json({ webhooks });
        if (init.method === 'POST') return Response.json({ id: 'WH-NUEVO', ...JSON.parse(init.body) }, { status: 201 });
        return Response.json({ id: 'WH-VIEJO' });
    };
    return calls;
}

test('reconoce si las claves son reales o de prueba', async () => {
    const calls = fakePaypal();
    assert.deepEqual(await checkKeys(keys), { env: 'live', token: 'permiso' });
    assert.equal(calls[0].headers.Authorization, `Basic ${Buffer.from('cliente:secreto').toString('base64')}`);
    fakePaypal({ valid: SANDBOX });
    assert.equal((await checkKeys(keys)).env, 'sandbox');
});

test('explica cuando PayPal no reconoce las claves o no responde', async () => {
    fakePaypal({ valid: null });
    await assert.rejects(checkKeys(keys), /no reconoce esas claves/);
    globalThis.fetch = async () => { throw new TypeError('sin internet'); };
    await assert.rejects(checkKeys(keys), /No se pudo conectar/);
    globalThis.fetch = async () => new Response('', { status: 503 });
    await assert.rejects(checkKeys(keys), /\(503\)/);
});

test('las claves de prueba no van al sitio publicado ni las reales a tu computadora', () => {
    assert.match(wrongPlace('sandbox', true), /de prueba/);
    assert.match(wrongPlace('live', false), /cobros de verdad/);
    assert.equal(wrongPlace('live', true), null);
    assert.equal(wrongPlace('sandbox', false), null);
});

test('registra el aviso automático una sola vez y le agrega los eventos que falten', async () => {
    const account = { env: 'live', token: 'permiso' };
    let calls = fakePaypal();
    assert.equal(await ensureWebhook(account), 'WH-NUEVO');
    assert.deepEqual(calls.map((call) => call.method), ['GET', 'POST']);
    assert.deepEqual(calls[1].body, { url: WEBHOOK_URL, event_types: WEBHOOK_EVENTS.map((name) => ({ name })) });
    assert.equal(calls[1].headers.Authorization, 'Bearer permiso');

    calls = fakePaypal({ webhooks: [{ id: 'WH-VIEJO', url: WEBHOOK_URL, event_types: [{ name: 'PAYMENT.CAPTURE.COMPLETED' }, { name: 'OTRO.EVENTO' }] }] });
    assert.equal(await ensureWebhook(account), 'WH-VIEJO');
    assert.deepEqual(calls.map((call) => call.method), ['GET', 'PATCH']);
    const events = calls[1].body[0].value.map((event) => event.name);
    assert.ok(events.includes('OTRO.EVENTO') && WEBHOOK_EVENTS.every((name) => events.includes(name)));

    for (const types of [WEBHOOK_EVENTS, ['*']]) {
        calls = fakePaypal({ webhooks: [{ id: 'WH-VIEJO', url: WEBHOOK_URL, event_types: types.map((name) => ({ name })) }] });
        assert.equal(await ensureWebhook(account), 'WH-VIEJO');
        assert.deepEqual(calls.map((call) => call.method), ['GET'], 'ya estaba completo');
    }
    fakePaypal({ fail: { name: 'WEBHOOK_URL_INVALID', message: 'Not allowed' } });
    await assert.rejects(ensureWebhook(account), /WEBHOOK_URL_INVALID Not allowed/);
});

test('pone PAYPAL_ENV en live sin tocar el resto de wrangler.jsonc', () => {
    const text = readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8');
    const changed = setPaypalEnv(text, 'live');
    assert.match(changed, /"PAYPAL_ENV": "live"/);
    assert.equal(changed.replace('"PAYPAL_ENV": "live"', '"PAYPAL_ENV": "sandbox"'), text);
    assert.throws(() => setPaypalEnv('{}', 'live'), /PAYPAL_ENV/);
});

test('PayPal queda apagado sin claves y, en el sitio publicado, también con claves de prueba', () => {
    const credentials = { PAYPAL_CLIENT_ID: 'x', PAYPAL_SECRET: 'y' };
    const status = (env) => { const { enabled, missing } = paypalStatus(env); return [enabled, missing]; };
    assert.deepEqual(status({ APP_ENV: 'production' }), [false, ['client', 'secret', 'webhook']]);
    assert.deepEqual(status({ APP_ENV: 'development' }), [false, ['client', 'secret']]);
    assert.deepEqual(status({ APP_ENV: 'development', ...credentials }), [true, []]);
    assert.deepEqual(status({ APP_ENV: 'production', PAYPAL_ENV: 'sandbox', ...credentials }), [false, ['live', 'webhook']]);
    assert.deepEqual(status({ APP_ENV: 'production', PAYPAL_ENV: 'live', ...credentials }), [true, ['webhook']]);
    assert.deepEqual(status({ APP_ENV: 'production', PAYPAL_ENV: 'live', PAYPAL_WEBHOOK_ID: 'WH', ...credentials }), [true, []]);
    assert.equal(paypalEnabled({ APP_ENV: 'production', PAYPAL_CLIENT_ID: 'x', PAYPAL_ENV: 'live' }), false);
});
