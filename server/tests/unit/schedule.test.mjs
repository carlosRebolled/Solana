// Artículos programados: salen solos al llegar su hora, sin esperar a la tarea diaria, y duplicar siempre deja un borrador.
import { READY } from '../support/editorial.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { ScheduleProblem, isLive, isWaiting, postState, publishedAt, scheduleMoment, schoolParts } from '../../../site/js/schedule-rules.js';
import { copyId, copyTitles } from '../../../site/js/copy-rules.js';
import { plusDays, schoolDay } from '../../../site/js/call-rules.js';
import { inEnglish } from '../../../site/js/server-messages.js';

const NOW = Date.parse('2026-12-23T18:00:00Z'); // mediodía en Costa Rica
const LONG = 'Un texto con más de veinte letras para poder publicar.';

test('fecha: la hora es la de Costa Rica y se guarda en UTC', () => {
    assert.equal(scheduleMoment('2026-12-28', '08:00', { ahead: 90, now: NOW }), '2026-12-28T14:00:00.000Z');
    assert.equal(scheduleMoment('2026-12-28', '', { ahead: 90, now: NOW }), '2026-12-28T14:00:00.000Z', 'sin hora, a las 8');
    assert.deepEqual(schoolParts('2026-12-29T02:30:00.000Z'), { day: '2026-12-28', time: '20:30' });
});

test('fecha: lo que no se puede elegir dice por qué y en qué campo, en los dos idiomas', () => {
    const problem = (day, time) => { try { scheduleMoment(day, time, { ahead: 90, now: NOW }); return null; } catch (error) { assert.ok(error instanceof ScheduleProblem); assert.notEqual(inEnglish(error.message), error.message, error.message); return error.field; } };
    assert.equal(problem('', '08:00'), 'publish_on');
    assert.equal(problem('2026-02-30', '08:00'), 'publish_on');
    assert.equal(problem('2026-12-28', '25:00'), 'publish_time');
    assert.equal(problem('2026-12-22', '08:00'), 'publish_on');
    assert.equal(problem('2026-12-23', '11:59'), 'publish_time', 'hoy, a una hora que ya pasó');
    assert.equal(problem('2026-12-23', '12:01'), null);
    assert.equal(problem('2027-03-23', '08:00'), null, 'a 90 días');
    assert.equal(problem('2027-03-24', '08:00'), 'publish_on');
});

test('artículo: estado y fecha al guardar', () => {
    const [past, future] = ['2026-12-01T14:00:00.000Z', '2026-12-28T14:00:00.000Z'];
    const [live, waiting] = [{ status: 'published', published_at: past }, { status: 'published', published_at: future }];
    assert.deepEqual([postState(live, NOW), postState(waiting, NOW), postState({ status: 'draft' }, NOW), postState(null, NOW)], ['published', 'scheduled', 'draft', 'draft']);
    assert.deepEqual([isLive(live, NOW), isWaiting(live, NOW), isLive(waiting, NOW), isWaiting(waiting, NOW)], [true, false, false, true]);
    assert.equal(isLive(waiting, Date.parse(future)), true, 'a su hora ya salió');
    assert.equal(publishedAt(live, 'published', null, NOW), past, 'uno que ya salió conserva su fecha');
    assert.equal(publishedAt(live, 'draft', null, NOW), past);
    assert.equal(publishedAt(waiting, 'published', null, NOW), new Date(NOW).toISOString(), 'publicarlo ahora');
    assert.equal(publishedAt(waiting, 'draft', null, NOW), null, 'cancelado, pierde su fecha');
    assert.throws(() => publishedAt(live, 'scheduled', future, NOW), ScheduleProblem);
});

test('copia: nombre en los dos idiomas y una dirección que no se repite', () => {
    assert.deepEqual(copyTitles({ title_es: 'Aves', title_en: 'Birds' }), { title_es: 'Aves (copia)', title_en: 'Birds (copy)' });
    assert.equal(copyTitles({ title_es: 'x'.repeat(160), title_en: '' }).title_es.length, 160);
    assert.deepEqual([copyId('campo'), copyId('campo', 2), copyId('campo-copy-2', 3)], ['campo-copy', 'campo-copy-2', 'campo-copy-3']);
});

async function office() {
    const env = createEnv({ ASSETS: { fetch: async () => new Response('', { status: 404 }) } });
    await seed(env, { users: [{ id: 'ed', role: 'editor' }, { id: 'ana', role: 'student' }] });
    const cookies = {};
    for (const id of ['ed', 'ana']) cookies[id] = (await createSession(env, new Request('https://solara.test/'), id)).split(';')[0];
    const call = async (who, method, path, body) => {
        const response = await worker.fetch(new Request(`https://solara.test${path}`, { method, headers: { ...(cookies[who] ? { Cookie: cookies[who] } : {}), Origin: 'https://solara.test', 'X-Solara': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
        return { status: response.status, data: await response.json().catch(() => null) };
    };
    return { env, call };
}
const tomorrow = () => plusDays(schoolDay(Date.now()), 1);

test('artículo programado: no se ve hasta su hora y sale solo, sin la tarea diaria', async () => {
    const { env, call } = await office();
    const made = await call('ed', 'POST', '/api/admin/posts', { ...READY, title_en: 'Tide pools', body_en: LONG, status: 'scheduled', publish_on: tomorrow(), publish_time: '08:00' });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    assert.equal(made.data.published_at, `${tomorrow()}T14:00:00.000Z`);
    const site = async () => (await call(null, 'GET', '/api/posts')).data.posts.map((post) => post.id);
    assert.ok(!(await site()).includes('tide-pools'));
    await env.DB.prepare("UPDATE posts SET published_at = '2026-01-01T00:00:00.000Z' WHERE id = 'tide-pools'").run();
    assert.ok((await site()).includes('tide-pools'), 'llegó su hora');
});

test('artículo programado: se cambia la fecha, se cancela y se publica antes', async () => {
    const { call } = await office();
    const base = { ...READY, title_en: 'Tide pools', body_en: LONG };
    const put = (extra) => call('ed', 'PUT', '/api/admin/posts/tide-pools', { ...base, ...extra });
    await call('ed', 'POST', '/api/admin/posts', { ...base, status: 'scheduled', publish_on: tomorrow() });
    const moved = await put({ status: 'scheduled', publish_on: plusDays(tomorrow(), 5), publish_time: '18:30' });
    assert.equal(moved.data.published_at, `${plusDays(tomorrow(), 6)}T00:30:00.000Z`);
    assert.equal((await put({ status: 'draft' })).data.published_at, null);
    const now = await put({ status: 'published' });
    assert.ok(Date.parse(now.data.published_at) <= Date.now());
    const late = await put({ status: 'scheduled', publish_on: tomorrow() });
    assert.equal(late.status, 400, 'uno que ya salió no se programa');
    assert.equal(late.data.error.details?.field ?? late.data.error.field, 'status');
    assert.equal((await put({ status: 'scheduled', publish_on: '2020-01-01' })).status, 400);
});

test('artículo: duplicar deja un borrador de quien lo copia; una cuenta de estudiante no puede', async () => {
    const { env, call } = await office();
    await call('ed', 'POST', '/api/admin/posts', { ...READY, title_en: 'Tide pools', body_en: LONG, status: 'published', topic: 'biodiversidad', sources: 'Una fuente' });
    assert.equal((await call('ana', 'POST', '/api/admin/posts/tide-pools/duplicate')).status, 403);
    assert.equal((await call('ed', 'POST', '/api/admin/posts/no-existe/duplicate')).status, 404);
    assert.equal((await call('ed', 'POST', '/api/admin/posts/tide-pools/duplicate')).data.id, 'tide-pools-copy');
    assert.equal((await call('ed', 'POST', '/api/admin/posts/tide-pools-copy/duplicate')).data.id, 'tide-pools-copy-2');
    const copy = await env.DB.prepare("SELECT * FROM posts WHERE id = 'tide-pools-copy'").first();
    assert.deepEqual([copy.status, copy.published_at, copy.title_en, copy.body_en, copy.topic, copy.sources, copy.author_id], ['draft', null, 'Tide pools (copy)', LONG, 'biodiversidad', 'Una fuente', 'ed']);
});
