// Vista del reporte de ingresos: el formulario de fechas y las hojas del archivo Excel.
// Funciones puras: reciben los pedidos de /api/admin/income y devuelven HTML o la descripción de las hojas.
import { field, formFoot } from '../core/html.js';

const round = (value) => Math.round((Number(value) || 0) * 100) / 100;
const STATUS = { paid: 'Pagado', refunded: 'Reembolsado' };
const PROVIDER = { paypal: 'PayPal', demo: 'Prueba (sin cobro)', manual: 'Manual', free: 'Gratis (cupón)' };

export const incomeForm = () => `<form novalidate><h2>Descargar ingresos en Excel</h2>
    <p class="adm-muted adm-small">El archivo trae tres hojas: resumen por mes, ingresos por curso y el detalle de cada pago (pagados y reembolsados). Deja las fechas vacías para descargar todo.</p>
    <div class="adm-form">${field('from', 'Desde', '', { type: 'date' })}${field('to', 'Hasta (incluye ese día)', '', { type: 'date' })}</div>
    ${formFoot('Descargar Excel')}</form>`;

export const incomeFileName = ({ from, to }, today = new Date().toISOString().slice(0, 10)) => `solara-ingresos-${from || to ? `${from || 'inicio'}_a_${to || today}` : today}.xlsx`;

const rangeText = ({ from, to }) => (from || to ? `del ${from || 'inicio'} al ${to || 'hoy'}` : 'todos los pagos');

// Lo que cuenta de un pedido: lo cobrado, lo devuelto y lo que queda. Los reembolsos son completos.
function amounts(order) {
    const charged = round(order.total);
    const refunded = order.status === 'refunded' ? charged : 0;
    return { charged, refunded, net: round(charged - refunded) };
}

// `includeTests`: en la demostración todos los pedidos son de prueba y sí se suman; con servidor, un
// pago de prueba aparece en el detalle pero no en los totales (no es dinero real).
export function incomeSheets({ orders = [], from = null, to = null }, { includeTests = false, generatedAt = new Date().toISOString() } = {}) {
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
        const { charged, refunded } = amounts(order);
        const row = month(order.paid_at, order.currency);
        row.payments += 1;
        row.gross = round(row.gross + charged);
        row.discount = round(row.discount + (Number(order.discount) || 0));
        if (refunded) {
            const back = month(order.refunded_at || order.paid_at, order.currency);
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
        const subtotal = order.items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
        order.items.forEach((item) => {
            const share = subtotal ? round((Number(item.price) || 0) / subtotal * amounts(order).charged) : 0;
            const key = `${item.course_id} ${order.currency}`;
            if (!courses.has(key)) courses.set(key, { title: item.title || item.course_id, id: item.course_id, currency: order.currency, sold: 0, refunded: 0, gross: 0, refunds: 0 });
            const row = courses.get(key);
            row.sold += 1;
            row.gross = round(row.gross + share);
            if (order.status === 'refunded') { row.refunded += 1; row.refunds = round(row.refunds + share); }
        });
    }
    const courseRows = [...courses.values()].sort((a, b) => b.gross - b.refunds - (a.gross - a.refunds) || a.title.localeCompare(b.title));

    return [
        {
            name: 'Resumen por mes',
            note: title + testNote,
            columns: [{ title: 'Mes', width: 10 }, { title: 'Moneda', width: 9 }, { title: 'Pagos', type: 'int', width: 9 }, { title: 'Ventas cobradas', type: 'money', width: 16 }, { title: 'Descuentos dados', type: 'money', width: 17 }, { title: 'Reembolsos', type: 'money', width: 13 }, { title: 'Ingreso neto', type: 'money', width: 14 }],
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
                { title: 'Moneda', width: 8 }, { title: 'Medio', width: 18 }, { title: 'Fecha de reembolso (UTC)', type: 'date', width: 22 }, { title: 'Se suma en los totales', width: 20 }],
            rows: orders.map((order) => {
                const { charged, refunded, net } = amounts(order);
                return [order.paid_at, order.id, STATUS[order.status] ?? order.status, order.full_name, order.email, order.buyer_country, order.items.map((item) => item.title || item.course_id).join(' · '),
                    round(order.subtotal), round(order.discount), order.coupon_code, charged, refunded, net, order.currency, PROVIDER[order.provider] ?? order.provider, order.refunded_at, counts(order) ? 'Sí' : 'No (prueba)'];
            })
        }
    ];
}

// Mensaje para el aviso después de descargar.
export const incomeToast = (orders) => (orders.length ? `Excel descargado con ${orders.length} ${orders.length === 1 ? 'pago' : 'pagos'}.` : 'Excel descargado. No hay pagos en esas fechas.');
