// Avisos a una parte del curso y avisos que salen en una fecha (migración 0018).
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../../src/index.js';
import { createEnv, seed } from '../support/fakes.mjs';
import { createSession } from '../../src/lib/auth.js';
import { plusDays, schoolDay } from '../../../site/js/call-rules.js';

const DAY = 864e5;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const rows = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
let turn = 0;
const key = () => `00000000-0000-4000-8000-${String(turn += 1).padStart(12, '0')}`;
const yes = { 'X-Solara-Confirm': '1' };

// Curso de dos clases: ana no ha empezado, beto se detuvo hace 20 días, caro avanzó ayer, dani terminó y eva está desactivada.
async function school() {
    const env = createEnv();
    await seed(env, {
        users: [{ id: 'adm', role: 'admin' }, { id: 'edi', role: 'editor' }, { id: 'edu', role: 'editor' }, ...['ana', 'beto', 'caro', 'dani'].map((id) => ({ id })), { id: 'eva', status: 'disabled' }],
        schools: [{ id: 'campo', topic: 'campo' }], courses: [{ id: 'campo', topic: 'campo' }, { id: 'luego', topic: 'campo', status: 'coming_soon' }],
        lessons: [{ id: 'l1', course: 'campo', position: 1, video_key: 'a.mp4' }, { id: 'l2', course: 'campo', position: 2, video_key: 'b.mp4' }]
    });
    for (const id of ['ana', 'beto', 'caro', 'dani', 'eva']) await run(env, "INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES (?, 'campo', 'admin', ?)", id, ago(40));
    for (const [id, position, days] of [['beto', 1, 20], ['caro', 1, 1], ['dani', 1, 9], ['dani', 2, 8]]) await run(env, "INSERT INTO lesson_progress (user_id, course_id, position, completed_at) VALUES (?, 'campo', ?, ?)", id, position, ago(days));
    const api = async (who, method, path, body, headers = {}) => {
        const cookie = (await createSession(env, new Request('https://solara.test/'), who)).split(';')[0];
        const response = await worker.fetch(new Request(`https://solara.test${path}`, { method, headers: { Origin: 'https://solara.test', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: body && JSON.stringify(body) }), env, { waitUntil() {} });
        return { status: response.status, ...(await response.json()) };
    };
    const inbox = async (who) => (await api(who, 'GET', '/api/me/notifications')).notifications.map((item) => item.titleEs);
    return { env, api, inbox };
}
const message = (extra = {}) => ({ key: key(), audience: 'course', course: 'campo', title_en: 'Your course', body_en: 'It is still here.', title_es: 'Tu curso', body_es: 'Sigue aquí.', ...extra });
const tomorrow = () => plusDays(schoolDay(Date.now()), 1);
const later = (extra) => message({ when: 'later', publish_on: tomorrow(), publish_time: '08:00', ...extra });
const NOTICES = '/api/admin/notifications';

test('una parte del curso: solo les llega a quienes van así, y se dice a cuántas', async () => {
    const { api, inbox } = await school();
    const count = async (extra) => { const { people, skipped } = await api('edi', 'GET', `${NOTICES}/audience?audience=course&course=campo&${extra}`); return [people, skipped]; };
    assert.deepEqual([await count('segment=not_started'), await count('segment=stalled&days=14'), await count('segment=stalled&days=30'), await count('segment=active&days=7'), await count('segment=finished'), await count('')], [[1, 0], [1, 0], [0, 0], [1, 0], [1, 0], [4, 0]]);
    const asked = await api('edi', 'POST', NOTICES, message({ segment: 'stalled', days: '14' }));
    assert.deepEqual([asked.status, asked.error.details.people], [409, 1]);
    assert.equal((await api('edi', 'POST', NOTICES, message({ segment: 'stalled', days: '14' }), yes)).people, 1);
    assert.deepEqual([await inbox('beto'), await inbox('ana'), await inbox('caro')], [['Tu curso'], [], []]);
    const [row] = (await api('edi', 'GET', NOTICES)).notifications;
    assert.deepEqual([row.segment, row.idle_days], ['stalled', 14]);
});

test('recordatorio: uno por persona y curso cada semana; lo retirado no cuenta', async () => {
    const { env, api } = await school();
    const { id } = await api('edi', 'POST', NOTICES, message({ segment: 'not_started' }), yes);
    const again = await api('edi', 'POST', NOTICES, message({ segment: 'not_started' }), yes);
    assert.deepEqual([again.status, again.error.message], [400, 'A todas esas personas ya se les recordó este curso en los últimos 7 días.']);
    assert.deepEqual((await api('edi', 'GET', `${NOTICES}/audience?audience=course&course=campo&segment=not_started`)).skipped, 1);
    assert.equal((await api('edi', 'POST', NOTICES, message(), yes)).people, 4, 'un aviso para todo el curso sí les llega');
    await api('edi', 'DELETE', `${NOTICES}/${id}`);
    assert.equal((await api('edi', 'POST', NOTICES, message({ segment: 'not_started' }), yes)).people, 1);
    await run(env, "UPDATE notifications SET created_at = ? WHERE segment IS NOT NULL", ago(8));
    assert.equal((await api('edi', 'POST', NOTICES, message({ segment: 'not_started' }), yes)).people, 1);
    assert.equal((await api('edi', 'POST', NOTICES, message({ course: 'luego', segment: 'not_started' }), yes)).error.details.field, 'segment', 'un curso cerrado no se puede empezar');
});

test('recordatorio: si dos personas del equipo lo envían a la vez, llega uno y a la otra se le dice', async () => {
    const { api, inbox } = await school();
    const sent = await Promise.all([1, 2, 3].map(() => api('edi', 'POST', NOTICES, message({ segment: 'not_started' }), yes)));
    assert.deepEqual(sent.map(({ status }) => status).sort(), [201, 400, 400]);
    assert.deepEqual(await inbox('ana'), ['Tu curso']);
});

test('programado: sale solo en la primera consulta después de su hora, una vez, y a quien va así ese día', async () => {
    const { env, api, inbox } = await school();
    const asked = await api('edi', 'POST', NOTICES, later({ segment: 'not_started' }));
    assert.deepEqual([asked.status, asked.error.details.people], [409, 1]);
    const body = later({ segment: 'not_started' });
    const made = await api('edi', 'POST', NOTICES, body, yes);
    assert.deepEqual([made.status, made.send_at], [201, `${tomorrow()}T14:00:00.000Z`]);
    assert.deepEqual([(await api('edi', 'POST', NOTICES, body, yes)).id], [made.id], 'un doble clic no lo programa dos veces');
    assert.deepEqual(await inbox('ana'), []);
    assert.equal((await api('adm', 'GET', `${NOTICES}/scheduled`)).scheduled.length, 1);
    const agenda = await api('adm', 'GET', `/api/admin/agenda?from=${tomorrow()}&to=${tomorrow()}`);
    assert.deepEqual(agenda.items.map((item) => [item.type, item.id, item.time]), [['scheduled', made.id, '08:00']]);

    // Mañana ana ya empezó, y hay otra persona nueva que no.
    await run(env, "INSERT INTO lesson_progress (user_id, course_id, position, completed_at) VALUES ('ana', 'campo', 1, ?)", ago(0));
    await seed(env, { users: [{ id: 'fer' }] });
    await run(env, "INSERT INTO enrollments (user_id, course_id, source, granted_at) VALUES ('fer', 'campo', 'admin', ?)", ago(0));
    mock.timers.enable({ apis: ['Date'], now: Date.parse(made.send_at) + 1000 });
    try {
        const both = await Promise.all([inbox('fer'), inbox('fer')]);
        assert.ok(both.some((list) => list.length === 1));
        assert.deepEqual([await inbox('fer'), await inbox('ana')], [['Tu curso'], []]);
        assert.equal((await api('adm', 'GET', `${NOTICES}/scheduled`)).scheduled.length, 0);
        assert.equal((await rows(env, 'SELECT * FROM notifications')).length, 1);
        assert.equal((await api('edi', 'DELETE', `${NOTICES}/scheduled/${made.id}`)).status, 409, 'ya salió');
    } finally { mock.timers.reset(); }
});

test('programado: la cuenta también lo ve al entrar, y si ya no hay nadie queda dicho', async () => {
    const { env, api } = await school();
    const one = await api('edi', 'POST', NOTICES, later(), yes);
    await api('edi', 'POST', NOTICES, later({ segment: 'finished', title_es: 'Felicidades' }), yes);
    await run(env, "DELETE FROM enrollments WHERE user_id = 'dani'");
    mock.timers.enable({ apis: ['Date'], now: Date.parse(one.send_at) + 1000 });
    try {
        assert.equal((await api('ana', 'GET', '/api/me')).notifications.unread, 1);
        const { scheduled } = await api('edi', 'GET', `${NOTICES}/scheduled`);
        assert.deepEqual(scheduled.map((row) => [row.title_es, Boolean(row.sent_at), row.notification_id]), [['Felicidades', true, null]]);
    } finally { mock.timers.reset(); }
});

test('programado: cambiar la fecha y cancelar, solo quien lo hizo o la administración', async () => {
    const { env, api, inbox } = await school();
    const { id, send_at: first } = await api('edi', 'POST', NOTICES, later(), yes);
    const path = `${NOTICES}/scheduled/${id}`;
    const date = { publish_on: plusDays(tomorrow(), 2), publish_time: '18:30' };
    assert.equal((await api('ana', 'GET', `${NOTICES}/scheduled`)).status, 403);
    assert.deepEqual([(await api('edu', 'PUT', path, date)).status, (await api('edu', 'DELETE', path)).status, (await api('edu', 'GET', `${NOTICES}/scheduled`)).scheduled.length], [403, 403, 1]);
    assert.equal((await api('adm', 'PUT', path, date)).send_at, `${plusDays(tomorrow(), 3)}T00:30:00.000Z`);
    assert.equal((await api('adm', 'PUT', path, { ...date, publish_on: '2020-01-01' })).error.details.field, 'publish_on');
    mock.timers.enable({ apis: ['Date'], now: Date.parse(first) + 1000 });
    try { assert.deepEqual(await inbox('ana'), [], 'todavía no le toca'); } finally { mock.timers.reset(); }
    assert.equal((await api('edi', 'DELETE', path)).status, 200);
    assert.equal((await api('edi', 'PUT', path, date)).status, 409);
    mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * DAY });
    try { assert.deepEqual(await inbox('ana'), []); } finally { mock.timers.reset(); }
    assert.deepEqual((await rows(env, "SELECT action FROM audit_log WHERE target = ? ORDER BY id", id)).map((row) => row.action), ['notification.schedule', 'notification.reschedule', 'notification.unschedule']);

    // El aviso para una persona lo ve solo quien lo programó y la administración.
    const mine = await api('edi', 'POST', NOTICES, later({ audience: 'user', email: 'ana@example.test' }));
    assert.equal(mine.status, 201);
    assert.deepEqual([(await api('edu', 'GET', `${NOTICES}/scheduled`)).scheduled.length, (await api('edu', 'DELETE', `${NOTICES}/scheduled/${mine.id}`)).status, (await api('adm', 'GET', `${NOTICES}/scheduled`)).scheduled.length], [0, 404, 1]);
});

test('programado: un recordatorio no se mueve a un día en que el curso todavía no abre', async () => {
    const { env, api } = await school();
    await run(env, "UPDATE courses SET status = 'coming_soon', price_cents = 3900, early_price_cents = 2900, launch_date = ? WHERE id = 'luego'", plusDays(schoolDay(Date.now()), 5));
    const { id } = await api('edi', 'POST', NOTICES, later({ course: 'luego', segment: 'not_started', publish_on: plusDays(schoolDay(Date.now()), 6) }), yes);
    const early = await api('edi', 'PUT', `${NOTICES}/scheduled/${id}`, { publish_on: tomorrow(), publish_time: '08:00' });
    assert.deepEqual([early.status, early.error.details.field], [400, 'segment']);
    assert.equal((await api('edi', 'PUT', `${NOTICES}/scheduled/${id}`, { publish_on: plusDays(schoolDay(Date.now()), 7), publish_time: '08:00' })).status, 200);
});

test('programado: uno que falla no detiene a los que siguen', async () => {
    const { env, api, inbox } = await school();
    const bad = await api('edi', 'POST', NOTICES, later({ title_es: 'Malo' }), yes);
    await api('edi', 'POST', NOTICES, later({ title_es: 'Bueno' }), yes);
    await run(env, 'UPDATE scheduled_notices SET send_at = ?', ago(1));
    await run(env, `CREATE TRIGGER falla BEFORE UPDATE OF sent_at ON scheduled_notices WHEN NEW.id = '${bad.id}' BEGIN SELECT RAISE(ABORT, 'daño'); END`);
    const silent = mock.method(console, 'error', () => {});
    assert.deepEqual(await inbox('ana'), ['Bueno']);
    assert.equal(silent.mock.callCount(), 1);
    silent.mock.restore();
});

test('un curso con avisos programados no se borra: se irían con él, también uno para todos que solo enlaza a ese curso', async () => {
    const { env, api } = await school();
    const { id } = await api('adm', 'POST', NOTICES, later({ audience: 'all', link: 'course', course: 'luego' }), yes);
    const kept = await api('edi', 'DELETE', '/api/admin/courses/luego', undefined, yes);
    assert.deepEqual([kept.status, kept.error.message], [409, 'Este curso tiene 1 aviso programado. Cancélalo en Notificaciones antes de borrarlo.']);
    assert.equal((await rows(env, 'SELECT id FROM scheduled_notices')).length, 1);
    await api('adm', 'DELETE', `${NOTICES}/scheduled/${id}`);
    assert.equal((await api('edi', 'DELETE', '/api/admin/courses/luego', undefined, yes)).status, 200);
});

test('programado: fechas que no sirven y el máximo que puede esperar', async () => {
    const { env, api } = await school();
    const field = async (extra) => (await api('edi', 'POST', NOTICES, later(extra), yes)).error?.details?.field;
    assert.deepEqual([await field({ publish_on: '2020-01-01' }), await field({ publish_on: plusDays(tomorrow(), 120) }), await field({ publish_time: '8' }), await field({ event_on: schoolDay(Date.now()) }), await field({ segment: 'nadie' })], ['publish_on', 'publish_on', 'publish_time', 'publish_on', 'segment']);
    const { id } = await api('edi', 'POST', NOTICES, later(), yes);
    for (let index = 0; index < 29; index += 1) await run(env, "INSERT INTO scheduled_notices (id, form_key, kind, audience, title_es, title_en, send_at, created_at, updated_at) SELECT id || ?1, 'k' || ?1, kind, 'all', title_es, title_en, send_at, created_at, updated_at FROM scheduled_notices WHERE id = ?2", index, id);
    assert.equal((await api('edi', 'POST', NOTICES, later(), yes)).status, 409);
});

test('migración 0018: queda igual si la base ya tenía las siguientes, y se puede quitar', () => {
    const folder = new URL('../../migrations/', import.meta.url);
    const files = readdirSync(folder).filter((file) => file.endsWith('.sql') && file < '0022').sort(); // la 0022 ya cambia esta tabla
    const shape = (list) => {
        const db = new DatabaseSync(':memory:');
        for (const file of list) db.exec(readFileSync(new URL(file, folder), 'utf8'));
        return [db, () => db.prepare("SELECT m.type, m.name, c.name AS field, c.type AS kind FROM sqlite_schema m LEFT JOIN pragma_table_info(m.name) c WHERE m.name NOT LIKE 'sqlite_%' ORDER BY 1, 2, 3").all().map((row) => Object.values(row).join(' '))];
    };
    const mine = '0018_scheduled_notices.sql';
    const others = files.filter((file) => file !== mine);
    const [, inOrder] = shape(files);
    const [db, last] = shape([...others, mine]);
    assert.deepEqual(last(), inOrder());
    db.exec('DROP TABLE scheduled_notices; DROP INDEX idx_notifications_reminders; ALTER TABLE notifications DROP COLUMN idle_days; ALTER TABLE notifications DROP COLUMN segment;');
    assert.deepEqual(last(), shape(others)[1]());
});
