// Sesiones abiertas de la propia cuenta: cada persona ve y cierra solo las suyas, y nunca sale nada que sirva para entrar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { describeDevice } from '../../src/lib/device.js';

const AGENTS = {
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    tablet: 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Safari/537.36'
};
const openIn = async (env, user, agent = '') => (await createSession(env, new Request('http://localhost/', { headers: { 'User-Agent': agent } }), user)).split(';')[0];
async function call(env, cookie, method = 'GET', path = '/api/me/sessions', headers = {}) {
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { 'X-Solara': '1', ...(cookie ? { Cookie: cookie } : {}), ...headers } }), env, {});
    return { status: response.status, data: await response.json() };
}
async function school() {
    const env = createEnv();
    await seed(env, { users: [{ id: 'ana', name: 'Ana' }, { id: 'beto', name: 'Beto' }] });
    return env;
}
const total = async (env, user) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').bind(user).first()).n;

test('lista las sesiones propias, la de este navegador primero, sin token, hash, dirección ni User-Agent', async () => {
    const env = await school();
    const phone = await openIn(env, 'ana', AGENTS.iphone);
    const here = await openIn(env, 'ana', AGENTS.windows);
    await openIn(env, 'beto', AGENTS.tablet);
    await env.DB.prepare("UPDATE sessions SET ip = '203.0.113.9', last_seen_at = '2026-12-20T10:00:00.000Z' WHERE user_agent LIKE '%iPhone%'").run();
    const { status, data } = await call(env, here);
    assert.equal(status, 200);
    assert.deepEqual(data.sessions.map(({ id, createdAt, lastSeenAt, ...rest }) => rest), [
        { current: true, browser: 'Chrome', system: 'Windows', kind: 'computer' }, { current: false, browser: 'Safari', system: 'iPhone', kind: 'phone' }
    ]);
    assert.equal(data.sessions[1].lastSeenAt, '2026-12-20T10:00:00.000Z');
    const { results } = await env.DB.prepare('SELECT token_hash FROM sessions').all();
    const text = JSON.stringify(data);
    for (const secret of [...results.map((row) => row.token_hash), ...[phone, here].map((cookie) => cookie.split('=')[1]), '203.0.113.9', 'Mozilla']) assert.ok(!text.includes(secret), secret);
});

test('una sesión vencida no sale en la lista', async () => {
    const env = await school();
    await openIn(env, 'ana', AGENTS.iphone);
    await env.DB.prepare("UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z'").run();
    const here = await openIn(env, 'ana', AGENTS.windows);
    assert.equal((await call(env, here)).data.sessions.length, 1);
});

test('cerrar una: deja de servir en ese aparato y las demás siguen', async () => {
    const env = await school();
    const phone = await openIn(env, 'ana', AGENTS.iphone);
    const here = await openIn(env, 'ana', AGENTS.windows);
    const { sessions } = (await call(env, here)).data;
    const other = sessions.find((row) => !row.current);
    assert.equal((await call(env, here, 'DELETE', `/api/me/sessions/${other.id}`)).status, 200);
    assert.equal((await call(env, phone)).status, 401);
    assert.equal((await call(env, here)).data.sessions.length, 1);
    const again = await call(env, here, 'DELETE', `/api/me/sessions/${other.id}`, { 'X-Solara-Language': 'en' });
    assert.deepEqual([again.status, again.data.error.message], [404, 'That session is no longer open.']);
});

test('la de este navegador no se cierra por aquí, y la de otra persona no existe', async () => {
    const env = await school();
    const ana = await openIn(env, 'ana', AGENTS.windows);
    const beto = await openIn(env, 'beto', AGENTS.tablet);
    const [mine] = (await call(env, ana)).data.sessions;
    const [his] = (await call(env, beto)).data.sessions;
    assert.equal((await call(env, ana, 'DELETE', `/api/me/sessions/${mine.id}`)).status, 400);
    assert.equal((await call(env, ana, 'DELETE', `/api/me/sessions/${his.id}`)).status, 404);
    assert.deepEqual([await total(env, 'ana'), await total(env, 'beto')], [1, 1]);
});

test('cerrar las demás: solo queda la de este navegador, y no toca las de otras personas', async () => {
    const env = await school();
    await openIn(env, 'ana', AGENTS.iphone);
    await openIn(env, 'ana', AGENTS.tablet);
    const here = await openIn(env, 'ana', AGENTS.windows);
    await openIn(env, 'beto');
    const { status, data } = await call(env, here, 'DELETE');
    assert.deepEqual([status, data], [200, { ok: true, closed: 2 }]);
    assert.deepEqual((await call(env, here)).data.sessions.map((row) => row.current), [true]);
    assert.equal(await total(env, 'beto'), 1);
});

test('sin sesión no responde, y sin la cabecera del sitio no cierra nada', async () => {
    const env = await school();
    for (const [method, path] of [['GET'], ['DELETE'], ['DELETE', '/api/me/sessions/abc']]) assert.equal((await call(env, null, method, path)).status, 401);
    const here = await openIn(env, 'ana');
    await openIn(env, 'ana');
    const response = await worker.fetch(new Request('http://localhost/api/me/sessions', { method: 'DELETE', headers: { Cookie: here } }), env, {});
    assert.equal(response.status, 403);
    assert.equal(await total(env, 'ana'), 2);
});

test('el aparato se reconoce por aproximación, y uno desconocido no se inventa', () => {
    assert.deepEqual(describeDevice(AGENTS.tablet), { browser: 'Samsung Internet', system: 'Android', kind: 'tablet' });
    assert.deepEqual(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0'), { browser: 'Firefox', system: 'macOS', kind: 'computer' });
    assert.deepEqual(describeDevice(`${AGENTS.windows} Edg/140.0.0.0`), { browser: 'Microsoft Edge', system: 'Windows', kind: 'computer' });
    for (const unknown of [null, '', 'curl/8.0']) assert.deepEqual(describeDevice(unknown), { browser: null, system: null, kind: null });
});
