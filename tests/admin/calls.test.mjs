// Llamadas en el panel: lo que se ve de cada una, el horario y la demostración completa, que comparte las llamadas con el campus.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useLanguage } from '../../site/admin/core/language.js';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };
const { callCard, callList, callsPage, hoursPage, hoursPreview, proposeForm, stateOf, theirTime } = await import('../../site/admin/views/calls.js');
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const { demoStudentCalls, demoCallNotices, resetDemoCalls } = await import('../../site/js/demo-calls.js');
const { NO_HOURS } = await import('../../site/js/call-rules.js');

const later = (days) => { const date = new Date(Date.now() + days * 864e5); date.setUTCHours(15, 0, 0, 0); return date.toISOString(); };
const call = (changes = {}) => ({ id: 'k1', status: 'requested', live: true, name: 'Ana <b>Mora</b>', chat: null, start: later(2), end: later(2), duration: 30, options: [], topic: 'course', channel: 'video', phone: null, note: '', timezone: 'Europe/Madrid', link: '', message: '', assignedTo: null, cancelledBy: null, reason: '', previous: null, updatedAt: 'x', ...changes });

test('una llamada dice las dos horas, escapa lo que escribió la persona y ofrece lo que toca', () => {
    const html = callCard(call({ note: '<script>x</script>' }));
    assert.ok(!html.includes('<script>x') && !html.includes('<b>Mora'));
    assert.match(html, /9:00/);
    assert.match(html, /en Madrid/);
    assert.match(html, /data-call="confirm"[\s\S]*data-call="propose"[\s\S]*data-call="cancel"/);
    assert.match(callCard(call({ status: 'confirmed' })), /Falta el enlace/);
    assert.equal(stateOf(call({ status: 'confirmed', live: false })), 'late');
    assert.match(callCard(call({ status: 'confirmed', live: false })), /data-call="done"[\s\S]*data-call="missed"/);
    assert.match(callCard(call({ status: 'requested', live: false })), /Pasó sin respuesta/);
    assert.doesNotMatch(callCard(call({ status: 'cancelled', live: false, cancelledBy: 'team', reason: 'No hay luz' })), /data-call=/);
});

test('la hora de la persona sale solo si su reloj marca otra, y dice el día si allá es otro', () => {
    assert.equal(theirTime('2027-01-05T15:00:00Z', 'America/Costa_Rica'), '');
    assert.equal(theirTime('2027-01-05T15:00:00Z', 'America/Chicago'), '');
    assert.match(theirTime('2027-01-06T00:30:00Z', 'Europe/Madrid'), /^mié.* 1:30.*Madrid$/);
});

test('sin llamadas ni horario publicado se explica qué pasa y cómo publicarlo', () => {
    assert.match(callList({ calls: [], open: false }, 'requests'), /no está publicado[\s\S]*#\/llamadas\?ver=horario/);
    assert.match(callList({ calls: [], open: true }, 'requests'), /No hay llamadas por confirmar/);
    const both = callList({ calls: [call(), call({ id: 'k2', status: 'proposed', start: null, options: [later(3)] })], open: true }, 'requests');
    assert.match(both, /Esperando su respuesta/);
    assert.match(callsPage({ data: { calls: [], counts: { requests: 0, upcoming: 2, past: 0 }, open: true, page: 1, pageSize: 50, total: 0 }, slug: 'proximas' }), /aria-current="true"[^>]*>Próximas/);
});

test('el horario se dibuja con sus días y dice cuántas horas quedan', () => {
    const hours = { ...NO_HOURS, open: true, week: { ...NO_HOURS.week, 1: [['09:00', '12:00']] }, closed: ['2027-01-01'], notice: 3 };
    const html = hoursPage({ hours, counts: { requests: 0, upcoming: 0, past: 0 }, slots: ['2027-01-04T15:00:00.000Z'] });
    assert.match(html, /name="from-1-0" value="09:00"/);
    assert.match(html, /data-off="2027-01-01"/);
    assert.match(html, /<option value="3" selected>3 horas/, 'una anticipación que no está en la lista se conserva');
    assert.match(html, /1 hora libre en 1 día/);
    assert.match(hoursPreview({ problem: 'Falta algo <b>' }), /Falta algo &lt;b&gt;/);
    assert.equal((proposeForm({ name: 'Ana', dates: [], team: [], me: null }).match(/type="date"/g) ?? []).length, 3);
});

const ask = (method, path, body, options) => demoRequest(method, path, body, options);
test('demostración: lo que se pide en el campus llega al panel, y la respuesta vuelve con su aviso', async (t) => {
    t.after(() => { useLanguage('es'); resetDemoCalls(); });
    startSession('editor');
    const before = await ask('GET', '/api/admin/calls');
    assert.equal(before.counts.waiting, 1);
    const { slots, example } = await demoStudentCalls.show();
    assert.ok(example && slots.length > 10);
    const asked = await demoStudentCalls.store({ start: slots[0], topic: 'course', channel: 'video', note: 'Hola', timezone: 'America/New_York' });
    assert.equal(asked.call.status, 'requested');
    await assert.rejects(demoStudentCalls.store({ start: slots[1], topic: 'course', channel: 'video' }), { code: 'conflict' });
    const list = await ask('GET', '/api/admin/calls');
    const mine = list.calls.find((row) => row.note === 'Hola');
    assert.equal(list.counts.waiting, 2);
    await ask('PUT', `/api/admin/calls/${mine.id}`, { action: 'confirm', link: 'https://meet.example.com/x', updated_at: mine.updatedAt });
    const seen = await demoStudentCalls.show();
    assert.deepEqual([seen.call.status, seen.call.link], ['confirmed', 'https://meet.example.com/x']);
    assert.deepEqual(demoCallNotices().filter((row) => row.date).map((row) => row.kind), ['call_confirmed']);
    const day = new Date(Date.parse(slots[0]) - 6 * 36e5).toISOString().slice(0, 10);
    assert.equal((await ask('GET', `/api/admin/agenda?from=${day}&to=${day}`)).items.filter((item) => item.type === 'call' && item.id === mine.id).length, 1);
});

test('demostración: el horario se cambia sin cancelar nada, y deja de ser el de ejemplo', async (t) => {
    t.after(() => resetDemoCalls());
    startSession('admin');
    const { hours, updated_at: version } = await ask('GET', '/api/admin/calls/hours');
    const next = { hours: { ...hours, week: { ...NO_HOURS.week, 6: [['09:00', '10:00']] } }, updated_at: version };
    await assert.rejects(ask('PUT', '/api/admin/calls/hours', next), { code: 'needs_confirmation' });
    const saved = await ask('PUT', '/api/admin/calls/hours', next, { confirmed: true });
    assert.equal(saved.example, false);
    assert.equal((await ask('GET', '/api/admin/calls')).counts.waiting, 1);
    await assert.rejects(ask('PUT', '/api/admin/calls/hours', next, { confirmed: true }), { code: 'stale' });
});
