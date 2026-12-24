// Correo saliente (lib/mail.js): Gmail de Google Workspace con cuenta de servicio, o Cloudflare.
// Google se imita reemplazando fetch: no sale nada a internet.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { sendMail, mailConfigured, mimeMessage, resetMailCache } from '../../src/lib/mail.js';
import { environmentOf } from '../../src/config/environment.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ACCOUNT = JSON.stringify({ type: 'service_account', client_email: 'solara-correo@proyecto.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const googleEnv = (extra = {}) => ({ APP_ENV: 'production', MAIL_PROVIDER: 'google', MAIL_FROM: 'info@solarafieldschool.com', GOOGLE_SERVICE_ACCOUNT: ACCOUNT, ...extra });
const message = { to: 'carlos@gmail.com', subject: 'Elige una nueva contraseña para Solara Field School', text: 'Hola, Carlos: https://x.test/login.html?restablecer=abc', html: '<p>Hola, Carlos</p>' };

const fromB64url = (value) => Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
let calls;
let replies;
const realFetch = globalThis.fetch;

beforeEach(() => {
    resetMailCache();
    calls = [];
    replies = {
        token: () => Response.json({ access_token: 'permiso-1', expires_in: 3600 }),
        send: () => Response.json({ id: 'm1' })
    };
    globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), init });
        return String(url).includes('oauth2') ? replies.token() : replies.send();
    };
});
afterEach(() => { globalThis.fetch = realFetch; });

const quietly = async (action) => {
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    try { return { result: await action(), errors }; } finally { console.error = original; }
};

test('elige el servicio: Google necesita la clave; Cloudflare, el binding; los dos necesitan remitente', () => {
    assert.equal(mailConfigured(googleEnv()), true);
    assert.equal(mailConfigured(googleEnv({ GOOGLE_SERVICE_ACCOUNT: '' })), false);
    assert.equal(mailConfigured(googleEnv({ MAIL_FROM: '' })), false);
    assert.equal(mailConfigured(googleEnv({ EMAIL: {}, GOOGLE_SERVICE_ACCOUNT: '' })), false, 'con Google elegido no cae en Cloudflare sin avisar');
    assert.equal(mailConfigured({ MAIL_PROVIDER: 'cloudflare', MAIL_FROM: 'info@x.test', EMAIL: {} }), true);
    assert.equal(environmentOf(googleEnv()).passwordRecovery, 'email');
    assert.equal(environmentOf(googleEnv({ GOOGLE_SERVICE_ACCOUNT: '' })).passwordRecovery, null, 'producción sin clave: recuperación desactivada');
});

test('Gmail: pide permiso firmado solo para enviar como info@ y envía el correo', async () => {
    assert.equal(await sendMail(googleEnv(), message), true);
    assert.equal(calls.length, 2);

    const assertion = new URLSearchParams(calls[0].init.body).get('assertion');
    const [header, claims, signature] = assertion.split('.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${header}.${claims}`);
    assert.ok(verifier.verify(publicKey, fromB64url(signature)), 'la firma corresponde a la clave de la cuenta de servicio');
    const payload = JSON.parse(fromB64url(claims));
    assert.equal(payload.iss, 'solara-correo@proyecto.iam.gserviceaccount.com');
    assert.equal(payload.sub, 'info@solarafieldschool.com');
    assert.equal(payload.scope, 'https://www.googleapis.com/auth/gmail.send', 'solo enviar: no puede leer el correo');

    assert.equal(calls[1].init.headers.Authorization, 'Bearer permiso-1');
    const raw = fromB64url(JSON.parse(calls[1].init.body).raw).toString('utf8');
    assert.match(raw, /^From: Solara Field School <info@solarafieldschool\.com>\r\n/);
    assert.match(raw, /\r\nTo: carlos@gmail\.com\r\n/);
    assert.match(raw, /Subject: =\?UTF-8\?B\?/, 'el asunto con acentos va codificado');
    const parts = [...raw.matchAll(/base64\r\n\r\n([\s\S]+?)\r\n--/g)].map((match) => Buffer.from(match[1].replace(/\r\n/g, ''), 'base64').toString('utf8'));
    assert.deepEqual(parts, [message.text, message.html]);
});

test('Gmail: reutiliza el permiso mientras dure', async () => {
    await sendMail(googleEnv(), message);
    await sendMail(googleEnv(), message);
    assert.equal(calls.filter((call) => call.url.includes('oauth2')).length, 1);
});

test('Gmail: si Google niega el permiso o rechaza el correo, queda el motivo en los registros y no se cae', async () => {
    replies.token = () => Response.json({ error: 'unauthorized_client', error_description: 'Client is unauthorized' }, { status: 401 });
    const denied = await quietly(() => sendMail(googleEnv(), message));
    assert.equal(denied.result, false);
    assert.match(denied.errors.join(), /GOOGLE_AUTH_FAILED.*unauthorized_client/);

    resetMailCache();
    replies.token = () => Response.json({ access_token: 'permiso-2', expires_in: 3600 });
    replies.send = () => Response.json({ error: { message: 'Invalid To header' } }, { status: 400 });
    const rejected = await quietly(() => sendMail(googleEnv(), message));
    assert.equal(rejected.result, false);
    assert.match(rejected.errors.join(), /GMAIL_SEND_FAILED.*Invalid To header/);

    const broken = await quietly(() => sendMail(googleEnv({ GOOGLE_SERVICE_ACCOUNT: '{no es json' }), message));
    assert.equal(broken.result, false);
    assert.match(broken.errors.join(), /GOOGLE_KEY_INVALID/);
    assert.equal([...denied.errors, ...rejected.errors, ...broken.errors].join().includes('PRIVATE KEY'), false, 'la clave nunca va a los registros');
});

test('Cloudflare sigue disponible con MAIL_PROVIDER "cloudflare"', async () => {
    const sent = [];
    const env = { MAIL_PROVIDER: 'cloudflare', MAIL_FROM: 'info@x.test', EMAIL: { send: async (m) => sent.push(m) } };
    assert.equal(await sendMail(env, message), true);
    assert.deepEqual(sent[0].from, { email: 'info@x.test', name: 'Solara Field School' });
    assert.equal(calls.length, 0);
});

test('el correo saluda por el primer nombre con mayúscula inicial', async () => {
    const { passwordResetMail } = await import('../../src/views/mail/passwordReset.js');
    assert.match(passwordResetMail({ name: 'carlos rebolledo', link: 'https://x.test', hours: 1, language: 'es' }).text, /^Hola, Carlos:/);
    assert.match(passwordResetMail({ name: 'ángela', link: 'https://x.test', hours: 1, language: 'en' }).text, /^Hi Ángela,/);
});

test('el correo de contraseña dice a quién escribir si algo falla (support@, alias de info@)', async () => {
    const { passwordResetMail } = await import('../../src/views/mail/passwordReset.js');
    const es = passwordResetMail({ name: 'Ana', link: 'https://x.test', hours: 1, language: 'es' });
    assert.match(es.text, /\n\n¿Necesitas ayuda\? Escribe a support@solarafieldschool\.com\.$/);
    assert.match(es.html, /¿Necesitas ayuda\? Escribe a support@solarafieldschool\.com\./);
    assert.match(passwordResetMail({ name: 'Ana', link: 'https://x.test', hours: 1, language: 'en' }).text, /Need help\? Email support@solarafieldschool\.com\.$/);
});

test('sin ajustes guardados, el pie y el pago muestran el correo de ayuda real', async () => {
    const { SETTING_DEFAULTS } = await import('../../src/models/Setting.js');
    assert.equal(SETTING_DEFAULTS.contactInfo.email, 'support@solarafieldschool.com');
    assert.equal(SETTING_DEFAULTS.discountContactEmail, 'support@solarafieldschool.com');
});

test('el mensaje MIME no deja meter cabeceras con saltos de línea', () => {
    const raw = mimeMessage({ from: 'info@x.test', name: 'Solara', to: 'a@b.c', subject: 'Hola\r\nBcc: otro@x.test', text: 't', html: 'h' });
    assert.equal(/\r\nBcc:/.test(raw), false);
});

test('cada envío queda registrado sin destinatario, y el panel cuenta las últimas 24 horas', async () => {
    const { createEnv, seed } = await import('../support/fakes.mjs');
    const { dashboard } = await import('../../src/services/AdminService.js');
    const env = createEnv(googleEnv());
    await seed(env, { users: [{ id: 'admin', role: 'admin' }, { id: 'eva', role: 'editor' }] });
    assert.equal(await sendMail(env, { ...message, kind: 'password_reset' }), true);
    replies.send = () => Response.json({ error: { message: 'Rate limit' } }, { status: 429 });
    await quietly(() => sendMail(env, message));
    // Un envío de hace dos días ya no cuenta.
    await env.DB.prepare("INSERT INTO mail_log (sent_at, kind, provider, ok) VALUES (?, 'password_reset', 'google', 1)").bind(new Date(Date.now() - 2 * 864e5).toISOString()).run();

    const rows = await env.DB.prepare('SELECT * FROM mail_log ORDER BY id').all();
    assert.deepEqual(rows.results.slice(0, 2).map((row) => [row.kind, row.provider, row.ok]), [['password_reset', 'google', 1], ['other', 'google', 0]]);
    assert.equal(JSON.stringify(rows.results).includes('carlos@gmail.com'), false, 'no guarda a quién se envió');

    const stats = await dashboard(env, { id: 'admin', role: 'admin' });
    assert.deepEqual(
        { sent: stats.mail.sent, failed: stats.mail.failed, limit: stats.mail.limit, remaining: stats.mail.remaining, configured: stats.mail.configured },
        { sent: 1, failed: 1, limit: 2000, remaining: 1999, configured: true }
    );
    assert.equal((await dashboard(env, { id: 'eva', role: 'editor' })).mail, undefined, 'el colaborador no lo ve');
    assert.equal((await dashboard(createEnv(googleEnv({ MAIL_DAILY_LIMIT: '500' })), { role: 'admin' })).mail.limit, 500);
});
