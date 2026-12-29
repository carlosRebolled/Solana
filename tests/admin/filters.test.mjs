// Barra de filtros de las listas del panel: direcciones, fichas, cuenta de resultados y textos escapados.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportLabel, filterBar, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, readFilters } from '../../site/admin/core/filters.js';
import { adminRead } from '../../site/js/addresses.js';
import { matchesText, plain } from '../../site/admin/core/text.js';

const EVIL = '"><img src=x onerror=alert(1)>';

test('la dirección lleva solo los filtros puestos y se lee igual', () => {
    assert.equal(listUrl('pedidos'), '#/orders');
    assert.equal(listUrl('pedidos', { q: '', estado: 'paid', curso: null, nota: false, page: undefined }), '#/orders?status=paid');
    const url = listUrl('personas', { q: 'Ana & Mora #1', rol: 'team' });
    assert.deepEqual(readFilters(new URLSearchParams(adminRead(url).split('?')[1]), ['q', 'rol', 'pais']), { q: 'Ana & Mora #1', rol: 'team', pais: '' });
    assert.equal(hasFilters({ q: '', orden: 'name' }), false, 'el orden no quita filas');
    assert.equal(hasFilters({ estado: 'paid' }), true);
});

test('la cuenta dice qué tramo se ve y cada filtro se quita por separado', () => {
    const filters = { q: 'ana', estado: 'paid', orden: 'total' };
    const html = filterSummary({ section: 'pedidos', filters, labels: { q: (value) => `Busca: ${value}`, estado: () => 'Pagados', curso: 'no sale' }, total: 120, page: 2, pageSize: 50, one: 'pedido', many: 'pedidos' });
    assert.match(html, /data-result>51–100 de 120 pedidos</);
    assert.match(html, /href="#\/orders\?status=paid&amp;sort=total">Busca: ana/);
    assert.match(html, /href="#\/orders\?q=ana&amp;sort=total">Pagados/);
    assert.match(html, /href="#\/orders\?sort=total">Quitar filtros/, 'quitar filtros conserva el orden');
    assert.doesNotMatch(html, /no sale/);
    const one = filterSummary({ section: 'pedidos', filters: {}, total: 1, pageSize: 50, one: 'pedido', many: 'pedidos' });
    assert.match(one, />1 pedido</);
    assert.doesNotMatch(one, /Quitar/);
    assert.match(filterSummary({ section: 'x', filters: {}, total: 120, page: 9, pageSize: 50, one: 'pedido', many: 'pedidos' }), />120 pedidos</, 'una página que no existe no inventa un tramo');
});

test('la barra conserva lo que manejan las fichas y abre «Más filtros» solo si hace falta', () => {
    const bar = filterBar({ label: 'Buscar pedidos', hint: 'Número', q: 'ana', chips: [{ href: '#/orders', text: 'Todos', count: 3, on: true }, { href: '#/orders?status=paid', text: 'Pagados', count: 0 }], hidden: { estado: 'paid', vacio: '' }, selects: filterSelect('curso', 'Curso', [['', 'Todos'], { group: 'Abiertos', options: [['aves', 'Aves']] }], 'aves') });
    assert.match(bar, /aria-current="true">Todos \(3\)/);
    assert.match(bar, /is-zero"[^>]*>Pagados \(0\)/);
    assert.match(bar, /type="hidden" name="estado" value="paid"/);
    assert.doesNotMatch(bar, /name="vacio"/);
    assert.match(bar, /<optgroup label="Abiertos"><option value="aves" selected>Aves/);
    assert.match(bar, /type="submit">Buscar/);
    assert.match(filterBar({ label: 'x', live: true }), /data-list-search/);
    assert.doesNotMatch(filterBar({ label: 'x', live: true }), /type="submit"/, 'la que filtra al escribir no necesita botón');
    assert.match(moreFilters({ pais: 'CR', desde: '' }, ['pais', 'desde'], ''), /<details class="adm-more" open><summary>Más filtros \(1\)/);
    assert.match(moreFilters({ pais: '' }, ['pais'], ''), /<details class="adm-more"><summary>Más filtros</);
});

test('nada de lo que se escribe sale como HTML', () => {
    const all = filterBar({ id: EVIL, label: EVIL, hint: EVIL, q: EVIL, chips: [{ href: EVIL, text: EVIL }], hidden: { [EVIL]: EVIL }, selects: filterSelect(EVIL, EVIL, [[EVIL, EVIL], { group: EVIL, options: [[EVIL, EVIL]] }], EVIL) })
        + filterSummary({ section: 'x', filters: { q: EVIL }, labels: { q: (value) => `Busca: ${value}` }, total: 1, one: EVIL, many: EVIL });
    assert.doesNotMatch(all, /<img/);
});

test('descargas: con filtros dicen cuántas filas traen', () => {
    assert.equal(exportLabel({ q: '', orden: 'total' }, 120), 'Exportar CSV');
    assert.equal(exportLabel({ estado: 'paid' }, 12), 'Descargar estas 12 filas (CSV)');
    assert.equal(exportLabel({ estado: 'paid' }, 1), 'Descargar esta fila (CSV)');
});

test('buscar no distingue tildes, mayúsculas ni orden', () => {
    assert.equal(plain('JIMÉNEZ Ñurinda'), 'jimenez nurinda');
    assert.ok(matchesText('Sofía Brenes', 'brenes SOFIA'));
    assert.ok(!matchesText('Sofía Brenes', 'sofia mora'));
});
