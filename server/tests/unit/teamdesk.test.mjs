// Trabajo del equipo en el panel: mensajes de «Escríbenos» (filtros, a quién se le puede responder en su chat, pasar a la
// administración y borrar), el inicio de cada rol y de quién es cada notificación del historial.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';

const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
const yes = { 'X-Solara-Confirm': '1' };

// [id, tipo, tema, estado, cuenta, correo, día de diciembre]
const MESSAGES = [
    ['m1', 'pregunta', 'Pagos', 'new', null, 'laura@example.test', 1], ['m2', 'ayuda', 'datos personales', 'read', 'ana', 'ANA@example.test', 2],
    ['m3', 'queja', 'Clases', 'new', 'ana', 'prima@example.test', 3], ['m4', 'comentario', null, 'resolved', 'ana', 'ana@example.test', 4],
    ['m5', 'ayuda', 'datos personales', 'resolved', 'carla', 'carla@example.test', 5], ['m6', 'pregunta', null, 'new', 'otra', 'otra@example.test', 6]
];
async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo', title: 'Diseño de campo' }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'beto', name: 'Beto' }, { id: 'carla', name: 'Carla', status: 'disabled' }, { id: 'jefa', role: 'admin', name: 'Jefa' }, { id: 'edi', role: 'editor', name: 'Edi' }, { id: 'otra', role: 'editor', name: 'Otra' }]
    });
    for (const [id, kind, topic, status, user, email, day] of MESSAGES) {
        await run(env, 'INSERT INTO feedback (id, kind, topic, status, user_id, email, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, kind, topic, status, user, email, `Mensaje ${id}`, `2026-12-0${day}T12:00:00Z`);
    }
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
const list = async (env, query = '', user = 'edi') => (await api(env, user, 'GET', `/api/admin/feedback${query}`)).feedback.map((item) => item.id);

test('mensajes: filtros, buscador, cuentas y orden de lo que espera', async () => {
    const env = await school();
    assert.deepEqual(await list(env), ['m6', 'm5', 'm4', 'm3', 'm2', 'm1'], 'sin filtros, el más nuevo primero');
    assert.deepEqual(await list(env, '?status=open'), ['m1', 'm2', 'm3', 'm6'], 'por atender: el que más espera, primero');
    assert.deepEqual(await list(env, '?topic=datos%20personales'), ['m2', 'm5'], 'lo resuelto, al final');
    assert.deepEqual(await list(env, '?kind=ayuda&status=resolved'), ['m5']);
    assert.deepEqual(await list(env, '?q=MÉNSAJE%20prima'), ['m3'], 'las palabras en cualquier orden y sin tildes');
    assert.deepEqual(await list(env, '?q=%25'), [], '«%» no trae todo');
    assert.equal((await list(env, '?status=raro&kind=raro&answered=raro')).length, 6, 'un valor desconocido se ignora');
    const { counts } = await api(env, 'edi', 'GET', '/api/admin/feedback?status=new');
    assert.deepEqual(counts, { total: 6, new: 3, read: 1, open: 4, resolved: 2, privacy: 1, escalated: 0, oldest: '2026-12-01T12:00:00Z' });
});

test('mensajes: dice a quién se le puede responder en su chat y por qué a los demás no', async () => {
    const env = await school();
    const { feedback } = await api(env, 'edi', 'GET', '/api/admin/feedback');
    assert.deepEqual(Object.fromEntries(feedback.map((item) => [item.id, item.reach])), { m1: 'guest', m2: 'chat', m3: 'other', m4: 'chat', m5: 'disabled', m6: 'staff' });
    assert.ok(feedback.every((item) => !('user_id' in item)), 'el colaborador no recibe el identificador de la cuenta');
    assert.equal((await api(env, 'jefa', 'GET', '/api/admin/feedback')).feedback.find((item) => item.id === 'm2').user_id, 'ana');
    // El servidor acepta la respuesta solo donde el panel la ofrece.
    for (const item of feedback) assert.equal((await api(env, 'edi', 'POST', `/api/admin/feedback/${item.id}/replies`, { body: 'Hola' })).status, item.reach === 'chat' ? 201 : 409, item.id);
    const after = (await api(env, 'edi', 'GET', '/api/admin/feedback')).feedback;
    assert.deepEqual(after.filter((item) => item.answered_at).map((item) => item.id), ['m4', 'm2']);
    assert.equal(after.find((item) => item.id === 'm2').chat_id, (await one(env, "SELECT id FROM chats WHERE user_id = 'ana'")).id);
    assert.deepEqual([await list(env, '?answered=yes'), (await list(env, '?answered=no')).length], [['m4', 'm2'], 4]);
    // Otro mensaje del chat, sin relación, no cuenta como respuesta.
    await run(env, "UPDATE chat_messages SET context = '' WHERE context = 'feedback:m4'");
    assert.deepEqual(await list(env, '?answered=yes'), ['m2']);
});

test('mensajes: se guarda solo lo que cambió, y dos notas distintas no se pisan', async () => {
    const env = await school();
    const save = (body, { id = 'm1', user = 'edi' } = {}) => api(env, user, 'PUT', `/api/admin/feedback/${id}`, body);
    const now = async () => Object.values(await one(env, "SELECT status, admin_note FROM feedback WHERE id = 'm1'"));
    assert.equal((await save({ admin_note: ' Ya la llamé ', before: { admin_note: null } })).status, 200);
    assert.equal((await save({ status: 'resolved' }, { user: 'jefa' })).status, 200);
    assert.deepEqual(await now(), ['resolved', 'Ya la llamé'], 'resolver no toca la nota');
    const clash = await save({ admin_note: 'Escribir el lunes', before: { admin_note: null } });
    assert.deepEqual([clash.status, clash.error.details.current], [409, { admin_note: 'Ya la llamé' }]);
    assert.match(clash.error.message, /«Ya la llamé»/);
    assert.equal((await save({ admin_note: 'Ya la llamé', before: { admin_note: null } })).status, 200, 'la misma nota no es un choque');
    // Quien tenía la página abierta de antes guarda su nota con «queda como leído»: no vuelve a abrir lo que otra persona resolvió.
    assert.equal((await save({ status: 'read', admin_note: '', before: { status: 'new', admin_note: 'Ya la llamé' } })).item.status, 'resolved');
    assert.deepEqual(await now(), ['resolved', null]);
    assert.match((await save({ admin_note: 'Otra', before: { admin_note: 'Ya la llamé' } })).error.message, /borró esta nota/);
    assert.equal((await save({ status: 'read', before: { status: 'resolved', admin_note: null } })).item.status, 'read', '«Volver a abrir» sí lo abre');
    assert.deepEqual([(await save({})).status, (await save({ status: 'borrado' })).status, (await save({ status: 'read' }, { id: 'no-existe' })).status], [400, 400, 404]);
    const { results } = await env.DB.prepare("SELECT detail FROM audit_log WHERE action = 'feedback.update' ORDER BY id").all();
    assert.deepEqual(results.map((row) => row.detail), ['{"status":"new","note":"cambiada"}', '{"status":"resolved"}', '{"status":"resolved"}', '{"status":"resolved","note":"borrada"}', '{"status":"read"}']);
});

test('el panel dice de qué cuenta es: si en otra pestaña entró otra persona, no se responde con la cuenta equivocada', async () => {
    const env = await school();
    for (const [method, path, body] of [['GET', '/api/admin/feedback'], ['PUT', '/api/admin/feedback/m1', { status: 'read' }], ['POST', '/api/admin/chats/presence', { available: true }]]) {
        const answer = await api(env, 'edi', method, path, body, { 'X-Solara-Account': 'jefa' });
        assert.deepEqual([answer.status, answer.error.code], [409, 'other_account'], path);
        assert.equal((await api(env, 'edi', method, path, body, { 'X-Solara-Account': 'edi' })).status, 200, path);
    }
});

test('pasar a la administración: lo hace un colaborador, se puede deshacer y resuelto deja de esperar', async () => {
    const env = await school();
    const pass = (user, id, escalated) => api(env, user, 'PUT', `/api/admin/feedback/${id}/escalation`, { escalated });
    assert.equal((await pass('ana', 'm1', true)).status, 403);
    assert.equal((await pass('edi', 'no-existe', true)).status, 404);
    assert.ok((await pass('edi', 'm1', true)).escalated_at);
    assert.deepEqual([await list(env, '?escalated=1', 'jefa'), (await api(env, 'jefa', 'GET', '/api/admin/stats')).messages.escalated], [['m1'], 1]);
    await api(env, 'jefa', 'PUT', '/api/admin/feedback/m1', { status: 'resolved', admin_note: '' });
    assert.deepEqual(await list(env, '?escalated=1'), []);
    await pass('edi', 'm3', true);
    assert.equal((await pass('jefa', 'm3', false)).escalated_at, null);
    assert.deepEqual((await env.DB.prepare("SELECT action, target FROM audit_log WHERE action IN ('feedback.escalate', 'feedback.return') ORDER BY id").all()).results.map((row) => `${row.action} ${row.target}`), ['feedback.escalate m1', 'feedback.escalate m3', 'feedback.return m3']);
});

test('borrar una solicitud de datos personales sin resolver pide confirmar y deja dicho qué era, sin datos de la persona', async () => {
    const env = await school();
    assert.equal((await api(env, 'edi', 'DELETE', '/api/admin/feedback/m2')).error.code, 'needs_confirmation');
    assert.ok(await one(env, "SELECT 1 FROM feedback WHERE id = 'm2'"));
    assert.equal((await api(env, 'edi', 'DELETE', '/api/admin/feedback/m2', undefined, yes)).status, 200);
    const { detail } = await one(env, "SELECT detail FROM audit_log WHERE action = 'feedback.delete'");
    assert.deepEqual(JSON.parse(detail), { kind: 'ayuda', topic: 'datos personales', status: 'read', received: '2026-12-02' });
    assert.equal((await api(env, 'edi', 'DELETE', '/api/admin/feedback/m5')).status, 200, 'una ya resuelta no pregunta');
    assert.equal((await api(env, 'edi', 'DELETE', '/api/admin/feedback/m5')).status, 404);
});

test('inicio: el colaborador ve lo suyo, sin ventas ni IP; la administración, lo de todo el equipo con su nombre', async () => {
    const env = await school();
    await api(env, 'edi', 'PUT', '/api/admin/feedback/m1/escalation', { escalated: true });
    await api(env, 'otra', 'DELETE', '/api/admin/feedback/m4');
    await run(env, "INSERT INTO audit_log (user_id, action, target) VALUES ('edi', 'export', 'feedback')");
    const [edi, jefa] = [await api(env, 'edi', 'GET', '/api/admin/stats'), await api(env, 'jefa', 'GET', '/api/admin/stats')];
    assert.deepEqual(edi.recent.map((row) => [row.action, 'ip' in row, 'author' in row]), [['feedback.escalate', false, false]]);
    assert.deepEqual([edi.revenue, edi.mail, edi.messages.open, edi.newFeedback], [undefined, undefined, 3, 2], 'lo que pasó a la administración ya no le cuenta');
    assert.deepEqual(jefa.recent.map((row) => [row.action, row.author, 'ip' in row]), [['export', 'Edi', false], ['feedback.delete', 'Otra', false], ['feedback.escalate', 'Edi', false]]);
});

test('historial de notificaciones: las mías, las del resto del equipo y todas', async () => {
    const env = await school();
    const send = async (user, digit, extra) => (await api(env, user, 'POST', '/api/admin/notifications', { key: `11111111-1111-4111-8111-11111111111${digit}`, audience: 'all', title_es: `Aviso ${digit}`, body_es: 'Texto', ...extra }, yes)).id;
    const [mine, hers] = [await send('edi', 1), await send('jefa', 2)];
    const toOne = await send('jefa', 3, { audience: 'user', email: 'ana@example.test' });
    await run(env, "INSERT INTO notifications (id, event_key, kind, audience, user_id, title_es, title_en, created_at) VALUES ('zz-automatico', 'welcome:ana', 'welcome', 'user', 'ana', 'Hola', 'Hi', '2026-12-01T00:00:00Z')");
    const ids = async (user, origin) => (await api(env, user, 'GET', `/api/admin/notifications?origin=${origin}`)).notifications.map((row) => row.id).sort();
    assert.deepEqual([await ids('edi', 'mine'), await ids('edi', 'others'), await ids('edi', 'all')], [[mine], [hers], [mine, hers].sort()]);
    assert.deepEqual([await ids('jefa', 'mine'), await ids('jefa', 'others'), await ids('jefa', 'automatic')], [[hers, toOne].sort(), [mine], ['zz-automatico']]);
    assert.equal((await ids('jefa', 'all')).length, 4);
});
