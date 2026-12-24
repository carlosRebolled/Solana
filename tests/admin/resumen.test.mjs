// Descargas de las listas, sellos y barra de filtros del panel.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };
const { demoRequest: call, demoCsv, startSession } = await import('../../site/admin/models/demo/server.js');
const { listSheet } = await import('../../site/admin/core/download.js');
const { downloadMenu, empty } = await import('../../site/admin/core/html.js');
const { stamp, stampOfDay, SECTION_STAMP } = await import('../../site/admin/core/stamp.js');
const { STAMP_PLACES } = await import('../../site/js/stamp-places.js');
const { filterBar, filterSelect, exportNote } = await import('../../site/admin/core/filters.js');

const EVIL = '<img src=x onerror=alert(1)>';

test('demostración: el Excel trae las mismas columnas y filas que el CSV, con sus filtros, y queda en el registro', async () => {
    startSession('admin');
    for (const [kind, filters] of [['users', { role: 'student' }], ['orders', { status: 'paid' }], ['enrollments', {}], ['feedback', {}], ['leads', {}], ['students', { course: 'campo' }], ['scholarships', {}]]) {
        const lines = decodeURIComponent(demoCsv(kind, filters).split(',').slice(1).join(',')).replace(/^\uFEFF/, '').trimEnd().split('\r\n');
        const table = await call('GET', `/api/admin/export/${kind}?${new URLSearchParams({ ...filters, format: 'rows' })}`);
        assert.deepEqual(table.columns.map(({ title }) => title), lines[0].split(','), kind);
        assert.ok(table.rows.length && table.rows.every((row) => row.length === table.columns.length), kind);
    }
    const { entries } = await call('GET', '/api/admin/audit');
    assert.deepEqual([entries[0].action, JSON.parse(entries[0].detail).format], ['export', 'xlsx']);
});

test('demostración: colaboración solo descarga lo que ya podía ver', async () => {
    startSession('editor');
    for (const kind of ['users', 'orders', 'enrollments', 'leads', 'students', 'scholarships']) await assert.rejects(call('GET', `/api/admin/export/${kind}?format=rows`), (error) => error.status === 403, kind);
    assert.ok((await call('GET', '/api/admin/export/feedback?format=rows')).rows.length);
    startSession('admin');
});

test('hoja de Excel: dice qué es, con qué filtros y que las fechas van en hora UTC', () => {
    const sheet = listSheet({ name: 'Pedidos', columns: [{ title: 'Pedido', type: 'text' }, { title: 'Fecha', type: 'date' }], rows: [['A', '2026-12-01T00:00:00Z']], tags: ['Pagados'], generatedAt: new Date('2026-12-23T18:00:00Z') });
    assert.match(sheet.note, /Pedidos · Filtros: Pagados · generado .*UTC · Datos de ejemplo/);
    assert.deepEqual(sheet.columns.map(({ title }) => title), ['Pedido', 'Fecha (UTC)']);
});

test('menú «Descargar»: Excel y CSV, con los textos escapados', () => {
    const html = downloadMenu([{ kind: 'orders', name: EVIL, file: 'pedidos', url: '/x?a=1&b=2', query: { q: `"${EVIL}` } }], EVIL);
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /data-excel="orders"/);
    assert.match(html, /href="\/x\?a=1&amp;b=2" download="solara-pedidos-/);
    assert.deepEqual([exportNote({}, 9), exportNote({ q: 'a' }, 1)], ['La lista completa', 'La fila que ves con estos filtros']);
});

test('sellos: uno distinto cada día y uno fijo por sección vacía; sin resultados queda la lupa', () => {
    assert.equal(new Set(Array.from({ length: 7 }, (_, day) => stampOfDay(`2026-12-${20 + day}`))).size, STAMP_PLACES.length);
    assert.ok(Object.values(SECTION_STAMP).every((index) => stamp(index).includes('aria-hidden="true"')));
    assert.ok(STAMP_PLACES.every((place, index) => stamp(index).includes(place.es)), 'cada lámina lleva el nombre de su lugar');
    assert.match(empty('Nada', 3, { name: 'correos' }), /adm-stamp/);
    assert.doesNotMatch(empty('Nada', 3, { name: 'buscar' }), /adm-stamp/);
});

test('filtros en el celular: el botón cuenta los que están puestos y no sale si no hay', () => {
    const selects = filterSelect('estado', 'Estado', [['', 'Todos'], ['paid', 'Pagados']], 'paid');
    assert.match(filterBar({ label: 'Buscar', selects }), /Filtros \(1\)/);
    assert.doesNotMatch(filterBar({ label: 'Buscar' }), /data-filter-toggle/);
});
