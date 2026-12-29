// Vista del reporte de ingresos: el formulario de fechas y las hojas del archivo Excel.
// Funciones puras: reciben los pedidos de /api/admin/income y devuelven HTML o la descripción de las hojas.
import { field, formFoot } from '../core/html.js';
import { schoolToday } from '../../js/course-sale.js';
import { schoolDay } from '../../js/school-time.js';
import { dateText } from '../core/format.js';
import { tr, named, locale } from '../core/language.js';

const round = (value) => Math.round((Number(value) || 0) * 100) / 100;
const STATUS = { paid: tr('Pagado', 'Paid'), refunded: tr('Reembolsado', 'Refunded') };
const PROVIDER = { paypal: 'PayPal', demo: tr('Prueba (sin cobro)', 'Test (no charge)'), manual: 'Manual', free: tr('Gratis (cupón)', 'Free (coupon)') };

// Meses y año completos, en días de Costa Rica como el informe.
export function incomeRanges(now = new Date()) {
    const [year, month] = schoolDay(now).split('-').map((part, index) => Number(part) - index).slice(0, 2);
    const day = (...parts) => new Date(Date.UTC(...parts)).toISOString().slice(0, 10);
    return [[tr('Este mes', 'This month'), day(year, month, 1), day(year, month + 1, 0)], [tr('Mes pasado', 'Last month'), day(year, month - 1, 1), day(year, month, 0)], [tr('Este año', 'This year'), day(year, 0, 1), day(year, 11, 31)], [tr('Todo', 'All time'), '', '']];
}

export const incomeForm = () => `<form novalidate><h2>${tr('Descargar ingresos en Excel', 'Download income in Excel')}</h2>
    <p class="adm-muted adm-small">${tr('El archivo trae tres hojas: resumen por mes, ingresos por curso y el detalle de cada pago (pagados y reembolsados). Deja las fechas vacías para descargar todo. Cada venta se cuenta el día en que se pagó y cada reembolso, el día en que se devolvió. Los días son los de Costa Rica.', 'The file has three sheets: a summary by month, income by course and the details of each payment (paid and refunded). Leave the dates empty to download everything. Each sale counts on the day it was paid, and each refund on the day it was returned. Days are in UTC time: in Costa Rica they start at 6 PM the day before.')}</p>
    <div class="adm-actions" role="group" aria-label="${tr('Fechas', 'Dates')}" style="margin-bottom:12px">${incomeRanges().map(([text, from, to]) => `<button class="adm-btn ghost sm" type="button" data-range="${from} ${to}">${text}</button>`).join('')}</div>
    <div class="adm-form">${field('from', tr('Desde', 'From'), '', { type: 'date', attrs: 'autofocus' })}${field('to', tr('Hasta (incluye ese día)', 'To (includes that day)'), '', { type: 'date' })}</div>
    ${formFoot(tr('Descargar Excel', 'Download Excel'))}</form>`;

// Sin fechas lleva el día de hoy en Costa Rica, como los CSV. Con «desde», el final es el último día que cuenta el
// informe, que va por días UTC.
export const incomeFileName = ({ from, to }, now = new Date()) => `${tr('solara-ingresos', 'solara-income')}-${from || to ? `${from || tr('inicio', 'start')}_${tr('a', 'to')}_${to || now.toISOString().slice(0, 10)}` : schoolToday(now)}.xlsx`;

// Primeras palabras de la nota de cada hoja: qué fechas trae y cuándo se armó.
function reportTitle({ from, to }, generatedAt) {
    const range = from || to
        ? tr(`del ${from || 'inicio'} al ${to || 'hoy'}`, from ? `from ${dateText(from)} to ${to ? dateText(to) : 'today'}` : `up to ${dateText(to)}`)
        : tr('todos los pagos', 'all payments');
    const moment = tr(generatedAt.slice(0, 16).replace('T', ' '), new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(generatedAt)));
    return tr(`Solara Field School · Ingresos ${range} · generado ${moment} UTC`, `Solara Field School · Income, ${range} · generated ${moment} UTC`);
}

// Lo que cuenta de un pedido en las fechas pedidas (días UTC, como en el servidor): la venta, si se pagó en
// ellas, y el reembolso, si se devolvió en ellas. Si PayPal devolvió solo una parte, el pedido sigue pagado y esa
// parte se resta en la fecha del pago.
function amounts(order, { from, to }) {
    const inRange = (iso) => (!from || schoolDay(new Date(iso)) >= from) && (!to || schoolDay(new Date(iso)) <= to);
    const sold = inRange(order.paid_at);
    const returned = order.status === 'refunded' && inRange(order.refunded_at || order.paid_at);
    const charged = sold ? round(order.total) : 0;
    const refunded = returned ? round(order.total) : sold && order.status === 'paid' ? round(order.refunded) : 0;
    return { sold, returned, charged, refunded, net: round(charged - refunded) };
}

// Reparte un monto entre los cursos del pedido según su precio. El último recibe lo que falte, para que
// las partes sumen exactamente lo cobrado ($20 USD entre tres cursos: 6,67 + 6,67 + 6,66).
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
    const title = reportTitle(range, generatedAt);
    const testNote = !includeTests && real.length !== orders.length ? tr(' · Los pagos de prueba están en «Pagos» pero no se suman.', ' · Test payments are listed in “Payments” but are not added up.') : '';

    // Resumen por mes y moneda. El reembolso se cuenta en el mes en que se devolvió el dinero.
    const months = new Map();
    const month = (iso, currency) => {
        const month = schoolDay(new Date(iso)).slice(0, 7);
        const key = `${month} ${currency}`;
        if (!months.has(key)) months.set(key, { month, currency, payments: 0, gross: 0, discount: 0, refunds: 0 });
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
            if (!courses.has(key)) courses.set(key, { title: named(item) || item.course_id, id: item.course_id, currency: order.currency, sold: 0, refunded: 0, gross: 0, refunds: 0 });
            const row = courses.get(key);
            if (sold) { row.sold += 1; row.gross = round(row.gross + parts[index]); }
            if (returned) row.refunded += 1;
            row.refunds = round(row.refunds + back[index]);
        });
    }
    const courseRows = [...courses.values()].sort((a, b) => b.gross - b.refunds - (a.gross - a.refunds) || a.title.localeCompare(b.title, locale()));

    return [
        {
            name: tr('Resumen por mes', 'Summary by month'),
            note: `${title} · ${tr('Meses en hora UTC (en Costa Rica empiezan a las 6 p. m. del día anterior) · Los descuentos incluyen lo pagado con créditos · Los reembolsos parciales se restan en el mes del pago · Los cobros que PayPal revirtió no están descontados: mira las notas de esos pedidos.', 'Months are in UTC time (in Costa Rica they start at 6 PM the day before) · Discounts include what was paid with credits · Partial refunds are subtracted in the month of the payment · Charges that PayPal reversed are not subtracted: check the notes on those orders.')}${testNote}`,
            columns: [{ title: tr('Mes (UTC)', 'Month (UTC)'), width: tr(11, 13) }, { title: tr('Moneda', 'Currency'), width: tr(9, 10) }, { title: tr('Pagos', 'Payments'), type: 'int', width: tr(9, 10) }, { title: tr('Ventas cobradas', 'Sales collected'), type: 'money', width: 16 }, { title: tr('Descuentos dados', 'Discounts given'), type: 'money', width: 17 }, { title: tr('Reembolsos', 'Refunds'), type: 'money', width: 13 }, { title: tr('Ingreso neto', 'Net sales'), type: 'money', width: 14 }],
            rows: [...monthRows.map((row) => [row.month, row.currency, row.payments, row.gross, row.discount, row.refunds, round(row.gross - row.refunds)]), ...summaryTotals]
        },
        {
            name: tr('Por curso', 'By course'),
            note: `${title} · ${tr('El descuento de cada pedido se reparte entre sus cursos según el precio.', 'The discount on each order is split among its courses according to their price.')}`,
            columns: [{ title: tr('Curso', 'Course'), width: 34 }, { title: tr('Código', 'Code'), width: 16 }, { title: tr('Moneda', 'Currency'), width: tr(9, 10) }, { title: tr('Vendidos', 'Units sold'), type: 'int', width: tr(10, 11) }, { title: tr('Reembolsados', 'Units refunded'), type: 'int', width: tr(13, 15) }, { title: tr('Ventas cobradas', 'Sales collected'), type: 'money', width: 16 }, { title: tr('Reembolsos', 'Refunds'), type: 'money', width: 13 }, { title: tr('Ingreso neto', 'Net sales'), type: 'money', width: 14 }],
            rows: courseRows.map((row) => [row.title, row.id, row.currency, row.sold, row.refunded, row.gross, row.refunds, round(row.gross - row.refunds)])
        },
        {
            name: tr('Pagos', 'Payments'),
            note: title,
            columns: [{ title: tr('Fecha de pago (UTC)', 'Payment date (UTC)'), type: 'date', width: 18 }, { title: tr('Pedido', 'Order'), width: 22 }, { title: tr('Estado', 'Status'), width: 13 }, { title: tr('Persona', 'Person'), width: 24 }, { title: tr('Correo', 'Email address'), width: 30 }, { title: tr('País', 'Country'), width: tr(6, 9) }, { title: tr('Cursos', 'Courses'), width: 40 },
                { title: 'Subtotal', type: 'money', width: 11 }, { title: tr('Descuento', 'Discount'), type: 'money', width: 11 }, { title: tr('Cupón', 'Coupon'), width: 14 }, { title: tr('Total cobrado', 'Total charged'), type: 'money', width: 14 }, { title: tr('Reembolsado', 'Refunded'), type: 'money', width: 13 }, { title: tr('Ingreso neto', 'Net sales'), type: 'money', width: 13 },
                { title: tr('Moneda', 'Currency'), width: tr(8, 10) }, { title: tr('Medio', 'Payment method'), width: 18 }, { title: tr('Fecha de reembolso (UTC)', 'Refund date (UTC)'), type: 'date', width: 22 },
                { title: tr('Del descuento, con créditos', 'Discount paid with credits'), type: 'money', width: tr(25, 27) }, { title: tr('Se suma en los totales', 'Counted in the totals'), width: 40 }],
            rows: orders.map((order) => {
                const { sold, returned, charged, refunded, net } = amounts(order, range);
                const included = sold ? (order.status === 'refunded' && !returned ? tr('Solo la venta (se reembolsó fuera de estas fechas)', 'Only the sale (refunded outside these dates)') : tr('Sí', 'Yes')) : tr('Solo el reembolso (se pagó fuera de estas fechas)', 'Only the refund (paid outside these dates)');
                return [order.paid_at, order.id, STATUS[order.status] ?? order.status, order.full_name, order.email, order.buyer_country, order.items.map((item) => named(item) || item.course_id).join(' · '),
                    round(order.subtotal), round(order.discount), order.coupon_code, sold ? charged : null, refunded, net, order.currency, PROVIDER[order.provider] ?? order.provider, order.refunded_at, round(order.credits_value), counts(order) ? included : tr('No (prueba)', 'No (test)')];
            })
        }
    ];
}

// Mensaje para el aviso después de descargar.
export const incomeToast = (orders) => (orders.length ? tr(`Excel descargado con ${orders.length} ${orders.length === 1 ? 'pago' : 'pagos'}.`, `Excel file downloaded with ${orders.length} ${orders.length === 1 ? 'payment' : 'payments'}.`) : tr('Excel descargado. No hay pagos en esas fechas.', 'Excel file downloaded. There are no payments for those dates.'));
