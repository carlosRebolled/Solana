// Configuración por entorno (config/environment.js) y lo que cambia en cada uno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { environmentOf } from '../../src/config/environment.js';
import { startCheckout } from '../../src/services/CheckoutService.js';
import { requestPasswordReset, resetPassword } from '../../src/services/AccountService.js';
import { siteData } from '../../src/controllers/PublicController.js';

test('sin APP_ENV, o con un valor desconocido, el servidor se comporta como producción', () => {
    assert.equal(environmentOf({}).name, 'production');
    assert.equal(environmentOf({ APP_ENV: 'Development' }).name, 'production');
    assert.equal(environmentOf({ APP_ENV: 'staging' }).name, 'production');
    assert.equal(environmentOf({ APP_ENV: 'development' }).name, 'development');
});

test('los pagos simulados solo existen en desarrollo y con DEMO_PAYMENTS = "true"', () => {
    assert.equal(environmentOf({ APP_ENV: 'development', DEMO_PAYMENTS: 'true' }).demoPayments, true);
    assert.equal(environmentOf({ APP_ENV: 'development', DEMO_PAYMENTS: 'false' }).demoPayments, false);
    assert.equal(environmentOf({ APP_ENV: 'production', DEMO_PAYMENTS: 'true' }).demoPayments, false, 'producción los ignora aunque alguien active la variable');
});

test('«¿Olvidaste tu contraseña?»: en desarrollo va a la terminal; en producción por correo solo si está configurado', () => {
    assert.equal(environmentOf({ APP_ENV: 'development' }).passwordRecovery, 'console');
    assert.equal(environmentOf({ APP_ENV: 'production' }).passwordRecovery, null);
    assert.equal(environmentOf({ APP_ENV: 'production', EMAIL: {}, MAIL_FROM: '' }).passwordRecovery, null, 'sin remitente no hay correo');
    assert.equal(environmentOf({ APP_ENV: 'production', MAIL_FROM: 'no-responder@x.test' }).passwordRecovery, null, 'sin binding no hay correo');
    assert.equal(environmentOf({ APP_ENV: 'production', EMAIL: {}, MAIL_FROM: 'no-responder@x.test' }).passwordRecovery, 'email');
});

// Imita el binding `send_email` de Cloudflare: guarda lo enviado o falla con un código.
const fakeMailer = (failWith) => {
    const sent = [];
    return { sent, send: async (message) => {
        if (failWith) throw Object.assign(new Error('falló'), { code: failWith });
        sent.push(message);
        return { messageId: `m-${sent.length}` };
    } };
};

async function shop(vars) {
    const env = createEnv(vars);
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo' }],
        users: [{ id: 'ana', email: 'ana@example.test' }, { id: 'baja', email: 'baja@example.test', status: 'disabled' }]
    });
    return env;
}

const buyer = { name: 'Ana', email: 'ana@example.test', country: 'CR' };

test('en producción no se puede pagar con «Simular pago aprobado» aunque DEMO_PAYMENTS sea "true"', async () => {
    const production = await shop({ APP_ENV: 'production', DEMO_PAYMENTS: 'true' });
    await assert.rejects(startCheckout(production, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo'] }), { status: 403 });
    const development = await shop({ DEMO_PAYMENTS: 'true' });
    assert.equal((await startCheckout(development, { id: 'ana' }, { method: 'demo', buyer, courses: ['campo'] })).status, 'pending');
});

// Captura lo que el servidor escribe en la terminal.
async function captureLog(action) {
    const lines = [];
    const original = console.log;
    console.log = (...args) => lines.push(args.join(' '));
    try { await action(); } finally { console.log = original; }
    return lines;
}

test('desarrollo: el enlace llega por la terminal, dura 1 hora y sirve para elegir la contraseña', async () => {
    const env = await shop();
    const lines = await captureLog(() => requestPasswordReset(env, 'http://127.0.0.1:8787', '1.1.1.1', 'ana@example.test'));
    const link = lines.join('\n').match(/http:\/\/127\.0\.0\.1:8787\/login\.html\?restablecer=\S+/)?.[0];
    assert.ok(link, 'el enlace aparece en la terminal');
    const reset = await env.DB.prepare("SELECT expires_at FROM password_resets WHERE user_id = 'ana'").first();
    const minutes = (Date.parse(reset.expires_at) - Date.now()) / 60000;
    assert.ok(minutes > 55 && minutes <= 60, `vence en una hora (${minutes.toFixed(1)} min)`);
    await resetPassword(env, { token: new URL(link).searchParams.get('restablecer'), password: 'nueva-clave-123' });
});

test('no revela qué correos existen: con un correo desconocido o una cuenta desactivada no pasa nada', async () => {
    const env = await shop();
    for (const email of ['nadie@example.test', 'baja@example.test']) {
        const lines = await captureLog(() => requestPasswordReset(env, 'http://x.test', '1.1.1.1', email));
        assert.equal(lines.length, 0);
    }
    assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM password_resets').first()).n, 0);
});

test('no se puede inundar un correo con enlaces (8 cada 15 minutos)', async () => {
    const env = await shop();
    await captureLog(async () => {
        for (let attempt = 0; attempt < 8; attempt += 1) await requestPasswordReset(env, 'http://x.test', `10.0.0.${attempt}`, 'ana@example.test');
    });
    await assert.rejects(requestPasswordReset(env, 'http://x.test', '10.0.0.99', 'ana@example.test'), { status: 429 });
});

test('producción: sin servicio de correo, la recuperación responde que no está activa', async () => {
    const env = await shop({ APP_ENV: 'production' });
    await assert.rejects(requestPasswordReset(env, 'https://x.test', '1.1.1.1', 'ana@example.test'), { status: 503 });
});

test('producción con correo: llega un correo en el idioma de la cuenta con un enlace que sirve', async () => {
    const EMAIL = fakeMailer();
    const env = await shop({ APP_ENV: 'production', EMAIL, MAIL_FROM: 'no-responder@x.test' });
    await env.DB.prepare("UPDATE users SET full_name = 'Ana <b>Mora</b>', language = 'en' WHERE id = 'ana'").run();
    const lines = await captureLog(() => requestPasswordReset(env, 'https://x.test', '1.1.1.1', 'ana@example.test'));
    assert.equal(lines.length, 0, 'en producción el enlace no se escribe en los registros');
    assert.equal(EMAIL.sent.length, 1);
    const [mail] = EMAIL.sent;
    assert.deepEqual(mail.from, { email: 'no-responder@x.test', name: 'Solara Field School' });
    assert.equal(mail.to, 'ana@example.test');
    assert.match(mail.subject, /Choose a new password/);
    assert.match(mail.text, /expires in 1 hour/);
    assert.equal(mail.html.includes('<b>Mora'), false, 'el nombre se escapa en el HTML');
    const link = mail.text.match(/https:\/\/x\.test\/login\.html\?restablecer=\S+/)?.[0];
    assert.ok(link);
    assert.ok(mail.html.includes(link), 'el botón lleva el mismo enlace');
    await resetPassword(env, { token: new URL(link).searchParams.get('restablecer'), password: 'nueva-clave-123' });
});

test('producción con correo: no se envía nada a correos sin cuenta, y un fallo del envío no cambia la respuesta', async () => {
    const EMAIL = fakeMailer();
    const env = await shop({ APP_ENV: 'production', EMAIL, MAIL_FROM: 'no-responder@x.test' });
    for (const email of ['nadie@example.test', 'baja@example.test']) await requestPasswordReset(env, 'https://x.test', '1.1.1.1', email);
    assert.equal(EMAIL.sent.length, 0);

    const broken = await shop({ APP_ENV: 'production', EMAIL: fakeMailer('E_SENDER_DOMAIN_NOT_CONFIGURED'), MAIL_FROM: 'no-responder@x.test' });
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    try { await requestPasswordReset(broken, 'https://x.test', '1.1.1.1', 'ana@example.test'); } finally { console.error = original; }
    assert.match(errors.join('\n'), /E_SENDER_DOMAIN_NOT_CONFIGURED/, 'el motivo queda en los registros del Worker');
    assert.equal(errors.join('\n').includes('restablecer='), false, 'el enlace nunca se escribe en los registros');
});

test('desarrollo con MAIL_FROM: además del enlace en la terminal, se envía el correo (simulado por wrangler dev)', async () => {
    assert.equal(environmentOf({ APP_ENV: 'development' }).recoveryMail, false, 'sin MAIL_FROM, solo la terminal');
    const EMAIL = fakeMailer();
    const env = await shop({ EMAIL, MAIL_FROM: 'no-responder@x.test' });
    const lines = await captureLog(() => requestPasswordReset(env, 'http://127.0.0.1:8787', '1.1.1.1', 'ana@example.test'));
    assert.match(lines.join('\n'), /restablecer=/);
    assert.equal(EMAIL.sent.length, 1);
    assert.match(EMAIL.sent[0].subject, /Elige una nueva contraseña/);
});

test('el sitio recibe el entorno y si la recuperación de contraseña está disponible', async () => {
    for (const [vars, expected] of [[{}, ['development', true, false]], [{ APP_ENV: 'production', DEMO_PAYMENTS: 'true' }, ['production', false, false]], [{ DEMO_PAYMENTS: 'true' }, ['development', true, true]]]) {
        const env = await shop(vars);
        const data = await (await siteData(new Request('http://x.test/api/site-data'), env)).json();
        assert.deepEqual([data.environment, data.passwordRecovery, data.payments.demo], expected);
    }
});
