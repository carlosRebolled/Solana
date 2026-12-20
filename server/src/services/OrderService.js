// Pedidos: precios, cupones, entrega de acceso y reembolsos. Todo el dinero va en centavos.
import { badRequest, conflict, notFound, HttpError } from '../lib/http.js';
import { paypalEnabled, refundPaypalCapture } from '../lib/paypal.js';
import { Coupon, normalizeCode } from '../models/Coupon.js';
import { Course } from '../models/Course.js';
import { Enrollment } from '../models/Enrollment.js';
import { Order } from '../models/Order.js';
import { cartIds } from '../requests/sales.js';
import { saleOf } from '../lib/courseSale.js';
import { checkAttempts, recordFailure } from '../lib/auth.js';
import { Credit } from '../models/Credit.js';
import { rewardRules, creditsAllowed, paidOrderStatements, refundStatements } from './RewardService.js';

// Cupón vigente (activo, sin vencer y con usos disponibles) o null.
export async function findValidCoupon(env, code) {
    if (!code) return null;
    const clean = normalizeCode(code);
    if (!clean || clean.length > 40) return null;
    const coupon = await Coupon.find(env.DB, clean);
    if (!coupon || !coupon.active) return null;
    if (coupon.expires_at && coupon.expires_at < new Date().toISOString()) return null;
    if (coupon.max_uses !== null && coupon.used >= coupon.max_uses) return null;
    return coupon;
}

// Nunca descuenta más que el subtotal ni menos de cero.
export function couponDiscount(coupon, subtotal) {
    if (!coupon || !subtotal) return 0;
    const value = coupon.kind === 'percent' ? Math.round((subtotal * Math.min(coupon.value, 100)) / 100) : coupon.value;
    return Math.min(subtotal, Math.max(0, value));
}

// Arma el pedido con los precios de la base de datos (nunca con los del navegador). Los códigos de
// descuento equivocados cuentan como intentos fallidos, igual que en /api/coupons/check, para que
// no se puedan adivinar probando en el pago. Con `useCredits`, los créditos se aplican después del cupón.
export async function priceCart(env, user, courseIds, couponCode, ip = 'sin-ip', { useCredits = false } = {}) {
    const ids = cartIds(courseIds);
    const courses = await Course.findForSale(env.DB, ids);
    const owned = await Enrollment.courseIds(env.DB, user?.id);
    const items = [];
    for (const id of ids) {
        const course = courses.find((entry) => entry.id === id);
        // Precio de hoy: el anticipado en Early Bird (preventa) y el regular cuando ya está disponible.
        const sale = course ? saleOf(course) : null;
        if (!sale || !['presale', 'available'].includes(sale.state) || sale.price_cents === null) throw badRequest('Uno de los cursos no está a la venta.', { course: id });
        if (owned.has(id)) throw conflict('Ya tienes acceso a uno de los cursos del carrito.');
        items.push({ course_id: course.id, title: course.title_es, price_cents: sale.price_cents, currency: course.currency });
    }
    if (new Set(items.map((item) => item.currency)).size > 1) throw badRequest('Los cursos del carrito tienen monedas distintas.');
    const subtotal = items.reduce((sum, item) => sum + item.price_cents, 0);
    const buckets = [`coupon:${ip}`, ...(user?.id ? [`coupon-user:${user.id}`] : [])];
    if (couponCode) await checkAttempts(env, buckets);
    const coupon = await findValidCoupon(env, couponCode);
    if (couponCode && !coupon) {
        await recordFailure(env, buckets);
        throw badRequest('El código de descuento no es válido o ya venció.', { field: 'coupon' });
    }
    const couponOff = couponDiscount(coupon, subtotal);
    let credits = 0;
    let creditOff = 0;
    if (useCredits && user?.id) {
        const rules = await rewardRules(env);
        credits = creditsAllowed(rules, await Credit.balance(env.DB, user.id), subtotal - couponOff);
        creditOff = credits * rules.creditCents;
    }
    const discount = couponOff + creditOff;
    return { items, subtotal, discount, couponDiscount: couponOff, credits, creditDiscount: creditOff, total: subtotal - discount, currency: items[0].currency, coupon };
}

// Marca el pedido como pagado y da acceso a sus cursos. Es idempotente: si ya estaba pagado no
// repite nada (PayPal puede avisar más de una vez, incluso al mismo tiempo).
// `confirmedPayment`: PayPal confirmó el cobro; entonces también se entrega un pedido que se había
// cancelado (por ejemplo, la limpieza diaria), porque el dinero ya se recibió.
export async function fulfillOrder(env, orderId, { captureId = null, confirmedPayment = false } = {}) {
    const order = await Order.find(env.DB, orderId);
    if (!order) throw badRequest('Pedido no encontrado.');
    if (order.status === 'paid') return order;
    const payable = order.status === 'pending' || (confirmedPayment && order.status === 'cancelled');
    if (!payable) throw conflict('Este pedido ya no se puede pagar.');
    const now = new Date().toISOString();
    // Primero se «reclama» el pedido: solo una de dos llamadas simultáneas sigue adelante.
    if (!(await Order.markPaid(env.DB, orderId, order.status, now, captureId))) return Order.find(env.DB, orderId);
    // El cupón se cuenta sin pasar de su límite. Un pedido gratis con un cupón agotado no se entrega;
    // si hubo cobro real se respeta lo pagado.
    if (order.coupon_code && !(await Coupon.countUse(env.DB, order.coupon_code)) && order.provider === 'free') {
        await Order.undoPaid(env.DB, orderId, 'El código de descuento llegó a su límite de usos.');
        throw conflict('El código de descuento ya no tiene usos disponibles.');
    }
    const items = await Order.items(env.DB, orderId);
    const owned = await Enrollment.courseIds(env.DB, order.user_id);
    // Acceso y créditos (los usados, los de la compra y los de referidos) en el mismo lote.
    await env.DB.batch([
        ...items.map((item) => Enrollment.purchaseStatement(env.DB, order.user_id, item.course_id, orderId)),
        ...(await paidOrderStatements(env, order))
    ]);
    // Pago repetido de cursos que la persona ya tenía: queda anotado para revisarlo y reembolsar.
    if (order.provider !== 'free' && items.length && items.every((item) => owned.has(item.course_id))) {
        console.warn('Pago de cursos que ya tenía', orderId);
        await Order.setNote(env.DB, orderId, 'Pago repetido: la persona ya tenía estos cursos. Revisa si corresponde reembolsar.');
    }
    return { ...order, status: 'paid', paid_at: now };
}

// Marca el reembolso y, si se pide, quita el acceso que dio ese pedido (en el mismo lote).
// También devuelve los créditos usados y quita los que se ganaron con ese pedido.
export async function refundOrder(env, orderId, { revoke = true } = {}) {
    const order = await Order.find(env.DB, orderId);
    const statements = [Order.markRefundedStatement(env.DB, orderId)];
    if (revoke) statements.push(Enrollment.revokeOrderStatement(env.DB, orderId));
    if (order?.status === 'paid') statements.push(...(await refundStatements(env, order)));
    await env.DB.batch(statements);
}

// Reembolso desde el panel. Con PayPal activo, el dinero se devuelve por PayPal; con «Solo registrar»
// (o en pedidos manuales) solo se registra.
export async function refundFromPanel(env, orderId, { recordOnly, revoke, note }) {
    const order = await Order.find(env.DB, orderId);
    if (!order) throw notFound('Pedido no encontrado.');
    if (order.status !== 'paid') throw conflict('Solo se pueden reembolsar pedidos pagados.');
    let paypalRefund = null;
    if (order.provider === 'paypal' && order.total_cents > 0) {
        if (!paypalEnabled(env) || !order.provider_capture_id) throw new HttpError(503, 'payments_unavailable', 'PayPal no está configurado: haz el reembolso en PayPal y vuelve a intentarlo con «Solo registrar».');
        if (!recordOnly) paypalRefund = await refundPaypalCapture(env, order.provider_capture_id, order.total_cents, order.currency);
    }
    await refundOrder(env, orderId, { revoke });
    await Order.setNote(env.DB, orderId, note ?? order.note);
    return { paypalRefundId: paypalRefund?.id ?? null };
}

const METHOD_LABELS = { paypal: 'PayPal', demo: 'PayPal (demostración)', free: 'Cupón' };

// Compras de una persona en el formato del campus: una fila por curso, con su parte del descuento.
export async function purchasesFor(env, userId) {
    const rows = await Order.purchaseLines(env.DB, userId);
    return rows.map((row) => {
        const share = row.subtotal_cents ? row.price_cents - Math.round((row.discount_cents * row.price_cents) / row.subtotal_cents) : row.price_cents;
        return {
            order: row.order_id,
            course: row.course_id,
            date: (row.paid_at ?? row.created_at).slice(0, 10),
            amount: share / 100,
            method: METHOD_LABELS[row.provider] ?? 'Manual',
            status: row.status
        };
    });
}
