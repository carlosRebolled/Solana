// El chat del equipo con quien dirige y la lluvia de ideas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';

const PEOPLE = { dora: 'director', dino: 'director', ana: 'staff', beto: 'staff' };
async function setup() {
    const env = createEnv();
    await seed(env, { users: [...Object.keys(PEOPLE), 'eva'].map((id) => ({ id, name: `Persona ${id}` })) });
    const at = '2026-01-01T00:00:00.000Z';
    for (const id of ['roble', 'otro']) await env.DB.prepare('INSERT INTO organizations (id, name, plan, seats, join_code, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, id, 'pilot', 9, `t-${id}`, at).run();
    for (const [id, role] of Object.entries(PEOPLE)) await env.DB.prepare('INSERT INTO organization_members (organization_id, user_id, role, seat, joined_at) VALUES (?, ?, ?, ?, ?)').bind('roble', id, role, role === 'staff' ? 1 : 0, at).run();
    await env.DB.prepare('INSERT INTO organization_members (organization_id, user_id, role, seat, joined_at) VALUES (?, ?, ?, ?, ?)').bind('otro', 'eva', 'director', 0, at).run();
    const cookies = {};
    const call = async (who, method, path, body, org = 'roble') => {
        cookies[who] ??= (await createSession(env, new Request('http://localhost/'), who)).split(';')[0];
        const response = await worker.fetch(new Request(`http://localhost/api/me/organizations/${org}${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Solara': '1', Cookie: cookies[who] }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} });
        return { status: response.status, ...(await response.json()) };
    };
    const unread = async (who) => (await call(who, 'GET', '')).organization.unread;
    const notices = async (who, kind) => (await env.DB.prepare('SELECT * FROM notifications WHERE user_id = ? AND event_key LIKE ?').bind(who, `${kind}:%`).all()).results;
    return { env, call, unread, notices };
}

test('chat: cada persona habla con quienes dirigen y nadie más del equipo lo ve', async () => {
    const { call, unread, notices } = await setup();
    assert.equal((await call('ana', 'POST', '/messages/me', { body: 'Hola, ¿a qué hora llego?' })).status, 201);
    await call('ana', 'POST', '/messages/me', { body: 'El lunes' });
    assert.equal((await unread('dora')).messages, 2);
    assert.equal((await notices('dora', 'team_message')).length, 1, 'un aviso mientras no lo lea, no uno por mensaje');
    assert.equal((await notices('dino', 'team_message')).length, 1);

    const { threads } = await call('dora', 'GET', '/messages');
    assert.deepEqual(threads.map((row) => [row.id, row.unread, row.last?.body ?? null]), [['ana', 2, 'El lunes'], ['beto', 0, null]]);
    await call('dora', 'PUT', '/messages/ana/read');
    assert.equal((await unread('dora')).messages, 0);
    assert.equal((await unread('dino')).messages, 2, 'cada quien lleva su propia lectura');
    assert.equal((await call('dora', 'POST', '/messages/ana', { body: 'A las 8' })).status, 201);
    assert.equal((await unread('ana')).messages, 1);
    assert.deepEqual((await call('ana', 'GET', '/messages/me')).messages.map((row) => [row.body, row.mine, row.director]), [['Hola, ¿a qué hora llego?', true, false], ['El lunes', true, false], ['A las 8', false, true]]);

    // Ni otra persona del equipo ni otra organización.
    assert.equal((await call('beto', 'GET', '/messages/ana')).status, 404);
    assert.equal((await call('beto', 'POST', '/messages/ana', { body: 'x' })).status, 404);
    assert.equal((await call('beto', 'GET', '/messages')).status, 403);
    assert.equal((await call('eva', 'GET', '/messages/ana')).status, 404);
    assert.equal((await call('eva', 'GET', '/messages/ana', null, 'otro')).status, 404);
    assert.equal((await call('ana', 'POST', '/messages/me', { body: '   ' })).status, 400);
});

test('chat: lo anterior se pide por tandas y quien sale del equipo deja de verlo', async () => {
    const { env, call } = await setup();
    for (let n = 1; n <= 65; n += 1) await call('ana', 'POST', '/messages/me', { body: `m${n}` });
    const last = await call('ana', 'GET', '/messages/me');
    assert.deepEqual([last.more, last.messages.length, last.messages[0].body], [true, 60, 'm6']);
    const rest = await call('ana', 'GET', `/messages/me?before=${last.messages[0].id}`);
    assert.deepEqual([rest.more, rest.messages.map((row) => row.body)], [false, ['m1', 'm2', 'm3', 'm4', 'm5']]);
    await env.DB.prepare("UPDATE organization_members SET left_at = '2026-02-01' WHERE user_id = 'ana'").run();
    assert.equal((await call('ana', 'GET', '/messages/me')).status, 404);
    assert.equal((await call('dora', 'GET', '/messages/ana')).status, 404);
    assert.deepEqual((await call('dora', 'GET', '/messages')).threads.map((row) => row.id), ['beto']);
});

test('ideas: quien dirige publica y edita; todo el equipo la ve y comenta', async () => {
    const { call, unread, notices } = await setup();
    assert.equal((await call('ana', 'POST', '/ideas', { title: 'Fogata', body: '' })).status, 403);
    const { id, status } = await call('dora', 'POST', '/ideas', { title: '¿Qué hacemos si llueve?', body: 'Cuenten sus ideas' });
    assert.equal(status, 201);
    assert.deepEqual([(await unread('ana')).ideas, (await unread('dora')).ideas], [1, 0]);
    assert.equal((await notices('beto', 'team_idea')).length, 1);
    assert.deepEqual((await call('ana', 'GET', '/ideas')).ideas.map((row) => [row.id, row.comments, row.closed]), [[id, 0, false]]);
    assert.equal((await unread('ana')).ideas, 0, 'al entrar quedan vistas');

    const { id: mine } = await call('ana', 'POST', `/ideas/${id}/comments`, { body: 'Teatro' });
    await call('beto', 'POST', `/ideas/${id}/comments`, { body: 'Juegos de mesa' });
    assert.equal((await notices('dora', 'team_comment')).length, 1, 'uno al día por idea');
    const seen = (await call('beto', 'GET', `/ideas/${id}`)).idea;
    assert.deepEqual(seen.comments.map((row) => [row.body, row.author, row.mine]), [['Teatro', 'Persona ana', false], ['Juegos de mesa', 'Persona beto', true]]);

    // Cada quien cambia lo suyo; quien dirige puede borrar cualquiera.
    assert.equal((await call('beto', 'PUT', `/ideas/${id}/comments/${mine}`, { body: 'x' })).status, 404);
    assert.equal((await call('beto', 'DELETE', `/ideas/${id}/comments/${mine}`)).status, 404);
    assert.equal((await call('ana', 'PUT', `/ideas/${id}/comments/${mine}`, { body: 'Teatro de sombras' })).status, 200);
    assert.equal((await call('dora', 'DELETE', `/ideas/${id}/comments/${mine}`)).status, 200);

    assert.equal((await call('ana', 'PUT', `/ideas/${id}`, { title: 'Otra', body: '' })).status, 403);
    assert.equal((await call('dino', 'PUT', `/ideas/${id}`, { title: 'Días de lluvia', body: '', closed: true })).status, 200);
    const after = (await call('ana', 'GET', `/ideas/${id}`)).idea;
    assert.deepEqual([after.title, after.closed, after.edited, after.comments.length], ['Días de lluvia', true, true, 1]);
    assert.equal((await call('ana', 'POST', `/ideas/${id}/comments`, { body: 'Tarde' })).status, 409, 'cerrada ya no recibe comentarios');
    assert.equal((await call('eva', 'GET', `/ideas/${id}`)).status, 404);
    assert.equal((await call('eva', 'GET', `/ideas/${id}`, null, 'otro')).status, 404);
    assert.equal((await call('ana', 'DELETE', `/ideas/${id}`)).status, 403);
    assert.equal((await call('dora', 'DELETE', `/ideas/${id}`)).status, 200);
    assert.deepEqual((await call('ana', 'GET', '/ideas')).ideas, []);
});
