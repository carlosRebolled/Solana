// Panel: lo que se avisa al salir de un campo y el teclado que sale en el celular.
import './es.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldProblem } from '../../site/admin/core/field-check.js';
import { field } from '../../site/admin/core/html.js';
import { couponForm } from '../../site/admin/views/sales.js';
import { filterBar } from '../../site/admin/core/filters.js';

const input = (wrong, values = {}, inside = '.adm-field') => ({ value: 'x', type: 'text', min: '', max: '', step: '', pattern: '', validity: { valid: !wrong, [wrong]: true }, closest: (selector) => (selector === inside ? {} : null), ...values });

test('al salir de un campo: dice qué está mal según lo que el campo pide', () => {
    for (const [wrong, values, text] of [
        ['typeMismatch', { type: 'email' }, /correo completo/],
        ['typeMismatch', { type: 'url' }, /https:\/\//],
        ['patternMismatch', { pattern: '[a-z0-9]+(-[a-z0-9]+)*' }, /minúsculas/],
        ['rangeOverflow', { type: 'number', min: '1', max: '100' }, /entre 1 y 100/],
        ['rangeUnderflow', { type: 'number', min: '1' }, /1 o más/],
        ['rangeOverflow', { type: 'number', max: '5' }, /5 o menos/],
        ['stepMismatch', { type: 'number', step: '1' }, /número entero/],
        ['stepMismatch', { type: 'number', step: '0.01' }, /decimales/]
    ]) assert.match(fieldProblem(input(wrong, values)), text);
});

test('al salir de un campo: calla si está bien, vacío, apagado, de solo lectura o es un buscador', () => {
    const bad = { type: 'email' };
    assert.equal(fieldProblem(input('', bad)), '');
    for (const quiet of [{ value: '  ' }, { disabled: true }, { readOnly: true }]) assert.equal(fieldProblem(input('typeMismatch', { ...bad, ...quiet })), '');
    assert.equal(fieldProblem(input('typeMismatch', bad, 'nada')), '');
    assert.equal(fieldProblem(input('typeMismatch', { ...bad, closest: () => ({}) })), '');
});

test('teclado del celular: números con o sin decimales, y completo si puede llevar signo menos', () => {
    assert.match(field('a', 'A', '', { type: 'number', attrs: 'min="0" step="1"' }), /inputmode="numeric"/);
    assert.match(field('a', 'A', '', { type: 'number', attrs: 'min="0" step="0.01"' }), /inputmode="decimal"/);
    assert.doesNotMatch(field('a', 'A', '', { type: 'number', attrs: 'min="-100" step="1"' }), /inputmode/);
    assert.equal(field('a', 'A', '', { type: 'number', attrs: 'step="0.01" inputmode="decimal"' }).match(/inputmode/g).length, 1);
    assert.match(couponForm(), /name="code"[^>]*autocapitalize="characters"/);
});

test('buscador: trae su equis con nombre', () => {
    assert.match(filterBar({ label: 'Buscar' }), /<button class="adm-search-clear" type="button" data-search-clear aria-label="Vaciar el buscador"/);
});
