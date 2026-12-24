// Excel de ingresos: el archivo .xlsx (core/xlsx.js), las cuentas del reporte (views/income.js) y la
// ruta /api/admin/income de la demostración (mismos permisos que el servidor).
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { xlsx, xlsxFiles, crc32, columnName, excelDate } from '../../site/admin/core/xlsx.js';
import { incomeSheets, incomeFileName, incomeForm, incomeToast } from '../../site/admin/views/income.js';
import { ordersPage } from '../../site/admin/views/sales.js';

const memory = new Map();
globalThis.localStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key)
};
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };
const { demoRequest, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');
beforeEach(() => { store.reset(); store.endSession(); });

// Lee un ZIP sin compresión: devuelve { ruta: texto } y revisa el CRC de cada archivo.
function unzip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const files = {};
    let offset = 0;
    while (view.getUint32(offset, true) === 0x04034B50) {
        assert.equal(view.getUint16(offset + 8, true), 0, 'sin compresión');
        const crc = view.getUint32(offset + 14, true);
        const size = view.getUint32(offset + 18, true);
        const nameLength = view.getUint16(offset + 26, true);
        const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
        const data = bytes.subarray(offset + 30 + nameLength, offset + 30 + nameLength + size);
        assert.equal(crc32(data), crc, `CRC de ${name}`);
        files[name] = new TextDecoder().decode(data);
        offset += 30 + nameLength + size;
    }
    const end = bytes.length - 22;
    assert.equal(view.getUint32(end, true), 0x06054B50, 'fin del ZIP');
    assert.equal(view.getUint16(end + 10, true), Object.keys(files).length, 'cantidad de archivos');
    assert.equal(view.getUint32(end + 16, true), offset, 'el índice empieza donde terminan los archivos');
    return files;
}

const order = (extra = {}) => ({
    id: 'P-1', status: 'paid', provider: 'paypal', currency: 'USD', created_at: '2026-01-10T15:00:00.000Z', paid_at: '2026-01-10T15:05:00.000Z', refunded_at: null,
    coupon_code: null, full_name: 'Ana Mora', email: 'ana@ejemplo.test', buyer_country: 'CR', subtotal: 39, discount: 0, total: 39,
    items: [{ course_id: 'campo', title: 'Fundamentos del trabajo de campo', price: 39 }], ...extra
});

test('xlsx: un ZIP válido con libro, estilos y una hoja por pestaña', () => {
    assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
    assert.deepEqual([0, 25, 26, 27, 51, 52, 701, 702].map(columnName), ['A', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
    assert.equal(excelDate('1900-03-01T00:00:00Z'), 61);
    const files = unzip(xlsx([{ name: 'Uno', columns: [{ title: 'A' }], rows: [['x']] }, { name: 'Uno', columns: [{ title: 'B' }], rows: [] }]));
    assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
    assert.match(files['xl/workbook.xml'], /name="Uno".*name="Uno 2"/, 'los nombres de hoja no se repiten');
});

test('xlsx: el texto se escapa y nunca se vuelve fórmula; números y fechas quedan como números', () => {
    const sheet = xlsxFiles([{ name: 'a/b:c', columns: [{ title: 'Texto' }, { title: 'Dinero', type: 'money' }, { title: 'Fecha', type: 'date' }, { title: 'N', type: 'int' }], rows: [['=HYPERLINK("http://x")<b>&\u0001', 12.5, '2026-01-10T12:00:00.000Z', 3], { cells: ['Total', 12.5, null, 3], bold: true }] }]);
    const xml = sheet['xl/worksheets/sheet1.xml'];
    assert.ok(xml.includes('<t xml:space="preserve">=HYPERLINK(&quot;http://x&quot;)&lt;b&gt;&amp;</t>'));
    assert.equal(/<f>/.test(xml), false, 'sin fórmulas');
    assert.ok(xml.includes('<c r="B2" s="2"><v>12.5</v></c>'));
    assert.ok(xml.includes(`<c r="C2" s="3"><v>${excelDate('2026-01-10T12:00:00.000Z')}</v></c>`));
    assert.ok(xml.includes('<c r="B3" s="5"><v>12.5</v></c>'), 'la fila de total va en negrita');
    assert.ok(sheet['xl/workbook.xml'].includes('name="a b c"'), 'sin caracteres prohibidos en el nombre de la hoja');
});

test('ingresos: resumen por mes, por curso y detalle; el reembolso resta en su mes y la prueba no se suma', () => {
    const orders = [
        order(),
        order({ id: 'P-2', paid_at: '2026-01-20T10:00:00.000Z', coupon_code: 'BIENVENIDA10', subtotal: 78, discount: 7.8, total: 70.2,
            items: [{ course_id: 'campo', title: 'Fundamentos del trabajo de campo', price: 39 }, { course_id: 'sendero', title: 'Leer el paisaje', price: 39 }] }),
        order({ id: 'P-3', status: 'refunded', paid_at: '2026-01-25T10:00:00.000Z', refunded_at: '2026-02-02T10:00:00.000Z', items: [{ course_id: 'sendero', title: 'Leer el paisaje', price: 39 }] }),
        order({ id: 'P-4', provider: 'demo', paid_at: '2026-02-03T10:00:00.000Z' })
    ];
    const [summary, courses, payments] = incomeSheets({ orders, from: '2026-01-01', to: '2026-02-28' }, { generatedAt: '2026-03-01T08:00:00.000Z' });
    assert.match(summary.note, /del 2026-01-01 al 2026-02-28/);
    assert.match(summary.note, /prueba/);
    assert.deepEqual(summary.rows, [
        ['2026-01', 'USD', 3, 148.2, 7.8, 0, 148.2],
        ['2026-02', 'USD', 0, 0, 0, 39, -39],
        { cells: ['Total', 'USD', 3, 148.2, 7.8, 39, 109.2], bold: true }
    ]);
    // El descuento de P-2 se reparte mitad y mitad: 35,10 por curso.
    assert.deepEqual(courses.rows, [
        ['Fundamentos del trabajo de campo', 'campo', 'USD', 2, 0, 74.1, 0, 74.1],
        ['Leer el paisaje', 'sendero', 'USD', 2, 1, 74.1, 39, 35.1]
    ]);
    assert.equal(payments.rows.length, 4, 'el detalle muestra también la prueba');
    assert.deepEqual(payments.rows[2].slice(10, 13), [39, 39, 0]);
    assert.equal(payments.rows[3].at(-1), 'No (prueba)');
    assert.equal(payments.rows[3][14], 'Prueba (sin cobro)');
    // En la demostración los pedidos de prueba sí se suman.
    assert.equal(incomeSheets({ orders: [order({ provider: 'demo' })] }, { includeTests: true })[0].rows.at(-1).cells[3], 39);
    assert.deepEqual(incomeSheets({ orders: [] })[0].rows, [], 'sin pagos, hojas vacías con sus encabezados');
});

test('ingresos: lo que PayPal devolvió en parte se resta en el mes del pago, repartido entre los cursos', () => {
    const two = [{ course_id: 'campo', title: 'Campo', price: 30 }, { course_id: 'sendero', title: 'Sendero', price: 10 }];
    const [summary, courses, payments] = incomeSheets({ orders: [order({ subtotal: 40, total: 40, refunded: 10, items: two })], from: '2026-01-01', to: '2026-01-31' });
    assert.deepEqual(summary.rows[0], ['2026-01', 'USD', 1, 40, 0, 10, 30]);
    assert.deepEqual(courses.rows, [['Campo', 'campo', 'USD', 1, 0, 30, 7.5, 22.5], ['Sendero', 'sendero', 'USD', 1, 0, 10, 2.5, 7.5]]);
    assert.deepEqual([payments.rows[0][2], ...payments.rows[0].slice(10, 13)], ['Pagado', 40, 10, 30]);
    // Si después se devolvió todo, cuenta el reembolso completo y no la parte otra vez.
    const [whole] = incomeSheets({ orders: [order({ refunded: 10, status: 'refunded', refunded_at: '2026-01-20T10:00:00.000Z' })] });
    assert.deepEqual(whole.rows[0], ['2026-01', 'USD', 1, 39, 0, 39, 0]);
});

test('ingresos: la venta cuenta el día en que se pagó y el reembolso el día en que se devolvió, solo si caen en las fechas', () => {
    const orders = [
        order({ id: 'ANTES', status: 'refunded', paid_at: '2026-01-10T10:00:00.000Z', refunded_at: '2026-02-05T10:00:00.000Z' }),
        order({ id: 'DESPUES', status: 'refunded', paid_at: '2026-02-10T10:00:00.000Z', refunded_at: '2026-03-01T10:00:00.000Z' }),
        order({ id: 'CREDITOS', paid_at: '2026-02-28T23:59:59.000Z', discount: 10, credits_used: 700, credits_value: 7, coupon_code: 'TRES', total: 29 })
    ];
    const [summary, courses, payments] = incomeSheets({ orders, from: '2026-02-01', to: '2026-02-28' });
    assert.deepEqual(summary.rows[0], ['2026-02', 'USD', 2, 68, 10, 39, 29]);
    assert.equal(summary.rows.length, 2, 'un solo mes y su total');
    assert.deepEqual(courses.rows, [['Fundamentos del trabajo de campo', 'campo', 'USD', 2, 1, 68, 39, 29]]);
    const included = (index) => payments.rows[index].at(-1);
    assert.match(included(0), /Solo el reembolso/);
    assert.match(included(1), /Solo la venta/);
    assert.equal(included(2), 'Sí');
    assert.equal(payments.rows[2][payments.columns.findIndex((column) => column.title === 'Del descuento, con créditos')], 7);
    assert.match(summary.note, /UTC/);
    assert.match(incomeForm(), /días son los de Costa Rica/);
});

test('ingresos: nombre del archivo, formulario y botón en Pedidos', () => {
    assert.equal(incomeFileName({ from: null, to: null }, new Date('2026-03-02T03:00:00Z')), 'solara-ingresos-2026-03-01.xlsx');
    assert.equal(incomeFileName({ from: '2026-01-01', to: null }, new Date('2026-03-01T15:00:00Z')), 'solara-ingresos-2026-01-01_a_2026-03-01.xlsx');
    assert.match(incomeForm(), /name="from" type="date"/);
    assert.match(incomeForm(), /name="to" type="date"/);
    assert.equal(incomeToast([]), 'Excel descargado. No hay pagos en esas fechas.');
    assert.equal(incomeToast([order(), order()]), 'Excel descargado con 2 pagos.');
    const html = ordersPage({ data: { orders: [], total: 0, page: 1, pageSize: 50 }, q: '', status: '', exportUrl: '/x' });
    assert.match(html, /id="income-excel"[^>]*>Descargar ingresos \(Excel\)</);
});

test('demostración: /api/admin/income solo para el administrador, con pagos y rango de fechas', async () => {
    await assert.rejects(demoRequest('GET', '/api/admin/income'), (error) => error.status === 401);
    startSession('editor');
    await assert.rejects(demoRequest('GET', '/api/admin/income'), (error) => error.status === 403);
    startSession('admin');
    const all = await demoRequest('GET', '/api/admin/income');
    assert.equal(all.orders.length, 2, 'solo pagados o reembolsados (el pendiente no)');
    assert.ok(all.orders.every((item) => item.items.length && item.email));
    const none = await demoRequest('GET', '/api/admin/income?from=2000-01-01&to=2000-01-31');
    assert.deepEqual(none.orders, []);
    await assert.rejects(demoRequest('GET', '/api/admin/income?from=2026-02-01&to=2026-01-01'), (error) => error.status === 400 && error.details.field === 'from');
    await assert.rejects(demoRequest('GET', '/api/admin/income?from=ayer'), (error) => error.status === 400);
    const audit = await demoRequest('GET', '/api/admin/audit');
    assert.equal(audit.entries[0].action, 'export');
});
