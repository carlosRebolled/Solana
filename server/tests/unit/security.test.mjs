// Cuentas y acceso ante usos malintencionados o simultáneos: límite de intentos, cuentas registradas con un
// correo ajeno, cambios de correo y de rol, y peticiones mal formadas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed, fakeRequest } from '../support/fakes.mjs';
import { readJson, networkOf } from '../../src/lib/http.js';
import { hashPassword, verifyPassword, sha256 } from '../../src/lib/crypto.js';
import { readCookie, currentUser, createSession } from '../../src/lib/auth.js';
import { login, register, requestPasswordReset, resetPassword } from '../../src/services/AccountService.js';
import * as users from '../../src/services/UserService.js';
import { updateUserRequest } from '../../src/requests/people.js';
import { update as updateUser } from '../../src/controllers/admin/UserController.js';
import { register as registerRoute, login as loginRoute, resetPassword as resetRoute } from '../../src/controllers/AccountController.js';
import worker from '../../src/index.js';
import { User } from '../../src/models/User.js';
import { TERMS_VERSION } from '../../src/config/legal.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const count = async (env, sql, ...binds) => (await one(env, sql, ...binds)).n;
const person = (email, extra = {}) => ({ firstName: 'Ana', lastName: 'Mora', email, password: 'clave-de-prueba-1', country: 'CR', language: 'es', ...extra });
const outcomes = async (promises) => (await Promise.allSettled(promises)).map((result) => (result.status === 'fulfilled' ? 200 : result.reason.status));
const total = (list, status) => list.filter((value) => value === status).length;

async function team() {
    const env = createEnv();
    await seed(env, { users: [{ id: 'admin', role: 'admin', password_hash: await hashPassword('clave-del-admin-1') }, { id: 'ana', email: 'ana@example.test', password_hash: await hashPassword('clave-de-ana-1') }] });
    return env;
}
const sessionOf = async (env, id, ip = '203.0.113.9') => (await createSession(env, new Request('http://localhost/', { headers: { 'CF-Connecting-IP': ip } }), id)).split(';')[0];
const post = (body, headers = {}) => new Request('http://localhost/', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Solara': '1', ...headers }, body });

// ---------- Peticiones mal formadas ----------

test('un cuerpo JSON que no es un objeto se rechaza con 400, no con un error del servidor', async () => {
    for (const body of ['null', '[]', '"texto"', '5', '{mal']) await assert.rejects(readJson(post(body)), { status: 400 }, body);
    assert.deepEqual(await readJson(post('{"a":1}')), { a: 1 });
    assert.deepEqual(await readJson(new Request('http://localhost/', { method: 'POST', headers: { 'Content-Type': 'application/json' } })), {});
});

test('una cookie mal codificada cuenta como si no hubiera sesión', async () => {
    const request = fakeRequest('http://localhost/', { headers: { Cookie: 'solara_session=%E0%A4%A' } });
    assert.equal(readCookie(request, 'solara_session'), null);
    assert.equal(await currentUser(createEnv(), request), null);
});

test('en producción, http:// se abre en https:// y no acepta datos; en tu computadora no cambia nada', async () => {
    const production = createEnv({ APP_ENV: 'production' });
    const page = await worker.fetch(new Request('http://solarafieldschool.com/curso.html?curso=campo'), production, {});
    assert.deepEqual([page.status, page.headers.get('Location')], [301, 'https://solarafieldschool.com/curso.html?curso=campo']);
    const data = await worker.fetch(new Request('http://solarafieldschool.com/api/auth/login', { method: 'POST', body: '{}' }), production, {});
    assert.equal(data.status, 403);
    for (const [env, origin] of [[createEnv(), 'http://solara.test'], [production, 'http://localhost:8787'], [production, 'http://127.0.0.1:8787'], [production, 'https://solarafieldschool.com']]) {
        assert.equal((await worker.fetch(new Request(`${origin}/api/health`), env, {})).status, 200, origin);
    }
});

// ---------- Límite de intentos ----------

test('la red de una dirección IPv6 es su bloque /64; en IPv4, la dirección completa', () => {
    assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:db8:1:2:bbbb:cccc:dddd:eeee'));
    assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
    assert.equal(networkOf('203.0.113.9'), '203.0.113.9');
    assert.notEqual(networkOf('203.0.113.9'), networkOf('203.0.113.10'));
});

test('mandar muchas contraseñas a la vez no evade el límite de 8 intentos', async () => {
    const env = await team();
    const tries = await outcomes(Array.from({ length: 24 }, (_, index) => login(env, '198.51.100.1', { email: 'ana@example.test', password: `incorrecta-${index}` })));
    assert.deepEqual([total(tries, 401), total(tries, 429)], [8, 16]);
    // Desde esa red tampoco entra con la contraseña correcta hasta que pase la espera; los rechazados no la alargan.
    await assert.rejects(login(env, '198.51.100.1', { email: 'ana@example.test', password: 'clave-de-ana-1' }), { status: 429 });
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM auth_attempts WHERE bucket = 'login:ana@example.test:198.51.100.1'"), 8);
    await env.DB.prepare("UPDATE auth_attempts SET at = '2026-01-01T00:00:00Z'").run();
    assert.equal((await login(env, '198.51.100.1', { email: 'ana@example.test', password: 'clave-de-ana-1' })).id, 'ana');
});

test('nadie puede dejar a otra persona sin entrar probando contraseñas desde muchas redes', async () => {
    const env = await team();
    await sessionOf(env, 'ana', '203.0.113.9');
    for (let network = 0; network < 60; network += 1) await login(env, `198.51.100.${network}`, { email: 'ana@example.test', password: 'incorrecta' }).catch(() => {});
    await assert.rejects(login(env, '198.51.100.200', { email: 'ana@example.test', password: 'incorrecta' }), { status: 429 });
    assert.equal((await login(env, '203.0.113.9', { email: 'ana@example.test', password: 'clave-de-ana-1' })).id, 'ana', 'desde su red de siempre sí entra');
});

test('un aula entera se puede registrar desde la misma red; probar correos que ya existen se corta a los 8', async () => {
    const env = await team();
    const created = await outcomes(Array.from({ length: 30 }, (_, index) => register(env, '198.51.100.7', person(`aula${index}@example.test`))));
    assert.equal(total(created, 200), 30);
    const known = await outcomes(Array.from({ length: 12 }, () => register(env, '198.51.100.8', person('ana@example.test'))));
    assert.deepEqual([total(known, 409), total(known, 429)], [8, 4]);
    // Dos registros a la vez con el mismo correo: uno se crea y el otro recibe el aviso de siempre.
    assert.deepEqual((await outcomes([1, 2].map((n) => register(env, `198.51.100.${20 + n}`, person('doble@example.test'))))).sort(), [200, 409]);
});

test('entrar con un correo sin cuenta hace el mismo cálculo que con una cuenta real', async () => {
    const prototype = Object.getPrototypeOf(crypto.subtle);
    const original = prototype.deriveBits;
    let calls = 0;
    prototype.deriveBits = function deriveBits(...args) { calls += 1; return original.apply(this, args); };
    try {
        for (const hash of [undefined, null, '', 'disabled$abc', 'pbkdf2$mal']) {
            calls = 0;
            assert.equal(await verifyPassword('cualquiera-1', hash), false);
            assert.equal(calls, 1, `con ${hash}`);
        }
    } finally { prototype.deriveBits = original; }
});

// ---------- Quién controla la cuenta ----------

test('registro con un código de invitación: dice si el código existía', async () => {
    const env = await team();
    await env.DB.prepare("UPDATE users SET referral_code = 'ANA23456' WHERE id = 'ana'").run();
    const send = async (email, ref) => (await registerRoute(post(JSON.stringify({ ...person(email), adult: true, acceptTerms: true, ref }), { 'CF-Connecting-IP': '198.51.100.30' }), env)).json();
    assert.equal((await send('uno@example.test', 'ANA23456')).referralApplied, true);
    assert.equal((await send('dos@example.test', 'NOEXISTE')).referralApplied, false);
    assert.equal('referralApplied' in (await send('tres@example.test', undefined)), false);
});

test('al cambiar el correo se cierran las sesiones, vencen los enlaces y el correo nuevo queda sin confirmar', async () => {
    const env = await team();
    await env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = 'ana'").run();
    await sessionOf(env, 'ana');
    const link = await users.createResetLink(env, 'https://x.test', 'ana', 'admin');
    const before = await User.find(env.DB, 'ana');
    await users.updateUser(env, 'ana', before, updateUserRequest({ email: 'nueva@example.test' }, before));
    assert.deepEqual({ ...await one(env, "SELECT email, email_verified FROM users WHERE id = 'ana'") }, { email: 'nueva@example.test', email_verified: 0 });
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = 'ana'"), 0);
    await assert.rejects(resetPassword(env, { token: new URL(link).searchParams.get('restablecer'), password: 'otra-clave-123' }), { status: 400 });
});

test('dar un rol del equipo a una cuenta sin confirmar cierra el acceso de quien la creó y entrega un enlace nuevo', async () => {
    const env = await team();
    await sessionOf(env, 'ana');
    await env.DB.prepare("INSERT INTO user_identities (provider, subject, user_id, email) VALUES ('google', 'g-1', 'ana', 'otra@example.test')").run();
    const admin = { Cookie: await sessionOf(env, 'admin') };
    const change = async (body) => (await updateUser(new Request('http://localhost/api/admin/users/ana', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...admin }, body: JSON.stringify(body) }), env, { id: 'ana' })).json();
    const { resetLink } = await change({ role: 'editor' });
    assert.ok(resetLink);
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = 'ana'"), 0);
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM user_identities WHERE user_id = 'ana'"), 0);
    await assert.rejects(login(env, '198.51.100.1', { email: 'ana@example.test', password: 'clave-de-ana-1' }), { status: 401 });
    await resetPassword(env, { token: new URL(resetLink).searchParams.get('restablecer'), password: 'clave-elegida-9' });
    assert.equal((await login(env, '198.51.100.1', { email: 'ana@example.test', password: 'clave-elegida-9' })).role, 'editor');
    // Una cuenta con el correo confirmado conserva su contraseña.
    await env.DB.prepare("UPDATE users SET role = 'student', email_verified = 1 WHERE id = 'ana'").run();
    assert.equal((await change({ role: 'editor' })).resetLink, undefined);
    assert.equal((await login(env, '198.51.100.1', { email: 'ana@example.test', password: 'clave-elegida-9' })).id, 'ana');
});

test('abrir el enlace que la propia persona pidió confirma su correo; uno entregado por administración no', async () => {
    const env = await team();
    const token = 'x'.repeat(43);
    for (const [createdBy, verified] of [['admin', 0], [null, 1]]) {
        await env.DB.prepare('DELETE FROM password_resets').run();
        await env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, created_by, expires_at) VALUES (?, 'ana', ?, '2999-01-01T00:00:00Z')").bind(await sha256(token), createdBy).run();
        await resetPassword(env, { token, password: 'otra-clave-123' });
        assert.equal((await User.find(env.DB, 'ana')).email_verified, verified);
    }
});

test('restablecer la contraseña quita la entrada con Google, Microsoft o Apple de quien abrió la cuenta sin confirmar el correo', async () => {
    const env = await team();
    const token = 'x'.repeat(43);
    const identities = () => count(env, "SELECT COUNT(*) AS n FROM user_identities WHERE user_id = 'ana'");
    for (const createdBy of [null, 'admin']) {
        await env.DB.prepare("UPDATE users SET email_verified = 0 WHERE id = 'ana'").run();
        await env.DB.prepare('DELETE FROM password_resets').run();
        await env.DB.prepare("INSERT INTO user_identities (provider, subject, user_id, email) VALUES ('microsoft', 'm-ajeno', 'ana', 'ana@example.test')").run();
        await env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, created_by, expires_at) VALUES (?, 'ana', ?, '2999-01-01T00:00:00Z')").bind(await sha256(token), createdBy).run();
        await resetPassword(env, { token, password: 'otra-clave-123' });
        assert.equal(await identities(), 0, String(createdBy));
    }
    // Con el correo ya confirmado, esa entrada es de la misma persona y se conserva.
    await env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = 'ana'").run();
    await env.DB.prepare('DELETE FROM password_resets').run();
    await env.DB.prepare("INSERT INTO user_identities (provider, subject, user_id, email) VALUES ('google', 'g-1', 'ana', 'ana@example.test')").run();
    await env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, 'ana', '2999-01-01T00:00:00Z')").bind(await sha256(token)).run();
    await resetPassword(env, { token, password: 'otra-clave-123' });
    assert.equal(await identities(), 1);
});

test('al cambiar el correo, el Google del correo anterior ya no entra; sin contraseña propia se entrega un enlace', async () => {
    const env = await team();
    const admin = { Cookie: await sessionOf(env, 'admin') };
    const change = async (email) => (await updateUser(new Request('http://localhost/api/admin/users/ana', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...admin }, body: JSON.stringify({ email }) }), env, { id: 'ana' })).json();
    const link = () => env.DB.prepare("INSERT INTO user_identities (provider, subject, user_id, email) VALUES ('google', 'g-viejo', 'ana', 'vieja@example.test')").run();
    await link();
    assert.deepEqual(await change('nueva@example.test'), { ok: true }, 'tiene su contraseña');
    assert.equal(await count(env, 'SELECT COUNT(*) AS n FROM user_identities'), 0);
    await link();
    await env.DB.prepare("UPDATE users SET password_hash = 'disabled$x' WHERE id = 'ana'").run();
    const { resetLink, reason } = await change('otra@example.test');
    assert.equal(reason, 'email');
    await resetPassword(env, { token: new URL(resetLink).searchParams.get('restablecer'), password: 'clave-elegida-9' });
    assert.equal((await login(env, '198.51.100.1', { email: 'otra@example.test', password: 'clave-elegida-9' })).id, 'ana');
});

test('restablecer la contraseña abre la sesión en ese dispositivo, aunque otra persona haya bloqueado el acceso', async () => {
    const env = await team();
    const home = { 'CF-Connecting-IP': '203.0.113.9' };
    for (let index = 0; index < 60; index += 1) await login(env, `red-${index % 8}`, { email: 'ana@example.test', password: 'incorrecta-1' }).catch(() => {});
    const enter = (password) => loginRoute(post(JSON.stringify({ email: 'ana@example.test', password }), home), env);
    await assert.rejects(enter('clave-de-ana-1'), { status: 429 });
    const token = 'x'.repeat(43);
    const reset = async () => {
        await env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, 'ana', '2999-01-01T00:00:00Z')").bind(await sha256(token)).run();
        return resetRoute(post(JSON.stringify({ token, password: 'clave-nueva-22' }), home), env);
    };
    const response = await reset();
    const Cookie = response.headers.get('Set-Cookie').split(';')[0];
    assert.equal((await response.json()).user.email, 'ana@example.test');
    assert.equal((await currentUser(env, fakeRequest('http://localhost/', { headers: { Cookie } }))).id, 'ana');
    assert.equal((await enter('clave-nueva-22')).status, 200, 'su red ya es conocida');
    // Una cuenta desactivada cambia su contraseña, pero no entra.
    await env.DB.prepare('DELETE FROM password_resets').run();
    await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE id = 'ana'").run();
    const closed = await reset();
    assert.deepEqual([await closed.json(), /solara_session=;/.test(closed.headers.get('Set-Cookie'))], [{ ok: true }, true]);
});

test('si alguien pide muchos enlaces para un correo ajeno, a la dueña se le dice que ya los tiene', async () => {
    const env = await team();
    const later = () => {};
    for (let index = 0; index < 8; index += 1) await requestPasswordReset(env, 'http://x.test', `red-${index}`, 'ana@example.test', later);
    await assert.rejects(requestPasswordReset(env, 'http://x.test', '198.51.100.1', 'ana@example.test', later), { status: 429, message: /Ya se pidieron varios enlaces/ });
});

test('dos administradores que se quitan el rol a la vez no dejan el panel sin administradores', async () => {
    const env = await team();
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = 'ana'").run();
    const demote = async (id) => { const before = await User.find(env.DB, id); return users.updateUser(env, id, before, updateUserRequest({ role: 'student' }, before)); };
    assert.deepEqual((await outcomes([demote('ana'), demote('admin')])).sort(), [200, 409]);
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'"), 1);
    // El único que queda puede cambiar su nombre, pero no borrarse.
    const { id } = await one(env, "SELECT id FROM users WHERE role = 'admin'");
    const before = await User.find(env.DB, id);
    await users.updateUser(env, id, before, updateUserRequest({ firstName: 'Nuevo', lastName: 'Nombre' }, before));
    assert.equal(await User.destroy(env.DB, id), false);
});

test('el primer administrador con el correo de una cuenta existente cierra todo acceso anterior', async () => {
    const env = createEnv();
    const intruder = await register(env, '198.51.100.1', person('escuela@example.test', { consent: { termsVersion: TERMS_VERSION, adult: true, marketing: false } }));
    await sessionOf(env, intruder.id);
    const id = await users.createFirstAdmin(env, { email: 'escuela@example.test', name: 'Dirección Solara', password: 'clave-de-la-escuela-1' });
    assert.equal(id, intruder.id);
    assert.equal(await count(env, 'SELECT COUNT(*) AS n FROM sessions'), 0);
    await assert.rejects(login(env, '198.51.100.1', { email: 'escuela@example.test', password: 'clave-de-prueba-1' }), { status: 401 });
    assert.equal((await login(env, '198.51.100.1', { email: 'escuela@example.test', password: 'clave-de-la-escuela-1' })).role, 'admin');
});

test('«¿Olvidaste tu contraseña?» responde antes de enviar el correo, exista o no la cuenta', async () => {
    const env = await team();
    const log = console.log;
    console.log = () => {};
    try {
        for (const [email, links] of [['ana@example.test', 1], ['nadie@example.test', 0]]) {
            const later = [];
            await env.DB.prepare('DELETE FROM password_resets').run();
            await requestPasswordReset(env, 'http://x.test', '198.51.100.1', email, (work) => { later.push(work); });
            assert.equal(later.length, 1, 'el envío queda para después');
            await Promise.all(later);
            assert.equal(await count(env, 'SELECT COUNT(*) AS n FROM password_resets'), links);
        }
    } finally { console.log = log; }
});
