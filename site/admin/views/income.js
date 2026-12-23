// Vista del reporte de ingresos: el formulario de fechas y las hojas del archivo Excel.
// Funciones puras: reciben los pedidos de /api/admin/income y devuelven HTML o la descripción de las hojas.
import { field, formFoot } from '../core/html.js';
import { schoolToday } from '../../js/course-sale.js';

const round = (value) => Math.round((Number(value) || 0) * 100) / 100;
const STATUS = { paid: 'Pagado', refunded: 'Reembolsado' };
const PROVIDER = { paypal: 'PayPal', demo: 'Prueba (sin cobro)', manual: 'Manual', free: 'Gratis (cupón)' };

// Meses y año completos, en días UTC como el informe.
export function incomeRanges(now = new Date()) {
    const [year, month] = [now.getUTCFullYear(), now.getUTCMonth()];
    const day = (...parts) => new Date(Date.UTC(...parts)).toISOString().slice(0, 10);
    return [['Este mes', day(year, month, 1), day(year, month + 1, 0)], ['Mes pasado', day(year, month - 1, 1), day(year, month, 0)], ['Este año', day(year, 0, 1), day(year, 11, 31)], ['Todo', '', '']];
}

export const incomeForm = () => `<form novalidate><h2>Descargar ingresos en Excel</h2>
    <p class="adm-muted adm-small">El archivo trae tres hojas: resumen por mes, ingresos por curso y el detalle de cada pago (pagados y reembolsados). Deja las fechas vacías para descargar todo. Cada venta se cuenta el día en que se pagó y cada reembolso, el día en que se devolvió. Los días van en hora UTC: en Costa Rica empiezan a las 6 p. m. del día anterior.</p>
    <div class="adm-actions" role="group" aria-label="Fechas" style="margin-bottom:12px">${incomeRanges().map(([text, from, to]) => `<button class="adm-btn ghost sm" type="button" data-range="${from} ${to}">${text}</button>`).join('')}</div>
    <div class="adm-form">${field('from', 'Desde', '', { type: 'date', attrs: 'autofocus' })}${field('to', 'Hasta (incluye ese día)', '', { type: 'date' })}</div>
    ${formFoot('Descargar Excel')}</form>`;

// Sin fechas lleva el día de hoy en Costa Rica, como los CSV. Con «desde», el final es el último día que cuenta el
// informe, que va por días UTC.
export const incomeFileName = ({ from, to }, now = new Date()) => `solara-ingresos-${from || to ? `${from || 'inicio'}_a_${to || now.toISOString().slice(0, 10)}` : schoolToday(now)}.xlsx`;

const rangeText = ({ from, to }) => (from || to ? `del ${from || 'inicio'} al ${to || 'hoy'}` : 'todos los pagos');

// Lo que cuenta de un pedido en las fechas pedidas (días UTC, como en el servidor): la venta, si se pagó en
// ellas, y el reembolso, si se devolvió en ellas. Si PayPal devolvió solo una parte, el pedido sigue pagado y esa
// parte se resta en la fecha del pago.
function amounts(order, { from, to }) {
    const inRange = (iso) => (!from || iso.slice(0, 10) >= from) && (!to || iso.slice(0, 10) <= to);
    const sold = inRange(order.paid_at);
    const returned = order.status === 'refunded' && inRange(order.refunded_at || order.paid_at);
    const charged = sold ? round(order.total) : 0;
    const refunded = returned ? round(order.total) : sold && order.status === 'paid' ? round(order.refunded) : 0;
    return { sold, returned, charged, refunded, net: round(charged - refunded) };
}

// Reparte un monto entre los cursos del pedido según su precio. El último recibe lo que falte, para que
// las partes sumen exactamente lo cobrado (USD 20 entre tres cursos: 6,67 + 6,67 + 6,66).
function shares(items, amount) {
    const subtotal = items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
    const parts = items.map((item) => (subtotal ? round((Number(item.price) || 0) / subtotal * amount) : 0));
    if (subtotal) parts[parts.length - 1] = round(amount - parts.slice(0, -1).reduce((sum, part) => sum + part, 0));
    return parts;
}

// `includeTests`: en la demostración todos los pedidos son de prueba y sí se suman; con servidor, un
// pago de prueba aparece en el detalle pero no en los totales (no es dinero real).
export function incomeSheets({ orders = [], from = null, to = null }, { includeTests = false, generatedAt = new Date().toISOString() } = {}) {
    const range = { from, to };
    const counts = (order) => includeTests || order.provider !== 'demo';
    const real = orders.filter(counts);
    const title = `Solara Field School · Ingresos ${rangeText({ from, to })} · generado ${generatedAt.slice(0, 16).replace('T', ' ')} UTC`;
    const testNote = !includeTests && real.length !== orders.length ? ' · Los pagos de prueba están en «Pagos» pero no se suman.' : '';

    // Resumen por mes y moneda. El reembolso se cuenta en el mes en que se devolvió el dinero.
    const months = new Map();
    const month = (iso, currency) => {
        const key = `${iso.slice(0, 7)} ${currency}`;
        if (!months.has(key)) months.set(key, { month: iso.slice(0, 7), currency, payments: 0, gross: 0, discount: 0, refunds: 0 });
        return months.get(key);
    };
    for (const order of real) {
        const { sold, returned, charged, refunded } = amounts(order, range);
        if (sold) {
            const row = month(order.paid_at, order.currency);
            row.payments += 1;
            row.gross = round(row.gross + charged);
            row.discount = round(row.discount + (Number(order.discount) || 0));
        }
        if (returned || refunded) {
            const back = month((returned && order.refunded_at) || order.paid_at, order.currency);
            back.refunds = round(back.refunds + refunded);
        }
    }
    const monthRows = [...months.values()].sort((a, b) => (a.month + a.currency).localeCompare(b.month + b.currency));
    const currencies = [...new Set(monthRows.map((row) => row.currency))];
    const summaryTotals = currencies.map((currency) => {
        const rows = monthRows.filter((row) => row.currency === currency);
        const sum = (key) => round(rows.reduce((total, row) => total + row[key], 0));
        return { cells: ['Total', currency, sum('payments'), sum('gross'), sum('discount'), sum('refunds'), round(sum('gross') - sum('refunds'))], bold: true };
    });

    // Por curso: el descuento del pedido se reparte entre sus cursos según el precio de cada uno.
    const courses = new Map();
    for (const order of real) {
        const { sold, returned, refunded } = amounts(order, range);
        const parts = shares(order.items, round(order.total));
        const back = shares(order.items, refunded);
        order.items.forEach((item, index) => {
            const key = `${item.course_id} ${order.currency}`;
            if (!courses.has(key)) courses.set(key, { title: item.title || item.course_id, id: item.course_id, currency: order.currency, sold: 0, refunded: 0, gross: 0, refunds: 0 });
            const row = courses.get(key);
            if (sold) { row.sold += 1; row.gross = round(row.gross + parts[index]); }
            if (returned) row.refunded += 1;
            row.refunds = round(row.refunds + back[index]);
        });
    }
    const courseRows = [...courses.values()].sort((a, b) => b.gross - b.refunds - (a.gross - a.refunds) || a.title.localeCompare(b.title));

    return [
        {
            name: 'Resumen por mes',
            note: `${title} · Meses en hora UTC (en Costa Rica empiezan a las 6 p. m. del día anterior) · Los descuentos incluyen lo pagado con créditos · Los reembolsos parciales se restan en el mes del pago · Los cobros que PayPal revirtió no están descontados: mira las notas de esos pedidos.${testNote}`,
            columns: [{ title: 'Mes (UTC)', width: 11 }, { title: 'Moneda', width: 9 }, { title: 'Pagos', type: 'int', width: 9 }, { title: 'Ventas cobradas', type: 'money', width: 16 }, { title: 'Descuentos dados', type: 'money', width: 17 }, { title: 'Reembolsos', type: 'money', width: 13 }, { title: 'Ingreso neto', type: 'money', width: 14 }],
            rows: [...monthRows.map((row) => [row.month, row.currency, row.payments, row.gross, row.discount, row.refunds, round(row.gross - row.refunds)]), ...summaryTotals]
        },
        {
            name: 'Por curso',
            note: `${title} · El descuento de cada pedido se reparte entre sus cursos según el precio.`,
            columns: [{ title: 'Curso', width: 34 }, { title: 'Código', width: 16 }, { title: 'Moneda', width: 9 }, { title: 'Vendidos', type: 'int', width: 10 }, { title: 'Reembolsados', type: 'int', width: 13 }, { title: 'Ventas cobradas', type: 'money', width: 16 }, { title: 'Reembolsos', type: 'money', width: 13 }, { title: 'Ingreso neto', type: 'money', width: 14 }],
            rows: courseRows.map((row) => [row.title, row.id, row.currency, row.sold, row.refunded, row.gross, row.refunds, round(row.gross - row.refunds)])
        },
        {
            name: 'Pagos',
            note: title,
            columns: [{ title: 'Fecha de pago (UTC)', type: 'date', width: 18 }, { title: 'Pedido', width: 22 }, { title: 'Estado', width: 13 }, { title: 'Persona', width: 24 }, { title: 'Correo', width: 30 }, { title: 'País', width: 6 }, { title: 'Cursos', width: 40 },
                { title: 'Subtotal', type: 'money', width: 11 }, { title: 'Descuento', type: 'money', width: 11 }, { title: 'Cupón', width: 14 }, { title: 'Total cobrado', type: 'money', width: 14 }, { title: 'Reembolsado', type: 'money', width: 13 }, { title: 'Ingreso neto', type: 'money', width: 13 },
                { title: 'Moneda', width: 8 }, { title: 'Medio', width: 18 }, { title: 'Fecha de reembolso (UTC)', type: 'date', width: 22 },
                { title: 'Del descuento, con créditos', type: 'money', width: 25 }, { title: 'Se suma en los totales', width: 40 }],
            rows: orders.map((order) => {
                const { sold, returned, charged, refunded, net } = amounts(order, range);
                const included = sold ? (order.status === 'refunded' && !returned ? 'Solo la venta (se reembolsó fuera de estas fechas)' : 'Sí') : 'Solo el reembolso (se pagó fuera de estas fechas)';
                return [order.paid_at, order.id, STATUS[order.status] ?? order.status, order.full_name, order.email, order.buyer_country, order.items.map((item) => item.title || item.course_id).join(' · '),
                    round(order.subtotal), round(order.discount), order.coupon_code, sold ? charged : null, refunded, net, order.currency, PROVIDER[order.provider] ?? order.provider, order.refunded_at, round(order.credits_value), counts(order) ? included : 'No (prueba)'];
            })
        }
    ];
}

// Mensaje para el aviso después de descargar.
export const incomeToast = (orders) => (orders.length ? `Excel descargado con ${orders.length} ${orders.length === 1 ? 'pago' : 'pagos'}.` : 'Excel descargado. No hay pagos en esas fechas.');
