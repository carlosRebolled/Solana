// Calendario personal: qué días cae cada anotación, qué pasa al moverla, cambiarla o quitarla, y cómo se unen dos dispositivos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanEntry, cleanEntries, occurrences, nextTime, changeEntry, removeEntry, markEntry, difference, restore, repeatRule, isDay } from '../../../site/js/planner-rules.js';
import { mergeState } from '../../src/lib/stateMerge.js';
import { stateKey } from '../../src/requests/site.js';

const entry = (extra) => cleanEntry({ id: 'a', kind: 'todo', title: 'Leer', date: '2026-12-23', ...extra });
const on = (list, from, to) => occurrences(list, from, to).map(({ date }) => date).sort();

test('una anotación se limpia: sin título o con un día imposible no entra, y lo raro toma su valor normal', () => {
    assert.equal(cleanEntry({ id: 'a', title: '  ', date: '2026-12-23' }), null);
    assert.equal(cleanEntry({ id: 'a', title: 'x', date: '2026-02-30' }), null);
    assert.equal(isDay('2028-02-29'), true);
    assert.deepEqual(cleanEntry({ id: 'a', kind: 'raro', title: ' Hola   tú ', date: '2026-12-23', color: 'url(x)', time: '25:00', end: '10:00', done: ['2026-12-23'] }), { id: 'a', kind: 'note', title: 'Hola tú', date: '2026-12-23', color: 'sand' });
    assert.equal(entry({ time: '10:00', end: '09:00' }).end, undefined, 'el fin va después del inicio');
    assert.deepEqual(cleanEntries({ roto: true }), []);
    assert.equal(cleanEntries([null, 'x', entry()]).length, 1);
});

test('se repite cada semana o cada mes; en un mes corto cae el último día', () => {
    assert.deepEqual(on([entry({ repeat: 'week' })], '2026-12-01', '2027-01-10'), ['2026-12-23', '2026-12-30', '2027-01-06']);
    assert.deepEqual(on([entry({ repeat: 'week', until: '2026-12-30' })], '2026-12-01', '2027-01-10'), ['2026-12-23', '2026-12-30']);
    assert.deepEqual(on([entry({ date: '2026-12-31', repeat: 'month' })], '2027-01-01', '2027-05-01'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    // Años después sigue cayendo el mismo día de la semana y no tarda por eso.
    assert.deepEqual(on([entry({ repeat: 'week' })], '2036-12-22', '2036-12-28'), ['2036-12-24']);
    assert.equal(nextTime(entry({ date: '2026-01-31', repeat: 'month' }), '2026-02-01'), '2026-02-28');
    assert.equal(nextTime(entry(), '2026-12-24'), null);
});

test('mover algo que no se repite: cambia de día y sigue marcado como hecho', () => {
    const [moved] = changeEntry([entry({ done: ['2026-12-23'] })], 'a', '2026-12-23', { date: '2026-12-25' }, { newId: 'b' });
    assert.deepEqual([moved.date, moved.done], ['2026-12-25', ['2026-12-25']]);
});

test('mover uno que se repite: solo ese día, ese y los que siguen, o todos', () => {
    const list = [entry({ repeat: 'week', done: ['2026-12-23'], skip: ['2027-01-13'] })];
    const change = (scope) => changeEntry(list, 'a', '2026-12-30', { date: '2026-12-31' }, { scope, newId: 'b' });
    assert.deepEqual(on(change('one'), '2026-12-01', '2027-01-21'), ['2026-12-23', '2026-12-31', '2027-01-06', '2027-01-20']);
    const next = change('next');
    assert.deepEqual(on(next, '2026-12-01', '2027-01-21'), ['2026-12-23', '2026-12-31', '2027-01-07', '2027-01-21']);
    assert.deepEqual(next.map(({ until }) => until), ['2026-12-29', undefined]);
    const all = change('all');
    assert.deepEqual(on(all, '2026-12-01', '2027-01-21'), ['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-21']);
    assert.deepEqual(all[0].done, ['2026-12-24'], 'lo hecho se mueve con su día');
    // Desde la primera vez, «ese y los que siguen» son todos: no se parte en dos.
    assert.equal(changeEntry(list, 'a', '2026-12-23', { title: 'Otro' }, { scope: 'next', newId: 'b' }).length, 1);
    // Dejar de repetirse deja solo el día elegido.
    assert.deepEqual(on(changeEntry(list, 'a', '2026-12-30', { repeat: '' }, { scope: 'all', newId: 'b' }), '2026-12-01', '2027-02-01'), ['2026-12-30']);
});

test('mover una serie de cada mes conserva el día elegido en todos los meses', () => {
    const moved = changeEntry([entry({ date: '2026-12-10', repeat: 'month' })], 'a', '2027-01-10', { date: '2027-01-15' }, { scope: 'all', newId: 'b' });
    assert.deepEqual(on(moved, '2026-12-01', '2027-02-28'), ['2026-12-15', '2027-01-15', '2027-02-15']);
});

test('cambiar el título en un mes corto no corre una serie del día 31', () => {
    const list = [entry({ date: '2027-01-31', repeat: 'month', done: ['2027-01-31', '2027-02-28'] })];
    const all = ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'];
    // El formulario manda siempre la fecha, aunque no haya cambiado.
    const [whole] = changeEntry(list, 'a', '2027-02-28', { title: 'Pagar', date: '2027-02-28' }, { scope: 'all', newId: 'b' });
    assert.equal(whole.title, 'Pagar');
    assert.deepEqual([on([whole], '2027-01-01', '2027-05-31'), whole.done], [all, ['2027-01-31', '2027-02-28']]);
    const parts = changeEntry(list, 'a', '2027-02-28', { title: 'Pagar', date: '2027-02-28' }, { scope: 'next', newId: 'b' });
    assert.deepEqual(parts.map((part) => [part.title, on([part], '2027-01-01', '2027-05-31')]), [['Leer', all.slice(0, 1)], ['Pagar', all.slice(1)]]);
    assert.deepEqual(parts.map((part) => part.done), [['2027-01-31'], ['2027-02-28']]);
    // Moverla sí la corre.
    assert.deepEqual(on(changeEntry(list, 'a', '2027-02-28', { date: '2027-02-27' }, { scope: 'all', newId: 'b' }), '2027-01-01', '2027-03-31'), ['2027-01-27', '2027-02-27', '2027-03-27']);
});

test('una serie con último día: al moverla no pierde ninguna vez', () => {
    const list = [entry({ repeat: 'week', until: '2027-01-06' })];
    assert.deepEqual(on(changeEntry(list, 'a', '2026-12-23', { date: '2026-12-26' }, { scope: 'all', newId: 'b' }), '2026-12-01', '2027-03-01'), ['2026-12-26', '2027-01-02', '2027-01-09']);
    assert.deepEqual(on(changeEntry(list, 'a', '2026-12-23', { until: '2026-12-30' }, { scope: 'all', newId: 'b' }), '2026-12-01', '2027-03-01'), ['2026-12-23', '2026-12-30']);
});

test('quitar: solo un día, los que siguen o todo; si no queda ninguno, desaparece', () => {
    const list = [entry({ repeat: 'week' })];
    assert.deepEqual(on(removeEntry(list, 'a', '2026-12-30', { scope: 'one' }), '2026-12-01', '2027-01-07'), ['2026-12-23', '2027-01-06']);
    assert.deepEqual(on(removeEntry(list, 'a', '2026-12-30', { scope: 'next' }), '2026-12-01', '2027-01-07'), ['2026-12-23']);
    assert.deepEqual(removeEntry(list, 'a', '2026-12-23', { scope: 'next' }), []);
    assert.deepEqual(removeEntry(list, 'a', '2026-12-30', { scope: 'all' }), []);
    assert.deepEqual(removeEntry([entry({ repeat: 'week', until: '2026-12-25' })], 'a', '2026-12-23', { scope: 'one' }), []);
});

test('hecho es de cada día, y deshacer devuelve solo lo que se tocó', () => {
    const list = [entry({ repeat: 'week' }), entry({ id: 'z', title: 'Otra' })];
    const marked = markEntry(list, 'a', '2026-12-30', true);
    assert.deepEqual(occurrences(marked, '2026-12-23', '2027-01-06').filter(({ entry: { id } }) => id === 'a').map(({ done }) => done), [false, true, false]);
    assert.deepEqual(markEntry(marked, 'a', '2026-12-30', false), list);
    const changes = difference(list, removeEntry(list, 'a', '2026-12-23'));
    // Mientras tanto llegó algo de otro dispositivo: se queda.
    assert.deepEqual(restore([entry({ id: 'z', title: 'Otra' }), entry({ id: 'nueva' })], changes).map(({ id }) => id).sort(), ['a', 'nueva', 'z']);
});

test('regla del archivo .ics: en los meses cortos, el último día', () => {
    assert.equal(repeatRule(entry()), '');
    assert.equal(repeatRule(entry({ repeat: 'week', until: '2027-01-06' })), 'RRULE:FREQ=WEEKLY;UNTIL=20270106');
    assert.equal(repeatRule(entry({ repeat: 'month', time: '18:00', until: '2027-01-23' })), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=23;UNTIL=20270123T235959');
    assert.equal(repeatRule(entry({ date: '2026-12-31', repeat: 'month' })), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
});

test('dos dispositivos: quedan las anotaciones de los dos y los dos cambios de una misma', () => {
    assert.equal(stateKey('solara-demo-calendar'), 'solara-demo-calendar');
    const merge = (base, mine, theirs) => JSON.parse(mergeState('solara-demo-calendar', { base: JSON.stringify(base), mine: JSON.stringify(mine), theirs: JSON.stringify(theirs) }));
    assert.deepEqual(merge([], [entry()], [entry({ id: 'b' })]).map(({ id }) => id), ['b', 'a']);
    // Aquí se movió y allá se marcó como hecha.
    const base = entry({ repeat: 'week', time: '08:00', done: ['2026-12-23'] });
    const [both] = merge([base], [{ ...base, title: 'Leer más', done: ['2026-12-23', '2026-12-30'] }], [{ ...base, time: undefined, done: ['2027-01-06'] }]);
    assert.deepEqual([both.title, both.time, both.done], ['Leer más', undefined, ['2026-12-30', '2027-01-06']]);
    // Borrada aquí y sin cambios allá: se va.
    assert.deepEqual(merge([base], [], [base, entry({ id: 'b' })]).map(({ id }) => id), ['b']);
});
