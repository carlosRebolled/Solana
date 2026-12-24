// Trabajo en equipo del panel (migración 0017): tareas, agenda, notas con autor y fecha, y lo que se pasa a la administración
// con su motivo y su respuesta, en mensajes y en el chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { schoolToday } from '../../src/lib/courseSale.js';

const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
const day = (days) => schoolToday(new Date(Date.now() + days * 864e5));

async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo', title: 'Diseño de campo' }, { id: 'aves', topic: 'campo', title: 'Aves', status: 'coming_soon', launch_date: day(5) }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'beto', name: 'Beto' }, { id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor', name: 'Edi' }, { id: 'otra', role: 'editor', name: 'Otra' }].map((user) => ({ email: `${user.id}@example.test`, ...user }))
    });
    await run(env, "INSERT INTO feedback (id, kind, status, name, email, message, created_at) VALUES ('m1', 'pregunta', 'new', 'Laura', 'laura@example.test', 'Quiero un reembolso', '2026-12-01T12:00:00Z'), ('m2', 'pregunta', 'new', NULL, NULL, 'Hola', '2026-12-02T12:00:00Z')");
    await run(env, "INSERT INTO posts (id, status, topic, title_es, title_en, author_id) VALUES ('nota', 'draft', 'campo', 'Libreta', 'Notebook', 'edi')");
    return env;
}
const cookies = new WeakMap();
async function api(env, user, method, path, body, headers = {}) {
    if (!cookies.has(env)) cookies.set(env, {});
    const known = cookies.get(env);
    known[user] ??= (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    const response = await worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: known[user], ...headers }, body: body && JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: response.status, ...(await response.json()) };
}
async function chatFrom(env, user, body) {
    await api(env, user, 'POST', '/api/me/chat/messages', { body, clientId: `${user}-${Math.random().toString(36).slice(2, 12)}` });
    return (await all(env, 'SELECT id FROM chats WHERE user_id = ?', user))[0].id;
}
const actions = async (env, like) => (await all(env, 'SELECT action, target FROM audit_log WHERE action LIKE ? ORDER BY id', like)).map((row) => `${row.action} ${row.target}`);

test('tareas: las crea cualquiera del equipo para cualquiera, y cada quien ve las suyas y las que no tienen responsable', async () => {
    const env = await school();
    assert.equal((await api(env, 'ana', 'GET', '/api/admin/tasks')).status, 403);
    assert.equal((await api(env, 'ana', 'POST', '/api/admin/tasks', { title: 'Nada' })).status, 403);
    const make = async (user, body) => (await api(env, user, 'POST', '/api/admin/tasks', body)).task;
    const video = await make('edi', { title: '  Subir   el video ', detail: 'Clase 3', due_on: day(2), assigned_to: 'jefa', link: { type: 'course', id: 'campo' } });
    assert.deepEqual([video.title, video.assignee, video.link, video.author, video.forMe], ['Subir el video', { id: 'jefa', name: 'Jefa' }, { type: 'course', id: 'campo', title: 'Diseño de campo', title_en: 'Diseño de campo' }, 'Edi', false]);
    await make('jefa', { title: 'De cualquiera' });
    await make('jefa', { title: 'Vencida', due_on: day(-1), assigned_to: 'edi' });
    const edi = await api(env, 'edi', 'GET', '/api/admin/tasks');
    assert.deepEqual([edi.tasks.map((row) => row.title), edi.counts], [['Vencida', 'De cualquiera'], { mine: 2, all: 3, done: 0 }], 'primero lo que vence; sin fecha, al final');
    assert.deepEqual(edi.team, [{ id: 'edi', name: 'Edi', role: 'editor' }, { id: 'jefa', name: 'Jefa', role: 'admin' }, { id: 'otra', name: 'Otra', role: 'editor' }]);
    assert.ok(!JSON.stringify(edi).includes('@'), 'del equipo se ven los nombres, nunca los correos');
    const desk = await api(env, 'edi', 'GET', '/api/admin/desk');
    assert.deepEqual([desk.open, desk.late, desk.tasks.map((row) => row.title), 'waiting' in desk], [2, 1, ['Vencida', 'De cualquiera'], false]);
});

test('tareas: lo que se escribe se revisa, y no se enlaza ni se asigna a lo que no existe', async () => {
    const env = await school();
    const fails = async (body) => { const { status, error } = await api(env, 'edi', 'POST', '/api/admin/tasks', body); return [status, error.details?.field]; };
    assert.deepEqual(await fails({ title: ' ' }), [400, 'title']);
    assert.deepEqual(await fails({ title: 'Con fecha rara', due_on: '2026-13-40' }), [400, 'due_on']);
    assert.deepEqual(await fails({ title: 'A una estudiante', assigned_to: 'ana' }), [400, 'assigned_to']);
    assert.deepEqual(await fails({ title: 'A un curso borrado', link: { type: 'course', id: 'nada' } }), [400, 'link']);
    assert.deepEqual(await fails({ title: 'Sobre una persona', link: { type: 'user', id: 'ana' } }), [400, 'link']);
});

test('tareas: cada quien cambia y borra las que creó, la administración todas, y cualquiera las marca como hechas', async () => {
    const env = await school();
    const { task } = await api(env, 'edi', 'POST', '/api/admin/tasks', { title: 'Revisar', assigned_to: 'otra' });
    const path = `/api/admin/tasks/${task.id}`;
    assert.equal((await api(env, 'otra', 'PUT', path, { title: 'Otra cosa' })).status, 403);
    assert.equal((await api(env, 'otra', 'DELETE', path)).status, 403);
    assert.equal((await api(env, 'otra', 'PUT', `${path}/done`, { done: true })).task.finisher, 'Otra');
    assert.equal((await api(env, 'jefa', 'PUT', `${path}/done`, { done: true })).task.finisher, 'Otra', 'marcarla otra vez no cambia quién la terminó');
    assert.equal((await api(env, 'edi', 'PUT', `${path}/done`, { done: false })).task.done_at, null);
    const saved = await api(env, 'jefa', 'PUT', path, { title: 'Revisar bien', assigned_to: 'otra', updated_at: 'otra-fecha' });
    assert.deepEqual([saved.status, saved.error.code], [409, 'stale']);
    assert.equal((await api(env, 'jefa', 'PUT', path, { title: 'Revisar bien', assigned_to: '' })).task.assignee, null);
    assert.equal((await api(env, 'edi', 'DELETE', path)).status, 200);
    assert.equal((await api(env, 'edi', 'DELETE', path)).status, 404);
    assert.deepEqual(await actions(env, 'task.%'), ['create', 'done', 'reopen', 'update', 'delete'].map((action) => `task.${action} ${task.id}`));
});

test('tareas: si la persona deja el equipo, la tarea queda para cualquiera; si se borra el curso, la tarea sigue', async () => {
    const env = await school();
    const { task } = await api(env, 'edi', 'POST', '/api/admin/tasks', { title: 'Libreta', assigned_to: 'otra', link: { type: 'post', id: 'nota' } });
    await run(env, "DELETE FROM users WHERE id = 'otra'");
    await run(env, "DELETE FROM posts WHERE id = 'nota'");
    const [row] = (await api(env, 'edi', 'GET', '/api/admin/tasks')).tasks;
    assert.deepEqual([row.id, row.assignee, row.link], [task.id, null, { type: 'post', id: 'nota', title: null, title_en: null }]);
    // El enlace a lo que ya no existe no impide corregir el resto.
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/tasks/${task.id}`, { title: 'Libreta 2', link: { type: 'post', id: 'nota' } })).status, 200);
});

test('agenda: aperturas, avisos del equipo con fecha, artículos por su día en Costa Rica, tareas y borradores aparte', async () => {
    const env = await school();
    await run(env, "INSERT INTO posts (id, status, topic, title_es, title_en, published_at) VALUES ('noche', 'published', 'campo', 'De noche', 'At night', '2027-03-11T03:00:00.000Z')");
    await run(env, "UPDATE courses SET launch_date = '2027-03-31' WHERE id = 'aves'");
    await run(env, "UPDATE courses SET launch_date = '2027-04-01' WHERE id = 'campo'");
    const notice = (id, audience, kind, withdrawn) => run(env, "INSERT INTO notifications (id, event_key, kind, audience, user_id, title_es, title_en, body_es, body_en, event_on, event_time, withdrawn_at, created_at) VALUES (?, ?, ?, ?, ?, 'Charla', 'Talk', 'x', 'x', '2027-03-15', '18:00', ?, '2027-03-01T00:00:00Z')", id, id, kind, audience, audience === 'user' ? 'ana' : null, withdrawn);
    await notice('n1', 'all', 'notice', null);
    await notice('n2', 'user', 'notice', null);
    await notice('n3', 'all', 'notice', '2027-03-02T00:00:00Z');
    await api(env, 'edi', 'POST', '/api/admin/tasks', { title: 'Preparar la charla', due_on: '2027-03-14' });
    const found = await api(env, 'edi', 'GET', '/api/admin/agenda?from=2027-03-01&to=2027-03-31');
    assert.deepEqual(found.items.map((item) => [item.date, item.type, item.id].join(' ')).map((line) => line.replace(/task .*/, 'task')), ['2027-03-10 post noche', '2027-03-14 task', '2027-03-15 notice n1', '2027-03-31 course aves']);
    assert.deepEqual(found.drafts.map((row) => [row.id, row.author]), [['nota', 'Edi']]);
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/agenda?from=2027-01-01&to=2028-01-01')).status, 400);
    assert.equal((await api(env, 'ana', 'GET', '/api/admin/agenda?from=2027-03-01&to=2027-03-31')).status, 403);
});

test('notas: con autor y fecha, en mensajes, chats, cursos y artículos; nunca sobre una persona', async () => {
    const env = await school();
    const chat = await chatFrom(env, 'ana', 'Hola');
    for (const [type, id] of [['feedback', 'm1'], ['chat', chat], ['course', 'campo'], ['post', 'nota']]) {
        const saved = await api(env, 'edi', 'POST', '/api/admin/notes', { type, id, body: 'Primera\r\nlínea' });
        assert.deepEqual([saved.status, saved.notes.map((note) => [note.body, note.author, note.mine, note.canDelete])], [201, [['Primera\nlínea', 'Edi', true, true]]], type);
        assert.equal((await api(env, 'edi', 'POST', '/api/admin/notes', { type, id: 'nada', body: 'x' })).status, 404, type);
    }
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/notes', { type: 'user', id: 'ana', body: 'x' })).status, 400);
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/notes', { type: 'chat', id: chat, body: '  ' })).error.message, 'Escribe la nota.');
    assert.equal((await api(env, 'ana', 'GET', `/api/admin/notes?type=chat&id=${chat}`)).status, 403);

    const { notes: [note] } = await api(env, 'otra', 'POST', '/api/admin/notes', { type: 'chat', id: chat, body: 'Segunda' });
    assert.equal((await api(env, 'otra', 'DELETE', `/api/admin/notes/${note.id}`)).status, 403);
    assert.deepEqual((await api(env, 'jefa', 'DELETE', `/api/admin/notes/${note.id}`)).notes.map((row) => row.body), ['Segunda']);
    assert.equal((await api(env, 'jefa', 'DELETE', `/api/admin/notes/${note.id}`)).status, 404);
    // El registro dice que hubo una nota, no lo que dice. El buscador de mensajes sí la encuentra.
    assert.ok(!JSON.stringify(await all(env, 'SELECT * FROM audit_log')).includes('línea'));
    assert.deepEqual(await actions(env, 'chat.%note'), [`chat.note ${chat}`, `chat.note ${chat}`, `chat.unnote ${chat}`]);
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/admin/feedback?q=linea')).feedback.map((row) => [row.id, row.desk.notes.length]), [['m1', 1]]);
    // La estudiante no recibe nada de esto.
    const mine = await api(env, 'ana', 'GET', '/api/me/chat');
    assert.ok(!JSON.stringify(mine).includes('Segunda') && !('desk' in mine));
});

test('mensajes: se pasa con motivo, deja de contarle al colaborador y vuelve con la respuesta', async () => {
    const env = await school();
    const pass = (user, id, body) => api(env, user, 'PUT', `/api/admin/feedback/${id}/escalation`, body);
    const passed = await pass('edi', 'm1', { escalated: true, reason: 'payment', note: 'Pagó dos veces' });
    assert.deepEqual([passed.desk.handoff.open, passed.desk.handoff.reason, passed.desk.handoff.note, passed.desk.handoff.from], [true, 'payment', 'Pagó dos veces', 'Edi']);
    assert.equal((await pass('otra', 'm1', { escalated: true, reason: 'other' })).desk.handoff.from, 'Edi', 'pasarlo dos veces deja la primera');
    assert.equal((await pass('edi', 'm2', { escalated: true, reason: 'inventado' })).status, 400);

    const [edi, jefa] = [await api(env, 'edi', 'GET', '/api/admin/feedback?status=open'), await api(env, 'jefa', 'GET', '/api/admin/feedback?status=open')];
    assert.deepEqual([edi.feedback.map((row) => row.id), edi.counts.open, edi.counts.new, edi.counts.escalated], [['m2'], 1, 1, 1]);
    assert.deepEqual([jefa.feedback.map((row) => row.id), jefa.counts.open], [['m1', 'm2'], 2]);
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/admin/feedback?escalated=1')).feedback.map((row) => row.id), ['m1'], 'lo sigue encontrando en su filtro');
    assert.deepEqual((await api(env, 'jefa', 'GET', '/api/admin/desk')).waiting.map((row) => [row.type, row.target, row.person, row.from, row.reason]), [['feedback', 'm1', 'Laura', 'Edi', 'payment']]);

    // La administración lo devuelve con una respuesta y resuelto.
    const back = await pass('jefa', 'm1', { escalated: false, answer: 'Ya se devolvió el pago', done: true });
    assert.deepEqual([back.escalated_at, back.desk.handoff.open, back.desk.handoff.answer, back.desk.handoff.answeredBy], [null, false, 'Ya se devolvió el pago', 'Jefa']);
    assert.equal((await all(env, "SELECT status FROM feedback WHERE id = 'm1'"))[0].status, 'resolved');
    const { returned: [card] } = await api(env, 'edi', 'GET', '/api/admin/desk');
    assert.deepEqual([card.answer, card.person], ['Ya se devolvió el pago', 'Laura']);
    assert.equal((await api(env, 'otra', 'PUT', `/api/admin/handoffs/${card.id}/seen`)).status, 404, 'solo quien lo pasó');
    assert.equal((await api(env, 'edi', 'PUT', `/api/admin/handoffs/${card.id}/seen`)).status, 200);
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/admin/desk')).returned, []);
    assert.deepEqual(await actions(env, 'feedback.%'), ['feedback.escalate m1', 'feedback.return m1']);
    assert.ok(!JSON.stringify(await all(env, 'SELECT * FROM audit_log')).includes('Pagó dos veces'), 'el registro no repite lo que se contó');

    // Pasar uno ya resuelto lo vuelve a abrir; resolverlo por cualquier camino lo devuelve.
    await pass('edi', 'm1', { escalated: true });
    assert.equal((await api(env, 'jefa', 'GET', '/api/admin/feedback?escalated=1')).feedback.length, 1);
    await api(env, 'jefa', 'PUT', '/api/admin/feedback/m1', { status: 'resolved' });
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/admin/desk')).returned.map((row) => row.answeredBy), ['Jefa']);
    // Quien lo pasó lo retoma: no queda nada que contestar.
    await pass('edi', 'm2', { escalated: true });
    assert.deepEqual((await pass('edi', 'm2', { escalated: false })).desk.handoff, null);
});

test('chat: se pasa con motivo, sale de «sin responder» del colaborador y vuelve al devolverla o cerrarla', async () => {
    const env = await school();
    const [ana, beto] = [await chatFrom(env, 'ana', 'Quiero factura'), await chatFrom(env, 'beto', 'Hola')];
    await run(env, "UPDATE chats SET last_at = '2026-12-01T00:00:00Z' WHERE id = ?", ana);
    const pass = (user, id, body) => api(env, user, 'PUT', `/api/admin/chats/${id}/escalation`, body);
    const waiting = async (user) => { const list = await api(env, user, 'GET', '/api/admin/chats?state=waiting'); return [list.chats.map((row) => row.name), list.waiting, list.next?.name]; };
    assert.deepEqual(await waiting('edi'), [['Beto', 'Ana Mora'], 2, 'Ana Mora'], 'la siguiente es la que más espera');
    assert.equal((await pass('ana', ana, { escalated: true })).status, 403);
    assert.equal((await pass('edi', 'nada', { escalated: true })).status, 404);
    const passed = await pass('edi', ana, { escalated: true, reason: 'payment' });
    assert.ok(passed.chat.escalatedAt && !passed.chat.waiting && passed.desk.handoff.open);
    assert.deepEqual([await waiting('edi'), await waiting('jefa')], [[['Beto'], 1, 'Beto'], [['Beto', 'Ana Mora'], 2, 'Ana Mora']]);
    const pulse = (user) => api(env, user, 'POST', '/api/admin/chats/presence', { available: true });
    assert.deepEqual([(await pulse('edi')).waiting, (await pulse('jefa')).waiting], [1, 2]);
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/admin/chats?state=escalated')).chats.map((row) => row.id), [ana]);
    const back = await pass('jefa', ana, { escalated: false, answer: 'Mándale el recibo' });
    assert.deepEqual([back.chat.escalatedAt, back.desk.handoff.answer], [null, 'Mándale el recibo']);
    assert.deepEqual((await waiting('edi'))[1], 2);
    await pass('edi', beto, { escalated: true, reason: 'personal' });
    await api(env, 'jefa', 'PUT', `/api/admin/chats/${beto}`, { status: 'closed' });
    assert.deepEqual((await api(env, 'edi', 'GET', '/api/admin/desk')).returned.map((row) => row.person).sort(), ['Ana Mora', 'Beto']);
    await pass('edi', beto, { escalated: true });
    assert.equal((await api(env, 'edi', 'GET', `/api/admin/chats/${beto}`)).chat.status, 'open', 'pasar una cerrada la vuelve a abrir');
    await pass('edi', beto, { escalated: false });
    assert.deepEqual((await actions(env, 'chat.%')).map((line) => line.split(' ')[0]), ['chat.escalate', 'chat.return', 'chat.escalate', 'chat.close', 'chat.escalate', 'chat.retake']);
});

test('la migración conserva lo que ya estaba pasado, con su fecha y quién lo pasó', () => {
    const sqlite = new DatabaseSync(':memory:');
    const folder = new URL('../../migrations/', import.meta.url);
    const apply = (name) => sqlite.exec(readFileSync(new URL(name, folder), 'utf8'));
    apply('0001_init.sql');
    sqlite.exec(`ALTER TABLE feedback ADD COLUMN escalated_at TEXT; CREATE TABLE chats (id TEXT PRIMARY KEY, user_id TEXT);
        INSERT INTO users (id, email, password_hash, full_name, role) VALUES ('edi', 'edi@example.test', 'x', 'Edi', 'editor');
        INSERT INTO feedback (id, kind, message, status, admin_note, escalated_at) VALUES ('m1', 'pregunta', 'Hola', 'read', 'Nota vieja', '2026-12-01T00:00:00Z'), ('m2', 'pregunta', 'Hola', 'resolved', NULL, '2026-12-01T00:00:00Z');
        INSERT INTO audit_log (user_id, action, target) VALUES ('edi', 'feedback.escalate', 'm1');`);
    try { sqlite.exec('CREATE TABLE posts (id TEXT PRIMARY KEY)'); } catch { /* ya existe */ }
    apply('0017_team_desk.sql');
    assert.deepEqual(sqlite.prepare('SELECT feedback_id, reason, from_id, created_at, answered_at FROM team_handoffs').all().map((row) => ({ ...row })), [{ feedback_id: 'm1', reason: null, from_id: 'edi', created_at: '2026-12-01T00:00:00Z', answered_at: null }]);
    assert.equal(sqlite.prepare("SELECT admin_note FROM feedback WHERE id = 'm1'").get().admin_note, 'Nota vieja');
});
