// Recordatorio a quien dejó de estudiar, instituciones interesadas, metas de ingresos y cuentas sin uso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, one, run, school } from '../support/coursework.mjs';
import { COME_BACK, remindIdle } from '../../src/services/NotificationService.js';
import { monthIncome } from '../../../site/js/income-goals.js';
import { fromMessage, needsStep } from '../../../site/js/prospect-rules.js';
import { unusedSince } from '../../../site/js/access-period.js';

const DAY = 864e5;
const told = async (env) => (await one(env, "SELECT COUNT(*) AS n FROM notifications WHERE event_key LIKE 'come_back:%'")).n;

test('a quien dejó de estudiar se le recuerda una vez cada 30 días y dos por curso', async () => {
    const env = await school();
    await run(env, "DELETE FROM sessions");
    await run(env, "UPDATE courses SET status = CASE WHEN id = 'campo' THEN 'published' ELSE 'draft' END");
    await run(env, "UPDATE enrollments SET granted_at = '2026-01-01T00:00:00Z'");
    await run(env, "DELETE FROM enrollments WHERE user_id <> 'ana'");
    const now = Date.parse('2026-03-01T12:00:00Z');
    await remindIdle(env, now);
    assert.equal(await told(env), 1);
    const row = await one(env, "SELECT n.title_en, n.link, r.user_id FROM notifications n JOIN notification_recipients r ON r.notification_id = n.id WHERE n.event_key LIKE 'come_back:%'");
    assert.deepEqual([row.user_id, /lesson 1/.test(row.title_en), row.link], ['ana', true, './campus.html#course/campo']);
    await remindIdle(env, now + 5 * DAY);
    assert.equal(await told(env), 1, 'no insiste a los cinco días');
    await remindIdle(env, now + (COME_BACK.every + 1) * DAY);
    await remindIdle(env, now + 90 * DAY);
    await remindIdle(env, now + 150 * DAY);
    assert.equal(await told(env), COME_BACK.max, 'dos por curso y no más');
});

test('no se le recuerda a quien entró hace poco ni a quien estudia con una organización', async () => {
    const env = await school();
    await run(env, "DELETE FROM sessions");
    await run(env, "UPDATE courses SET status = CASE WHEN id = 'campo' THEN 'published' ELSE 'draft' END");
    await run(env, "UPDATE enrollments SET granted_at = '2026-01-01T00:00:00Z'");
    const now = Date.parse('2026-03-01T12:00:00Z');
    await run(env, "INSERT INTO sessions (token_hash, user_id, expires_at, last_seen_at) SELECT 'x' || id, id, '2027-01-01T00:00:00Z', '2026-02-27T00:00:00Z' FROM users");
    assert.equal(await remindIdle(env, now), 0);
    await run(env, 'DELETE FROM sessions');
    await run(env, "INSERT INTO organizations (id, name, plan, seats, join_code, created_at) VALUES ('org', 'Org', 'essential', 10, 'ORG', '2026-01-01T00:00:00Z')");
    await run(env, "UPDATE enrollments SET organization_id = 'org'");
    assert.equal(await remindIdle(env, now), 0);
});

test('una institución interesada sale de su mensaje, una sola vez, y su próximo paso lleva fecha', async () => {
    const env = await school();
    await run(env, "INSERT INTO feedback (id, kind, topic, message, name, email) VALUES ('m1', 'pregunta', 'instituciones', 'Tipo de organización: Campamento\nPersonas: 11 a 25\nLes interesa: Primeros auxilios\nOrganización: Campamento Uno', 'Rosa', 'rosa@ejemplo.org'), ('m2', 'pregunta', 'cursos', 'Hola', 'Leo', 'leo@ejemplo.org')");
    const [message] = (await api(env, 'jefa', 'GET', '/api/admin/prospects')).waiting;
    const data = fromMessage(message);
    assert.deepEqual([data.name, data.contact, data.people], ['Campamento Uno', 'Rosa', 25]);
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/prospects', { ...data, next_step: 'Llamar' })).details.field, 'next_on');
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/prospects', { ...data, owner_id: 'ana' })).details.field, 'owner_id', 'solo alguien del equipo');
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/prospects', { ...data, feedback_id: 'm2' })).status, 404, 'ese mensaje no es de una institución');
    const { id } = await api(env, 'jefa', 'POST', '/api/admin/prospects', { ...data, owner_id: 'edi', next_step: 'Llamar', next_on: '2027-01-05' });
    assert.equal((await api(env, 'jefa', 'POST', '/api/admin/prospects', data)).status, 409);
    const { prospects: [row], waiting } = await api(env, 'jefa', 'GET', '/api/admin/prospects');
    assert.equal(waiting.length, 0);
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/prospects/${id}`, { ...row, stage: 'won' })).status, 200);
    assert.equal((await api(env, 'jefa', 'PUT', `/api/admin/prospects/${id}`, { ...row, updated_at: '2020-01-01T00:00:00Z' })).status, 409, 'si otra persona lo cambió, no guarda encima');
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/prospects')).status, 403, 'solo la administración');
    assert.equal((await api(env, 'jefa', 'DELETE', `/api/admin/prospects/${id}`)).status, 200);
    assert.deepEqual([needsStep(row, '2027-01-05'), needsStep(row, '2027-01-06'), needsStep({ ...row, stage: 'lost' }, '2028-01-01')], [false, true, false]);
});

test('los ingresos del mes: cada venta en su mes, sin devoluciones ni pruebas, y la parte de las rutas', () => {
    const order = (data) => ({ status: 'paid', provider: 'paypal', paid_at: '2026-12-10T15:00:00Z', refunded_at: null, total: 90, refunded: 0, items: [{ course_id: 'a', price: 60 }, { course_id: 'b', price: 40 }], ...data });
    const paths = [{ course_ids: ['a'] }];
    const of = (orders, extra) => monthIncome({ orders, payments: [], paths, month: '2026-12', ...extra });
    assert.deepEqual(of([order()]), { courses: 9000, paths: 5400, total: 9000, organizations: 0 });
    assert.equal(of([order({ provider: 'demo' })]).total, 0);
    assert.equal(of([order({ refunded: 30 })]).courses, 6000);
    assert.equal(of([order({ status: 'refunded', refunded: 90, refunded_at: '2026-12-12T00:00:00Z' })]).courses, 0);
    assert.equal(of([order({ status: 'refunded', refunded: 90, paid_at: '2026-11-10T00:00:00Z', refunded_at: '2026-12-12T00:00:00Z' })]).courses, -9000, 'la devolución resta en su mes');
    assert.equal(of([order({ paid_at: '2027-01-01T03:00:00Z' })]).courses, 9000, 'en Costa Rica todavía es diciembre');
    assert.equal(of([], { payments: [{ amount_cents: 4900, paid_on: '2026-12-03' }, { amount_cents: 1, paid_on: '2026-11-30' }] }).total, 4900);
});

test('las metas las escribe la administración y pueden faltar', async () => {
    const env = await school();
    assert.equal((await api(env, 'jefa', 'PUT', '/api/admin/goals/2026-12', { courses: '300', paths: '', total: 500 })).status, 200);
    const seen = await api(env, 'jefa', 'GET', '/api/admin/goals?month=2026-12');
    assert.deepEqual([seen.goals, seen.income.total], [{ courses: 30000, paths: null, total: 50000 }, 0]);
    assert.equal((await api(env, 'jefa', 'PUT', '/api/admin/goals/2026-13', {})).status, 400);
    assert.equal((await api(env, 'jefa', 'PUT', '/api/admin/goals/2026-12', { total: -1 })).details.field, 'total');
    assert.equal((await api(env, 'edi', 'GET', '/api/admin/goals')).status, 403);
});

test('las cuentas sin uso en 24 meses se listan y nada se borra', async () => {
    const env = await school();
    await run(env, 'DELETE FROM sessions');
    await run(env, "UPDATE users SET created_at = '2020-01-01T00:00:00Z', last_login_at = CASE id WHEN 'ana' THEN '2021-01-01T00:00:00Z' WHEN 'beto' THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END WHERE id IN ('ana', 'beto', 'nadie', 'edi')");
    const { users } = await api(env, 'jefa', 'GET', '/api/admin/users?access=unused');
    assert.deepEqual(users.map((user) => user.id).sort(), ['ana', 'nadie'], 'ni quien entró hace poco ni el equipo');
    assert.equal(unusedSince(new Date('2026-12-30T00:00:00Z')).slice(0, 10), '2024-12-30');
});
