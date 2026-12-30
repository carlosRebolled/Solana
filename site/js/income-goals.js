// Ingresos de un mes contra su meta. La misma cuenta en el servidor y en la demostración.
import { schoolDay } from './school-time.js';

export const GOALS = [
    ['courses', 'Cursos', 'Courses'], ['paths', 'De ellos, cursos que están en una ruta', 'Of those, courses that are in a path'], ['total', 'Total con organizaciones', 'Total with organizations']
];
const cents = (value) => Math.round((Number(value) || 0) * 100);

/**
 * `orders`: los de Order.incomeLines. `payments`: pagos de organizaciones [{ amount_cents, paid_on }]. `paths`: las rutas con sus course_ids.
 * Una venta cuenta en el mes en que se pagó; un reembolso completo se resta en el mes en que se devolvió, y uno parcial, en el del pago.
 */
export function monthIncome({ orders, payments, paths, month, tests = false }) {
    const within = (iso) => Boolean(iso) && schoolDay(new Date(iso)).startsWith(month);
    const inPath = new Set(paths.flatMap((path) => path.course_ids));
    const sums = { courses: 0, paths: 0, total: 0 };
    for (const order of orders) {
        if (order.provider === 'demo' && !tests) continue;
        const back = order.status === 'refunded' && within(order.refunded_at || order.paid_at) ? cents(order.total) : 0;
        const net = (within(order.paid_at) ? cents(order.total) - (order.status === 'paid' ? cents(order.refunded) : 0) : 0) - back;
        const subtotal = order.items.reduce((sum, item) => sum + cents(item.price), 0);
        const share = subtotal ? order.items.filter((item) => inPath.has(item.course_id)).reduce((sum, item) => sum + cents(item.price), 0) / subtotal : 0;
        sums.courses += net;
        sums.paths += Math.round(net * share);
    }
    const organizations = payments.filter((row) => row.paid_on.startsWith(month)).reduce((sum, row) => sum + row.amount_cents, 0);
    return { ...sums, organizations, total: sums.courses + organizations };
}
