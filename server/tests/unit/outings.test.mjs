// Salidas de campo: qué se guarda de cada página, sus cuentas, y cómo se unen dos dispositivos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOuting, cleanOutings, isBlank, minutesOf, lastVisit, openQuestion, placesOf, matches, recordOf, LIMITS, FULL, OUTINGS_KEY } from '../../../site/js/outing-rules.js';
import { mergeState } from '../../src/lib/stateMerge.js';
import { stateKey, MAX_STATE_BYTES } from '../../src/requests/site.js';

const outing = (extra) => cleanOuting({ id: 'a', date: '2026-12-23', place: 'Sendero del río', ...extra });

test('una salida se limpia: sin id o con un día imposible no entra, y lo vacío o desconocido no se guarda', () => {
    assert.equal(cleanOuting({ id: '', date: '2026-12-23' }), null);
    assert.equal(cleanOuting({ id: 'a', date: '2026-02-30' }), null);
    assert.deepEqual(cleanOuting({ id: 'a', date: '2026-12-23', start: '25:00', end: '10:05', weather: ['wind', 'sunny', 'nieve'], place: '  ', gps: [9.8, -83.9], measures: [['Agua', '12 cm'], ['', ''], 'x', ['Aire']] }),
        { id: 'a', date: '2026-12-23', end: '10:05', weather: ['sunny', 'wind'], measures: [['Agua', '12 cm'], ['Aire', '']] });
    assert.equal(outing({ seen: 'x'.repeat(19000) }).seen.length, LIMITS.seen * 3, 'tres cuadros llenos: lo que cabe al unir dos dispositivos');
    assert.equal(outing({ next: 'x'.repeat(9000) }).next.length, LIMITS.next);
    assert.equal(outing({ seen: 'uno \r\ndos ' }).seen, 'uno \ndos ', 'no se recorta lo que se está escribiendo');
    assert.deepEqual(cleanOutings({ roto: true }), []);
    assert.deepEqual(cleanOutings([null, outing({ id: 'viejo', date: '2026-01-02' }), outing()]).map(({ id }) => id), ['a', 'viejo']);
});

test('una página con solo la fecha, la hora o el curso está en blanco', () => {
    assert.equal(isBlank({ id: 'a', date: '2026-12-23', start: '08:00', course: 'campo' }), true);
    assert.equal(isBlank(outing({ place: ' ' })), true);
    assert.equal(isBlank(outing({ place: '', weather: ['rain'] })), false);
    assert.equal(isBlank(outing()), false);
});

test('duración: también si termina pasada la medianoche; sin las dos horas no se inventa', () => {
    assert.equal(minutesOf(outing({ start: '08:10', end: '10:40' })), 150);
    assert.equal(minutesOf(outing({ start: '22:30', end: '01:00' })), 150);
    assert.equal(minutesOf(outing({ start: '08:10' })), null);
    assert.equal(minutesOf(outing({ start: '08:10', end: '08:10' })), null);
});

test('la visita anterior al mismo lugar se encuentra aunque cambien tildes, mayúsculas o signos', () => {
    const list = [outing({ id: 'uno', date: '2026-10-01', next: '¿Sigue el nido?' }), outing({ id: 'dos', date: '2026-11-01', place: 'SENDERO  del rio.' }), outing({ id: 'otro', date: '2026-12-01', place: 'Playa' })];
    assert.equal(lastVisit(list, outing()).id, 'dos');
    assert.equal(lastVisit(list, list[1]).id, 'uno');
    assert.equal(lastVisit(list, list[0]), null, 'una visita posterior no cuenta');
    assert.equal(lastVisit(list, outing({ place: '' })), null);
    assert.equal(openQuestion(list), null, 'ya se volvió a ese lugar');
    assert.equal(openQuestion([list[0], list[2]]).question, '¿Sigue el nido?');
    assert.deepEqual(placesOf(list), ['Sendero del río', 'Playa']);
});

test('buscar mira todo lo escrito, y el resumen solo suma las horas que se anotaron', () => {
    const list = [outing({ start: '08:00', end: '10:00', measures: [['Temperatura', '18 °C']], ideas: 'Quizá llovió' }), outing({ id: 'b', date: '2026-12-01', place: 'Playa', start: '09:00' })];
    assert.equal(matches(list[0], 'RIO llovio'), true);
    assert.equal(matches(list[0], 'temperatura 18'), true);
    assert.equal(matches(list[0], 'playa'), false);
    assert.equal(matches(list[1], 'fundamentos', 'Fundamentos de campo'), true);
    assert.deepEqual(recordOf(list), { count: 2, days: 2, from: '2026-12-01', to: '2026-12-23', places: ['Sendero del río', 'Playa'], minutes: 120, timed: 1 });
});

test('dos dispositivos: quedan las salidas de los dos y lo escrito en cada uno', () => {
    assert.equal(stateKey(OUTINGS_KEY), 'solara-demo-outings');
    assert.ok(FULL < MAX_STATE_BYTES, 'se avisa antes de que el servidor lo rechace');
    const merge = (base, mine, theirs) => JSON.parse(mergeState(OUTINGS_KEY, { base: JSON.stringify(base), mine: JSON.stringify(mine), theirs: JSON.stringify(theirs) }));
    assert.deepEqual(merge([], [outing()], [outing({ id: 'b' })]).map(({ id }) => id), ['b', 'a']);
    const base = outing({ seen: 'Charcos', goal: 'Mirar' });
    const [both] = merge([base], [outing({ seen: 'Charcos\nUna rana', goal: 'Mirar' })], [outing({ seen: 'Charcos\nHuellas', goal: 'Contar aves', end: '10:00' })]);
    assert.deepEqual([both.seen, both.goal, both.end], ['Charcos\nUna rana\nHuellas', 'Contar aves', '10:00']);
    assert.equal(merge([base], [outing({ goal: 'Mirar' })], [outing({ seen: 'Charcos', goal: 'Otro' })])[0].seen, undefined, 'lo que se borró sigue borrado');
    // Lo que se junta de los dos puede pasar de lo que cabe en el cuadro: al leerlo no se corta.
    const [long] = merge([base], [outing({ seen: `Charcos\n${'a'.repeat(3900)}` })], [outing({ seen: `Charcos\n${'b'.repeat(3900)}` })]);
    assert.equal(cleanOuting(long).seen.length, long.seen.length);
    // Borrada aquí y sin cambios allá: se va. Si allá cambió, se queda.
    assert.deepEqual(merge([base], [], [base]), []);
    assert.equal(merge([base], [], [outing({ seen: 'Charcos y barro' })]).length, 1);
});
