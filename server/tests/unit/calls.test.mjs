// Llamadas con el equipo: cada quien ve y cambia solo la suya, una hora no la tienen dos personas, y cambiar el horario no cancela nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, api, one, run, school } from '../support/coursework.mjs';
import { announceTodayCalls } from '../../src/services/CallService.js';
import { NO_HOURS, dayIn, plusDays, schoolDay, schoolMoment, schoolTime } from '../../../site/js/call-rules.js';

const CONFIRM = { 'X-Solara-Confirm': '1' };
const allWeek = (...ranges) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((day) => [day, ranges]));
const HOURS = { ...NO_HOURS, open: true, notice: 0, ahead: 10, week: allWeek(['09:00', '12:00']), channels: ['video', 'phone'], link: 'https://meet.example.com/sala' };
const inDays = (days, time = '09:00') => schoolMoment(plusDays(schoolDay(Date.now()), days), time);

async function desk(changes = {}) {
    const env = await school();
    const saved = await api(env, 'jefa', 'PUT', '/api/admin/calls/hours', { hours: { ...HOURS, ...changes }, updated_at: null });
    assert.equal(saved.status, 200, saved.message);
    return env;
}
const ask = (env, user, start = inDays(2), extra = {}) => api(env, user, 'POST', '/api/me/calls', { start, topic: 'course', channel: 'video', timezone: 'America/New_York', ...extra });
const mine = (env, user) => api(env, user, 'GET', '/api/me/calls');
const team = (env, staff, query = '') => api(env, staff, 'GET', `/api/admin/calls${query}`);
const act = async (env, staff, id, action, data = {}, headers = {}) => api(env, staff, 'PUT', `/api/admin/calls/${id}`, { action, updated_at: (await one(env, 'SELECT updated_at FROM calls WHERE id = ?', id)).updated_at, ...data }, headers);
const bell = (env, user) => all(env, "SELECT n.kind, n.title_en, n.body_en, n.link FROM notifications n JOIN notification_recipients r ON r.notification_id = n.id WHERE r.user_id = ? AND n.kind LIKE 'call_%' ORDER BY n.rowid", user);
const kinds = async (env, user) => (await bell(env, user)).map((row) => row.kind.replace('call_', ''));

test('sin horario publicado no hay horas, y aun así se pueden proponer', async () => {
    const env = await school();
    const before = await mine(env, 'ana');
    assert.deepEqual([before.open, before.slots, before.call], [false, [], null]);
    assert.equal((await ask(env, 'ana')).status, 409, 'no se puede elegir una hora que nadie ofreció');
    const suggested = await api(env, 'ana', 'POST', '/api/me/calls', { options: [inDays(3), inDays(2)], topic: 'other', channel: 'video' });
    assert.equal(suggested.status, 201);
    assert.deepEqual(suggested.call.options.map((option) => option.start), [inDays(2), inDays(3)]);
});

test('recorrido completo: pedir, confirmar, cambiar el enlace, terminar y volver a pedir', async () => {
    const env = await desk();
    const asked = await ask(env, 'ana', inDays(2), { note: ' Tengo dudas de la clase 2 ' });
    assert.deepEqual([asked.status, asked.call.status, asked.call.link, asked.call.note], [201, 'requested', '', 'Tengo dudas de la clase 2']);
    assert.ok(!asked.slots.includes(inDays(2, '09:00')) || asked.call.start === inDays(2));
    const { calls: [call], counts } = await team(env, 'edi');
    assert.deepEqual([call.name, call.status, counts.waiting, call.userId], ['Ana Mora', 'requested', 1, undefined]);
    const confirmed = await act(env, 'edi', call.id, 'confirm', { link: 'https://meet.example.com/ana', message: 'Ten a mano tu cuaderno.' });
    assert.deepEqual([confirmed.call.status, confirmed.call.assignedTo.name, confirmed.counts.waiting], ['confirmed', (await one(env, "SELECT full_name AS name FROM users WHERE id = 'edi'")).name, 0]);
    const seen = await mine(env, 'ana');
    assert.deepEqual([seen.call.status, seen.call.link, seen.call.message], ['confirmed', 'https://meet.example.com/ana', 'Ten a mano tu cuaderno.']);
    assert.equal(JSON.stringify(seen).includes('Edi'), false, 'no se dice quién del equipo atiende');
    const [notice] = await bell(env, 'ana');
    assert.match(notice.body_en, /New York time/);
    assert.equal(notice.link, './campus.html#chat/llamada');
    await act(env, 'jefa', call.id, 'confirm', { link: 'https://meet.example.com/otra' });
    await act(env, 'jefa', call.id, 'confirm', { assigned_to: 'jefa' });
    assert.deepEqual(await kinds(env, 'ana'), ['confirmed', 'changed'], 'cambiar quién atiende no le avisa a la persona');
    assert.equal((await act(env, 'jefa', call.id, 'done')).details.reason, 'early');
    await run(env, "UPDATE calls SET starts_at = '2026-01-01T15:00:00.000Z', ends_at = '2026-01-01T15:30:00.000Z', expires_at = '2026-01-01T15:30:00.000Z' WHERE id = ?", call.id);
    assert.equal((await team(env, 'jefa', '?view=past')).calls[0].status, 'confirmed', 'una que ya pasó queda para marcar');
    assert.equal((await act(env, 'jefa', call.id, 'done')).call.status, 'done');
    const after = await mine(env, 'ana');
    assert.deepEqual([after.call, after.held.length], [null, 1]);
    assert.equal((await ask(env, 'ana')).status, 201);
    assert.deepEqual((await all(env, "SELECT action FROM audit_log WHERE action LIKE 'call.%' ORDER BY id")).map((row) => row.action), ['call.hours', 'call.confirm', 'call.update', 'call.update', 'call.done']);
});

test('dos personas piden la misma hora a la vez: solo una la recibe', async () => {
    const env = await desk();
    const [a, b] = await Promise.all([ask(env, 'ana'), ask(env, 'beto')]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal([a, b].find((reply) => reply.status === 409).details.reason, 'taken');
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM calls')).n, 1);
    const loser = a.status === 409 ? 'ana' : 'beto';
    assert.equal((await mine(env, loser)).slots.includes(inDays(2)), false);
    assert.equal((await ask(env, loser, inDays(2, '09:30'))).status, 201, 'la hora siguiente sigue libre');
});

test('la condición está en la misma sentencia: aunque la hora se viera libre, no entra una segunda', async () => {
    const env = await desk();
    const { Call } = await import('../../src/models/Call.js');
    const { hours, version } = { hours: HOURS, version: (await Call.hours(env.DB)).updated_at };
    const row = (id, user) => ({ id, user_id: user, active: 1, status: 'requested', starts_at: inDays(4), ends_at: inDays(4, '09:30'), duration: 30, options: [], expires_at: inDays(4, '09:30'), topic: 'other', channel: 'video', created_at: inDays(0), updated_at: inDays(0) });
    const save = async (id, user, room = { capacity: hours.capacity, hours: version }) => (await Call.insertStatement(env.DB, row(id, user), room).run()).meta.changes;
    assert.equal(await save('uno', 'ana'), 1);
    assert.equal(await save('dos', 'beto'), 0);
    assert.equal(await save('dos', 'beto', { capacity: 2, hours: 'otro horario' }), 0, 'ni si el horario cambió mientras tanto');
    assert.equal(await save('dos', 'beto', { capacity: 2, hours: version }), 1);
});

test('una sola llamada pendiente por persona; repetir la misma no crea otra', async () => {
    const env = await desk();
    const [first, again] = await Promise.all([ask(env, 'ana'), ask(env, 'ana')]);
    assert.deepEqual([first.status, again.status].sort(), [200, 201], 'un doble clic no es un error');
    assert.equal((await ask(env, 'ana', inDays(3))).details.reason, 'active');
    assert.equal((await one(env, 'SELECT COUNT(*) AS n FROM calls')).n, 1);
    const [x, y] = await Promise.all([ask(env, 'beto', inDays(3)), ask(env, 'beto', inDays(4))]);
    assert.deepEqual([x.status, y.status].sort(), [201, 409]);
});

test('nadie ve ni cambia la llamada de otra persona', async () => {
    const env = await desk();
    const { call } = await ask(env, 'ana', inDays(2), { note: 'secreto de ana', channel: 'phone', phone: '+1 305 555 0100' });
    const seen = await mine(env, 'beto');
    assert.equal(seen.call, null);
    assert.equal(/secreto|305 555/.test(JSON.stringify(seen)), false);
    assert.equal((await api(env, 'beto', 'DELETE', `/api/me/calls/${call.id}`)).status, 404);
    assert.equal((await api(env, 'beto', 'PUT', `/api/me/calls/${call.id}`, { action: 'change', start: inDays(3), topic: 'other', channel: 'video' })).status, 404);
    assert.equal((await api(env, null, 'GET', '/api/me/calls')).status, 401);
    for (const [method, path] of [['GET', ''], ['POST', ''], ['GET', '/hours'], ['PUT', '/hours'], ['PUT', `/${call.id}`]]) assert.equal((await api(env, 'ana', method, `/api/admin/calls${path}`, method === 'GET' ? undefined : {})).status, 403, `${method} ${path}`);
    assert.equal((await mine(env, 'ana')).call.status, 'requested');
    // El equipo no pide llamadas consigo mismo, y quien colabora no recibe correos ni cuentas.
    assert.deepEqual([(await mine(env, 'edi')).staff, (await ask(env, 'edi')).status], [true, 403]);
    const list = JSON.stringify(await team(env, 'edi'));
    assert.equal(/@example|"userId"/.test(list), false);
    assert.equal((await team(env, 'jefa')).calls[0].userId, 'ana');
});

test('quitar unas horas con llamadas puestas avisa y no cancela ninguna', async () => {
    const env = await desk();
    const { call } = await ask(env, 'ana', inDays(2));
    await act(env, 'jefa', call.id, 'confirm');
    const { updated_at } = await api(env, 'jefa', 'GET', '/api/admin/calls/hours');
    const afternoon = { hours: { ...HOURS, week: allWeek(['14:00', '16:00']) }, updated_at };
    const warned = await api(env, 'jefa', 'PUT', '/api/admin/calls/hours', afternoon);
    assert.deepEqual([warned.error, warned.details.outside], ['needs_confirmation', 1]);
    const saved = await api(env, 'jefa', 'PUT', '/api/admin/calls/hours', afternoon, CONFIRM);
    assert.equal(saved.status, 200);
    const seen = await mine(env, 'ana');
    assert.deepEqual([seen.call.status, seen.call.start], ['confirmed', inDays(2)]);
    assert.ok(seen.slots.every((slot) => ['14:00', '14:30', '15:00', '15:30'].includes(schoolTime(slot))));
    assert.equal((await api(env, 'edi', 'PUT', '/api/admin/calls/hours', afternoon, CONFIRM)).error, 'stale', 'dos personas no se pisan el horario');
    // Dejar de publicar tampoco cancela.
    await api(env, 'jefa', 'PUT', '/api/admin/calls/hours', { hours: { ...afternoon.hours, open: false }, updated_at: saved.updated_at }, CONFIRM);
    const closed = await mine(env, 'ana');
    assert.deepEqual([closed.open, closed.slots, closed.call.status], [false, [], 'confirmed']);
});

test('el equipo propone fechas y la persona elige una; si otra la ocupó, se le dice', async () => {
    const env = await desk();
    const { call } = await ask(env, 'ana', inDays(2));
    const proposed = await act(env, 'edi', call.id, 'propose', { options: [inDays(3), inDays(4)], message: 'Ese día no podemos.' });
    assert.deepEqual([proposed.call.status, proposed.call.previous, proposed.counts.waiting, proposed.counts.requests], ['proposed', inDays(2), 0, 1]);
    assert.equal((await mine(env, 'beto')).slots.includes(inDays(2)), true, 'la hora anterior queda libre');
    assert.equal((await ask(env, 'beto', inDays(3))).status, 201);
    const seen = await mine(env, 'ana');
    assert.deepEqual(seen.call.options.map((option) => option.free), [false, true]);
    const accept = (start) => api(env, 'ana', 'PUT', `/api/me/calls/${call.id}`, { action: 'accept', start, updated_at: seen.call.updatedAt });
    assert.equal((await accept(inDays(3))).details.reason, 'taken');
    assert.equal((await accept(inDays(5))).details.reason, 'option');
    const chosen = await accept(inDays(4));
    assert.equal(chosen.call.status, 'confirmed');
    assert.equal(chosen.call.message, '', 'lo que se dijo de las fechas propuestas ya no acompaña a la llamada confirmada');
    assert.deepEqual(await kinds(env, 'ana'), ['proposed', 'confirmed']);
});

test('desde una conversación se propone una llamada, sin duplicarla', async () => {
    const env = await desk();
    await api(env, 'ana', 'POST', '/api/me/chat/messages', { body: 'Hola', clientId: 'prueba-000001' });
    const { id: chat } = await one(env, "SELECT id FROM chats WHERE user_id = 'ana'");
    const propose = () => api(env, 'edi', 'POST', '/api/admin/calls', { chat, options: [inDays(2)], topic: 'course', channel: 'video' });
    const created = await propose();
    assert.deepEqual([created.status, created.call.status, created.call.chat, created.call.name], [201, 'proposed', chat, 'Ana Mora']);
    assert.equal((await propose()).status, 409);
    assert.equal((await team(env, 'edi', `?chat=${chat}`)).calls[0].id, created.call.id);
    assert.equal((await api(env, 'edi', 'POST', '/api/admin/calls', { chat: 'otra', options: [inDays(2)] })).status, 404);
    assert.equal((await mine(env, 'ana')).call.options.length, 1);
});

test('al proponer una llamada por teléfono, el equipo no recibe el del perfil hasta que la persona acepta', async () => {
    const env = await desk();
    await env.DB.prepare("UPDATE users SET phone = '+506 8888 7777' WHERE id = 'ana'").run();
    await api(env, 'ana', 'POST', '/api/me/chat/messages', { body: 'Hola', clientId: 'prueba-000001' });
    const { id: chat } = await one(env, "SELECT id FROM chats WHERE user_id = 'ana'");
    const created = await api(env, 'edi', 'POST', '/api/admin/calls', { chat, options: [inDays(2)], topic: 'course', channel: 'phone' });
    assert.equal(created.status, 201);
    assert.doesNotMatch(JSON.stringify([created, await team(env, 'edi', `?chat=${chat}`), await act(env, 'edi', created.call.id, 'propose', { options: [inDays(3)] })]), /8888/);
    const { call } = await mine(env, 'ana');
    assert.equal(call.phone, '+506 8888 7777', 'quien estudia ve a qué número la van a llamar');
    assert.equal((await api(env, 'ana', 'PUT', `/api/me/calls/${call.id}`, { action: 'accept', start: inDays(3) })).status, 200);
    assert.equal((await team(env, 'edi', `?chat=${chat}`)).calls[0].phone, '+506 8888 7777');
});

test('datos con otra forma se rechazan sin error del servidor', async () => {
    const env = await desk();
    const { hours } = await api(env, 'edi', 'GET', '/api/admin/calls/hours');
    const put = (change, updated_at) => api(env, 'edi', 'PUT', '/api/admin/calls/hours', { hours: { ...hours, ...change }, updated_at });
    assert.equal((await put({}, 'no es una fecha')).status, 409);
    assert.equal((await put({ week: { 1: [[['09:00'], ['10:00']]] } })).status, 400);
    for (const topic of [['course'], { toString: 1 }]) assert.equal((await ask(env, 'ana', inDays(2), { topic })).status, 400);
    assert.equal((await ask(env, 'ana', inDays(2), { note: { toString: 1 } })).status, 201);
});

test('cancelar: el equipo escribe por qué, y quien iba a atender se entera si cancela la persona', async () => {
    const env = await desk();
    const { call } = await ask(env, 'ana', inDays(2));
    await act(env, 'edi', call.id, 'confirm');
    assert.equal((await act(env, 'edi', call.id, 'cancel')).details.reason, 'reason');
    await act(env, 'edi', call.id, 'cancel', { reason: 'Ese día no atendemos.' });
    assert.equal((await mine(env, 'ana')).cancelled.reason, 'Ese día no atendemos.');
    assert.deepEqual(await kinds(env, 'ana'), ['confirmed', 'cancelled']);
    assert.equal((await act(env, 'edi', call.id, 'confirm')).details.reason, 'closed');
    const again = await ask(env, 'ana', inDays(2));
    assert.deepEqual([again.status, again.cancelled], [201, null], 'la hora volvió a quedar libre');
    await act(env, 'edi', again.call.id, 'confirm');
    assert.equal((await api(env, 'ana', 'DELETE', `/api/me/calls/${again.call.id}`)).status, 200);
    assert.equal((await api(env, 'ana', 'DELETE', `/api/me/calls/${again.call.id}`)).status, 200, 'dos veces no es un error');
    const upcoming = await team(env, 'edi', '?view=upcoming');
    assert.deepEqual([upcoming.calls.length, upcoming.dropped.map((row) => row.id)], [0, [again.call.id]]);
});

test('cambiar la hora vuelve a pedir confirmación, y dos cambios a la vez no se pisan', async () => {
    const env = await desk();
    const { call } = await ask(env, 'ana', inDays(2));
    await act(env, 'edi', call.id, 'confirm');
    const { call: before } = await mine(env, 'ana');
    const change = (start) => api(env, 'ana', 'PUT', `/api/me/calls/${call.id}`, { action: 'change', start, topic: 'course', channel: 'video', updated_at: before.updatedAt });
    const [a, b] = await Promise.all([change(inDays(3)), change(inDays(4))]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const { call: after } = await mine(env, 'ana');
    assert.deepEqual([after.status, after.previous, after.link], ['requested', inDays(2), '']);
    const old = await api(env, 'edi', 'PUT', `/api/admin/calls/${call.id}`, { action: 'confirm', updated_at: before.updatedAt });
    assert.equal(old.error, 'stale');
});

test('confirmación automática, y más de una llamada a la vez', async () => {
    const env = await desk({ confirm: 'auto', capacity: 2 });
    const first = await ask(env, 'ana');
    assert.deepEqual([first.call.status, first.call.link], ['confirmed', HOURS.link]);
    assert.deepEqual(await kinds(env, 'ana'), ['confirmed']);
    assert.equal((await ask(env, 'beto')).status, 201);
    assert.equal((await ask(env, 'nadie')).status, 409, 'la tercera ya no cabe');
    // El equipo sí puede ponerla, pero se le pregunta.
    const suggested = await api(env, 'nadie', 'POST', '/api/me/calls', { options: [inDays(2)], topic: 'other', channel: 'video' });
    assert.equal(suggested.call.status, 'requested', 'una hora fuera de las publicadas siempre la confirma una persona');
    assert.equal((await act(env, 'edi', suggested.call.id, 'confirm')).error, 'needs_confirmation');
    assert.equal((await act(env, 'edi', suggested.call.id, 'confirm', {}, CONFIRM)).call.status, 'confirmed');
});

test('«Es hoy» se avisa una vez, y la agenda del equipo muestra las confirmadas', async () => {
    const env = await desk();
    const { call } = await ask(env, 'ana', inDays(2, '10:30'));
    await act(env, 'edi', call.id, 'confirm');
    const morning = Date.parse(inDays(2, '00:10'));
    await announceTodayCalls(env, morning);
    await announceTodayCalls(env, morning);
    await announceTodayCalls(env, Date.parse(inDays(1, '00:10')));
    assert.deepEqual(await kinds(env, 'ana'), ['confirmed', 'today']);
    const day = dayIn(inDays(2), 'America/Costa_Rica');
    const { items } = await api(env, 'edi', 'GET', `/api/admin/agenda?from=${day}&to=${day}`);
    assert.deepEqual(items.filter((item) => item.type === 'call').map(({ date, time, title }) => [date, time, title]), [[day, '10:30', 'Ana Mora']]);
});

test('pedir y cancelar sin parar tiene un límite', async () => {
    const env = await desk();
    let last = null;
    for (let turn = 0; turn < 10 && last?.status !== 429; turn += 1) {
        last = await ask(env, 'ana', inDays(2 + (turn % 5)));
        if (last.call) last = await api(env, 'ana', 'DELETE', `/api/me/calls/${last.call.id}`);
    }
    assert.equal(last.status, 429);
});
