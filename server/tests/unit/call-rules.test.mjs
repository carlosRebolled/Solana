// Cuentas de las llamadas (site/js/call-rules.js): qué horas se ofrecen y qué hora ve cada quien, también cuando su país cambia de horario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CallProblem, NO_HOURS, callNotice, callText, cleanHours, cleanLink, cleanOptions, cleanRequest, dayIn, firstChoices, hourIn, insideHours, schoolMoment, slotsOf } from '../../../site/js/call-rules.js';

// Lunes 8 de marzo de 2027, 6:00 en Costa Rica.
const NOW = Date.parse('2027-03-08T12:00:00Z');
const hours = (changes = {}) => cleanHours({ ...NO_HOURS, open: true, notice: 0, ahead: 13, week: { 1: [['09:00', '10:00']], 3: [['17:30', '19:00']] }, ...changes });
const fails = (run, code) => assert.throws(run, (error) => error instanceof CallProblem && error.code === code, code);

test('las horas salen del horario del equipo, en UTC, y solo mientras quepa la llamada completa', () => {
    assert.deepEqual(slotsOf(hours({ ahead: 2 }), { now: NOW }), ['2027-03-08T15:00:00.000Z', '2027-03-08T15:30:00.000Z', '2027-03-10T23:30:00.000Z', '2027-03-11T00:00:00.000Z', '2027-03-11T00:30:00.000Z']);
    assert.equal(slotsOf(hours({ ahead: 1, duration: 45 }), { now: NOW }).length, 1, '45 minutos caben una vez en una hora');
    assert.deepEqual(slotsOf(NO_HOURS, { now: NOW }), [], 'sin horario publicado no se inventa ninguna');
    assert.deepEqual(slotsOf({ ...hours(), open: false }, { now: NOW }), []);
});

test('anticipación, días sin atención y llamadas a la vez', () => {
    assert.equal(slotsOf(hours({ ahead: 1, notice: 3 }), { now: NOW }).length, 2, 'justo a tres horas todavía se puede');
    assert.equal(slotsOf(hours({ ahead: 1, notice: 4 }), { now: NOW }).length, 0);
    assert.equal(slotsOf(hours({ ahead: 1 }), { now: Date.parse('2027-03-08T15:00:00Z') }).length, 1, 'la que empieza ahora mismo ya no');
    assert.equal(slotsOf(hours({ ahead: 2, closed: ['2027-03-08'] }), { now: NOW }).length, 3);
    const busy = [{ starts_at: '2027-03-08T15:00:00.000Z', ends_at: '2027-03-08T15:30:00.000Z' }];
    assert.deepEqual(slotsOf(hours({ ahead: 1 }), { now: NOW, busy }), ['2027-03-08T15:30:00.000Z'], 'la de al lado sigue libre');
    assert.equal(slotsOf(hours({ ahead: 1, capacity: 2 }), { now: NOW, busy }).length, 2);
    // Una de otra duración que cruza dos horas ocupa las dos.
    assert.equal(slotsOf(hours({ ahead: 1 }), { now: NOW, busy: [{ starts_at: '2027-03-08T15:15:00.000Z', ends_at: '2027-03-08T15:45:00.000Z' }] }).length, 0);
});

test('las 9:00 de Costa Rica siguen siendo las 9:00 aunque Nueva York y Madrid cambien de hora', () => {
    // Nueva York adelanta el 14 de marzo de 2027; Madrid, el 28.
    const clock = (day, zone) => hourIn(schoolMoment(day, '09:00'), zone);
    assert.deepEqual(['2027-03-08', '2027-03-15', '2027-03-29'].map((day) => [clock(day, 'America/New_York'), clock(day, 'Europe/Madrid')]), [[10, 16], [11, 16], [11, 17]]);
    assert.deepEqual(['2026-10-30', '2026-11-02'].map((day) => clock(day, 'America/New_York')), [11, 10], 'y al volver en noviembre');
    assert.equal(schoolMoment('2027-03-15', '09:00'), '2027-03-15T15:00:00.000Z');
    assert.equal(callText('2027-03-08T15:00:00.000Z', 'America/New_York', 'en').replaceAll('\u202f', ' '), 'Monday, March 8 at 10:00 AM (New York time, GMT-5)');
    assert.match(callText('2027-03-15T15:00:00.000Z', 'America/New_York', 'en'), /11:00/);
    assert.match(callText('2027-03-15T15:00:00.000Z', 'America/Costa_Rica', 'es'), /lunes.*15 de marzo.*9:00.*hora de Costa Rica, GMT-6/);
});

test('el día puede ser otro para quien vive lejos', () => {
    const evening = '2027-03-11T00:30:00.000Z'; // miércoles 18:30 en Costa Rica
    assert.deepEqual(['America/Costa_Rica', 'Europe/Madrid', 'Asia/Tokyo'].map((zone) => dayIn(evening, zone)), ['2027-03-10', '2027-03-11', '2027-03-11']);
    // La tarea diaria corre a la medianoche de Costa Rica: en Madrid esa llamada es mañana.
    const row = { starts_at: evening, options: [], timezone: 'Europe/Madrid' };
    assert.equal(callNotice('today', row, Date.parse('2027-03-10T06:10:00Z')).title_en, 'Your call with the team is tomorrow');
    assert.equal(callNotice('today', { ...row, timezone: null }, Date.parse('2027-03-10T06:10:00Z')).title_en, 'Your call with the team is today');
});

test('las tres primeras son de días distintos, a distintas horas y de día para quien elige', () => {
    const week = Object.fromEntries([1, 2, 3, 4, 5].map((day) => [day, [['08:00', '12:00'], ['13:00', '17:00']]]));
    const slots = slotsOf(hours({ week }), { now: NOW });
    for (const zone of ['America/New_York', 'Europe/Madrid', 'America/Los_Angeles']) {
        const three = firstChoices(slots, zone);
        assert.equal(new Set(three.map((slot) => dayIn(slot, zone))).size, 3, zone);
        assert.equal(new Set(three.map((slot) => hourIn(slot, zone))).size, 3, zone);
        assert.ok(three.every((slot) => hourIn(slot, zone) >= 8 && hourIn(slot, zone) < 21), zone);
    }
    assert.equal(firstChoices(slots.slice(0, 2), 'America/New_York').length, 2);
    assert.equal(firstChoices(slots.slice(0, 6), 'America/New_York').length, 3, 'con un solo día, tres horas de ese día');
    assert.deepEqual(firstChoices([], 'America/New_York'), []);
});

test('el horario se revisa entero antes de guardarlo', () => {
    fails(() => hours({ week: { 1: [['10:00', '09:00']] } }), 'ranges');
    fails(() => hours({ week: { 1: [['09:00', '11:00'], ['10:00', '12:00']] } }), 'ranges');
    fails(() => hours({ week: { 1: [['09:00', '09:15']] } }), 'ranges_short');
    fails(() => hours({ week: { 1: [['9:00', '25:00']] } }), 'ranges');
    fails(() => hours({ week: {} }), 'empty_week');
    fails(() => hours({ channels: [] }), 'no_channel');
    fails(() => hours({ closed: ['2027-02-30'] }), 'closed_day');
    fails(() => hours({ ahead: 1, notice: 48 }), 'notice_long');
    fails(() => hours({ duration: 7 }), 'hours');
    fails(() => hours({ capacity: 0 }), 'hours');
    for (const link of ['http://meet.example.com/a', 'javascript:alert(1)', 'https://', 'https://a b.com', 'https://user:pass@example.com', 'https://sala']) fails(() => cleanLink(link), 'link');
    assert.equal(cleanLink(' https://meet.example.com/a '), 'https://meet.example.com/a');
    assert.equal(insideHours(hours(), { starts_at: '2027-03-08T15:30:00.000Z', ends_at: '2027-03-08T16:00:00.000Z' }), true);
    assert.equal(insideHours(hours(), { starts_at: '2027-03-08T15:45:00.000Z', ends_at: '2027-03-08T16:15:00.000Z' }), false);
});

test('lo que se pide trae hora con zona, tema y teléfono si hace falta', () => {
    const body = { start: '2027-03-08T15:00:00.000Z', topic: 'course', channel: 'video' };
    const both = hours({ channels: ['video', 'phone'] });
    assert.equal(cleanRequest(body, both, NOW).start, body.start);
    fails(() => cleanRequest({ ...body, start: '2027-03-08T15:00' }, both, NOW), 'start');
    fails(() => cleanRequest({ ...body, start: '2027-03-08T10:00:00Z' }, both, NOW), 'past');
    fails(() => cleanRequest({ ...body, start: '2028-03-08T10:00:00Z' }, both, NOW), 'far');
    fails(() => cleanRequest({ ...body, topic: 'constructor' }, both, NOW), 'topic');
    fails(() => cleanRequest({ ...body, channel: 'phone', phone: 'llámame' }, both, NOW), 'phone');
    fails(() => cleanRequest({ ...body, channel: 'phone', phone: '+1 305 555 0100' }, hours(), NOW), 'channel');
    fails(() => cleanRequest({ ...body, note: 'a'.repeat(501) }, both, NOW), 'note');
    assert.equal(cleanRequest({ ...body, timezone: 'Marte/Norte' }, both, NOW).timezone, null);
    fails(() => cleanOptions(['2027-03-08T15:00:00Z', '2027-03-08T15:00:20Z'], NOW), 'options');
    fails(() => cleanOptions([], NOW), 'options');
});
