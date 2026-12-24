// Contraseñas del equipo dentro del panel: administración pone la de otra persona sin enlace, cada quien cambia la suya con la
// actual, y la contraseña nunca sale en una respuesta, en el registro de cambios ni en un aviso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { hashPassword } from '../../src/lib/crypto.js';
import { createResetLink } from '../../src/services/UserService.js';

const NEW = 'faro-lago-pino-4827';
const OLD = { jefa: 'clave-de-jefa-1', otra: 'clave-de-otra-1', edi: 'clave-de-edi-11', ana: 'clave-de-ana-11' };
const ROLES = { jefa: 'admin', otra: 'admin', edi: 'editor', ana: 'student' };

async function school() {
    const env = createEnv();
    await seed(env, { users: await Promise.all(Object.entries(ROLES).map(async ([id, role]) => ({ id, role, name: id, email: `${id}@x.test`, password_hash: await hashPassword(OLD[id]) }))) });
    await env.DB.prepare('UPDATE users SET email_verified = 1').run();
    return env;
}
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const count = async (env, sql, ...binds) => (await one(env, sql, ...binds)).n;
const sessions = (env, id) => count(env, 'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', id);
const open = async (env, id) => (await createSession(env, new Request('http://localhost/'), id)).split(';')[0];
async function call(env, cookie, method, path, body, headers = {}) {
    const response = await worker.fetch(new Request(`http://localhost${path}`, {
        method, headers: { 'X-Solara': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {})
    }), env, {});
    return { status: response.status, data: await response.json(), cookie: response.headers.get('Set-Cookie')?.split(';')[0] };
}
const signIn = async (env, id, password) => (await call(env, null, 'POST', '/api/auth/login', { email: id.includes('@') ? id : `${id}@x.test`, password })).status;
// Busca la contraseña (y su hash) en todo lo que queda escrito fuera de la cuenta.
async function assertSecret(env, password, ...answers) {
    const { results: log } = await env.DB.prepare('SELECT * FROM audit_log').all();
    const { results: notices } = await env.DB.prepare('SELECT * FROM notifications').all();
    const text = JSON.stringify([log, notices, answers]);
    assert.ok(!text.includes(password), 'la contraseña no sale en ningún lado');
    assert.ok(!text.includes('pbkdf2$'), 'su hash tampoco');
}

test('administración cambia la de un estudiante, un colaborador u otro administrador: entra con la nueva y no con la anterior', async () => {
    for (const id of ['ana', 'edi', 'otra']) {
        const env = await school();
        const admin = await open(env, 'jefa');
        await open(env, id);
        const link = await createResetLink(env, 'https://x.test', id, 'jefa');
        const answer = await call(env, admin, 'PUT', `/api/admin/users/${id}/password`, { password: NEW });
        assert.deepEqual([answer.status, answer.data], [200, { ok: true }], id);
        assert.equal(await sessions(env, id), 0, 'se cierran sus sesiones');
        assert.equal(await sessions(env, 'jefa'), 1, 'la de quien la cambió sigue abierta');
        const reused = await call(env, null, 'POST', '/api/auth/reset', { token: new URL(link).searchParams.get('restablecer'), password: 'otra-clave-123' });
        assert.equal(reused.status, 400, 'el enlace pendiente deja de servir');
        assert.deepEqual([await signIn(env, id, OLD[id]), await signIn(env, id, NEW)], [401, 200]);
        assert.deepEqual({ ...await one(env, "SELECT user_id, action, target, detail FROM audit_log WHERE action = 'user.password'") }, { user_id: 'jefa', action: 'user.password', target: id, detail: null });
        // Solo quien es estudiante tiene campana en el campus.
        const { results } = await env.DB.prepare('SELECT user_id, kind, title_en FROM notifications').all();
        assert.deepEqual(results.map((row) => ({ ...row })), id === 'ana' ? [{ user_id: 'ana', kind: 'password', title_en: 'The Solara team changed your password' }] : []);
        await assertSecret(env, NEW, answer.data, (await call(env, admin, 'GET', `/api/admin/users/${id}`)).data, (await call(env, admin, 'GET', '/api/admin/audit')).data);
    }
});

test('nadie más puede: ni colaboración, ni estudiantes, ni sin sesión; y la propia no se cambia por esa ruta', async () => {
    const env = await school();
    const put = async (who, id) => (await call(env, who && await open(env, who), 'PUT', `/api/admin/users/${id}/password`, { password: NEW }));
    assert.equal((await put(null, 'ana')).status, 401);
    for (const [who, id] of [['edi', 'ana'], ['edi', 'edi'], ['ana', 'edi'], ['jefa', 'jefa']]) assert.equal((await put(who, id)).status, 403, `${who} → ${id}`);
    assert.match((await put('jefa', 'jefa')).data.error.message, /Mi cuenta/);
    // Tampoco al guardar la propia ficha.
    assert.equal((await call(env, await open(env, 'jefa'), 'PUT', '/api/admin/users/jefa', { password: NEW })).status, 403);
    assert.equal((await put('jefa', 'nadie')).status, 404);
    for (const id of Object.keys(OLD)) assert.equal(await signIn(env, id, OLD[id]), 200, id);
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'user.password'"), 0);
});

test('la contraseña que pone administración cumple las mismas reglas que las demás', async () => {
    const env = await school();
    const admin = await open(env, 'jefa');
    for (const password of [undefined, '', 'corta-1', 'solo-letras-largas', '12345678901234', 'a1'.repeat(150)]) {
        const answer = await call(env, admin, 'PUT', '/api/admin/users/ana/password', { password });
        assert.deepEqual([answer.status, answer.data.error.details?.field], [400, 'password'], String(password));
    }
    const english = await call(env, admin, 'PUT', '/api/admin/users/ana/password', { password: 'corta-1' }, { 'X-Solara-Language': 'en' });
    assert.equal(english.data.error.message, 'The password must have at least 10 characters.');
    assert.equal(await signIn(env, 'ana', OLD.ana), 200);
});

test('cuenta nueva del equipo con su contraseña: entra de una vez, sin enlace', async () => {
    const env = await school();
    const admin = await open(env, 'jefa');
    for (const role of ['editor', 'admin', 'student']) {
        const answer = await call(env, admin, 'POST', '/api/admin/users', { firstName: 'Nora', lastName: 'Vega', email: `${role}@nueva.test`, role, password: NEW });
        assert.deepEqual([answer.status, answer.data.resetLink], [201, null], role);
        assert.equal(await signIn(env, `${role}@nueva.test`, NEW), 200);
        await assertSecret(env, NEW, answer.data);
    }
    // El enlace sigue disponible para quien lo prefiera.
    assert.match((await call(env, admin, 'POST', '/api/admin/users', { firstName: 'Leo', lastName: 'Paz', email: 'leo@nueva.test', role: 'editor' })).data.resetLink, /restablecer=/);
});

test('dar un rol del equipo a una cuenta sin confirmar: con la contraseña en el mismo paso no hace falta enlace', async () => {
    const env = await school();
    const admin = await open(env, 'jefa');
    await env.DB.prepare("UPDATE users SET email_verified = 0 WHERE id = 'ana'").run();
    await env.DB.prepare("INSERT INTO user_identities (provider, subject, user_id, email) VALUES ('google', 'g-1', 'ana', 'ajena@x.test')").run();
    await open(env, 'ana');
    const answer = await call(env, admin, 'PUT', '/api/admin/users/ana', { role: 'editor', password: NEW });
    assert.deepEqual([answer.status, answer.data], [200, { ok: true }]);
    assert.equal(await sessions(env, 'ana'), 0);
    assert.equal(await count(env, "SELECT COUNT(*) AS n FROM user_identities WHERE user_id = 'ana'"), 0, 'la entrada con Google de quien la creó tampoco sirve');
    assert.deepEqual([await signIn(env, 'ana', OLD.ana), await signIn(env, 'ana', NEW)], [401, 200]);
    const { results } = await env.DB.prepare('SELECT action, detail FROM audit_log ORDER BY id').all();
    assert.deepEqual(results.map((row) => [row.action, JSON.parse(row.detail)?.role]), [['user.update', 'editor'], ['user.password', undefined]]);
    await assertSecret(env, NEW, answer.data);
});

test('una contraseña que no vale no deja el cambio de rol a medias', async () => {
    const env = await school();
    const answer = await call(env, await open(env, 'jefa'), 'PUT', '/api/admin/users/ana', { role: 'editor', password: 'corta' });
    assert.equal(answer.status, 400);
    assert.equal((await one(env, "SELECT role FROM users WHERE id = 'ana'")).role, 'student');
});

test('quien se bloqueó por equivocarse entra de una vez con la contraseña que le pone administración', async () => {
    for (const [path, body] of [['/api/admin/users/edi/password', { password: NEW }], ['/api/admin/users/edi', { password: NEW, status: 'active' }]]) {
        const env = await school();
        const admin = await open(env, 'jefa');
        for (const id of ['edi', 'otra']) for (let i = 0; i < 9; i += 1) await signIn(env, id, 'equivocada-1');
        assert.deepEqual([await signIn(env, 'edi', OLD.edi), await signIn(env, 'otra', OLD.otra)], [429, 429]);
        assert.equal((await call(env, admin, 'PUT', path, body)).status, 200);
        assert.equal(await signIn(env, 'edi', NEW), 200, path);
        assert.equal(await signIn(env, 'otra', OLD.otra), 429, 'las demás cuentas siguen esperando');
    }
});

test('entrada con Google: con el correo confirmado se conserva junto a la contraseña nueva; sin confirmar, deja de servir', async () => {
    for (const verified of [1, 0]) {
        const env = await school();
        await env.DB.prepare("UPDATE users SET email_verified = ?, password_hash = 'disabled$abc' WHERE id = 'edi'").bind(verified).run();
        await env.DB.prepare("INSERT INTO user_identities (provider, subject, user_id, email) VALUES ('google', 'g-1', 'edi', 'edi@x.test')").run();
        assert.equal((await call(env, await open(env, 'jefa'), 'PUT', '/api/admin/users/edi/password', { password: NEW })).status, 200);
        assert.equal(await count(env, "SELECT COUNT(*) AS n FROM user_identities WHERE user_id = 'edi'"), verified);
        assert.equal(await signIn(env, 'edi', NEW), 200);
    }
});

test('cuenta desactivada: se le puede poner otra contraseña, pero no entra hasta que se active', async () => {
    const env = await school();
    const admin = await open(env, 'jefa');
    await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE id = 'edi'").run();
    assert.equal((await call(env, admin, 'PUT', '/api/admin/users/edi/password', { password: NEW })).status, 200);
    assert.equal(await signIn(env, 'edi', NEW), 403);
    await call(env, admin, 'PUT', '/api/admin/users/edi', { status: 'active' });
    assert.equal(await signIn(env, 'edi', NEW), 200);
});

test('el único administrador: nadie le cambia la contraseña por la ruta de otras personas y sigue entrando con la suya', async () => {
    const env = await school();
    await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE id = 'otra'").run();
    const admin = await open(env, 'jefa');
    assert.equal((await call(env, admin, 'PUT', '/api/admin/users/jefa/password', { password: NEW })).status, 403);
    assert.equal((await call(env, admin, 'PUT', '/api/admin/users/jefa', { role: 'editor', password: NEW })).status, 403);
    assert.deepEqual([await signIn(env, 'jefa', NEW), await signIn(env, 'jefa', OLD.jefa)], [401, 200]);
});

test('la propia: colaboración y administración la cambian con la actual, se cierran las demás sesiones y esta sigue', async () => {
    for (const id of ['edi', 'jefa']) {
        const env = await school();
        const here = await open(env, id);
        const phone = await open(env, id);
        const wrong = await call(env, here, 'POST', '/api/me/password', { current: 'no-es-esta-1', password: NEW });
        assert.deepEqual([wrong.status, wrong.data.error.details], [401, { field: 'current' }], 'dice que falló la actual, no que venció la sesión');
        assert.equal(await sessions(env, id), 2);
        const answer = await call(env, here, 'POST', '/api/me/password', { current: OLD[id], password: NEW });
        assert.equal(answer.status, 200);
        assert.equal((await call(env, phone, 'GET', '/api/admin/me')).status, 401);
        assert.equal((await call(env, answer.cookie, 'GET', '/api/admin/me')).data.user.id, id);
        assert.deepEqual([await signIn(env, id, OLD[id]), await signIn(env, id, NEW)], [401, 200]);
        await assertSecret(env, NEW, answer.data);
    }
});

test('el panel sabe si la cuenta tiene contraseña, sin recibir nada de ella', async () => {
    const env = await school();
    assert.deepEqual((await call(env, await open(env, 'edi'), 'GET', '/api/admin/me')).data.user, { id: 'edi', name: 'edi', email: 'edi@x.test', role: 'editor', hasPassword: true });
    await env.DB.prepare("UPDATE users SET password_hash = 'disabled$abc' WHERE id = 'edi'").run();
    assert.equal((await call(env, await open(env, 'edi'), 'GET', '/api/admin/me')).data.user.hasPassword, false);
});
