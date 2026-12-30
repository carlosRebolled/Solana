// Pedidos: precios, cupones, entrega de acceso y reembolsos. Todo el dinero va en centavos.
import { notice, withOpening } from './NotificationService.js';
import * as say from '../views/notifications.js';
import { badRequest, conflict, notFound, HttpError } from '../lib/http.js';
import { paypalEnabled, refundPaypalCapture } from '../lib/paypal.js';
import { Coupon, normalizeCode } from '../models/Coupon.js';
import { Course } from '../models/Course.js';
import { Enrollment } from '../models/Enrollment.js';
import { OrganizationCourse } from '../models/OrganizationCourse.js';
import { Order } from '../models/Order.js';
import { cartIds } from '../requests/sales.js';
import { saleOf } from '../lib/courseSale.js';
import { extensionCents } from '../../../site/js/access-period.js';
import { takeAttempt, undoAttempt } from '../lib/auth.js';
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
// no se puedan adivinar probando en el pago. Con `useCredits`, los créditos se aplican después del cupón;
// `freed` son los que tiene apartados el pedido que este va a reutilizar o a reemplazar.
export async function priceCart(env, user, courseIds, couponCode, network = 'sin-red', { useCredits = false, freed = 0 } = {}) {
    const ids = cartIds(courseIds);
    const courses = await Course.findForSale(env.DB, ids);
    const [owned, expired] = await Promise.all([Enrollment.courseIds(env.DB, user?.id), Enrollment.expired(env.DB, user?.id)]);
    const items = [];
    for (const id of ids) {
        const course = courses.find((entry) => entry.id === id);
        // Precio de hoy: el anticipado en Early Bird (preventa) y el regular cuando ya está disponible.
        const sale = course ? saleOf(course) : null;
        if (!sale || !['presale', 'available'].includes(sale.state) || sale.price_cents === null) throw badRequest('Uno de los cursos no está a la venta.', { course: id });
        if (owned.has(id)) throw conflict('Ya tienes acceso a uno de los cursos del carrito.');
        // Quien ya lo compró y terminó sus 12 meses no lo paga entero: extiende el acceso.
        const extension = expired.some((row) => row.course_id === id);
        items.push({ course_id: course.id, title: course.title_es, price_cents: extension ? extensionCents(sale.price_cents) : sale.price_cents, currency: course.currency, extension });
    }
    if (new Set(items.map((item) => item.currency)).size > 1) throw badRequest('Los cursos del carrito tienen monedas distintas.');
    const subtotal = items.reduce((sum, item) => sum + item.price_cents, 0);
    let coupon = null;
    if (couponCode) {
        const limits = { [`coupon:${network}`]: null, ...(user?.id ? { [`coupon-user:${user.id}`]: null } : {}) };
        await takeAttempt(env, limits);
        coupon = await findValidCoupon(env, couponCode);
        if (!coupon) throw badRequest('El código de descuento no es válido o ya venció.', { field: 'coupon' });
        await undoAttempt(env, limits);
        if (user?.id && await Coupon.usedBy(env.DB, coupon.code, user.id)) throw badRequest('Ya usaste este código de descuento. Cada código sirve una vez por persona.', { field: 'coupon' });
    }
    const couponOff = couponDiscount(coupon, subtotal);
    let credits = 0;
    let creditOff = 0;
    if (useCredits && user?.id) {
        const rules = await rewardRules(env);
        credits = creditsAllowed(rules, await Credit.balance(env.DB, user.id) + freed, subtotal - couponOff);
        creditOff = credits * rules.creditCents;
    }
    const discount = couponOff + creditOff;
    return { items, subtotal, discount, couponDiscount: couponOff, credits, creditDiscount: creditOff, total: subtotal - discount, currency: items[0].currency, coupon };
}

// Marca el pedido como pagado y da acceso a sus cursos. El pago, el uso del cupón, el acceso y los
// créditos van en un solo lote: se guarda todo o nada, así un fallo a la mitad no deja un pedido pagado
// sin acceso y se puede volver a intentar. Es idempotente: si ya estaba pagado no repite nada (PayPal
// puede avisar más de una vez, incluso al mismo tiempo).
// `confirmedPayment`: PayPal confirmó el cobro; entonces también se entrega un pedido que se había
// cancelado (por ejemplo, la limpieza diaria) o rechazado, porque el dinero ya se recibió.
export async function fulfillOrder(env, orderId, { captureId = null, confirmedPayment = false } = {}) {
    const order = await Order.find(env.DB, orderId);
    if (!order) throw badRequest('Pedido no encontrado.');
    if (order.status === 'paid') return order;
    const payable = order.status === 'pending' || (confirmedPayment && ['cancelled', 'failed'].includes(order.status));
    if (!payable) throw conflict('Este pedido ya no se puede pagar.');
    const [items, owned, credits, courses] = await Promise.all([
        Order.items(env.DB, orderId), Enrollment.courseIds(env.DB, order.user_id), paidOrderStatements(env, order), Course.forOrder(env.DB, orderId)
    ]);
    const now = new Date().toISOString();
    const claim = Order.markPaidStatement(env.DB, orderId, order.status, now, captureId);
    const countCoupon = (status) => (order.coupon_code ? [Coupon.countUseStatement(env.DB, order.coupon_code, orderId, status)] : []);
    // El cupón se cuenta sin pasar de su límite. Un pedido gratis se entrega solo si le quedaba un uso; si
    // hubo cobro real se respeta lo pagado, y se cuenta antes de marcarlo para que un aviso repetido no sume.
    const steps = order.provider === 'free' ? [claim, ...countCoupon('paid')] : [...countCoupon(order.status), claim];
    const results = await env.DB.batch([
        ...steps,
        ...items.map((item) => (item.extension ? Enrollment.extendStatement : Enrollment.purchaseStatement)(env.DB, order.user_id, item.course_id, orderId)),
        ...credits,
        // Un solo aviso por pedido, solo si quedó pagado. Va al final: no mueve los resultados que se leen abajo.
        ...notice(env, { key: `purchase:${orderId}`, user: order.user_id, at: now, ...say.purchase(courses.map(withOpening), { free: order.provider === 'free' }) }, ['order', orderId, 'paid'])
    ]);
    if (!results[steps.indexOf(claim)].meta.changes) {
        const current = await Order.find(env.DB, orderId);
        // Otra llamada lo cambió en ese momento: si lo pagó, ya está; si lo canceló, se revisa de nuevo.
        if (current.status !== order.status) return current.status === 'paid' ? current : fulfillOrder(env, orderId, { captureId, confirmedPayment });
        await Order.markFailed(env.DB, orderId, 'El código de descuento llegó a su límite de usos.');
        throw conflict('El código de descuento ya no tiene usos disponibles.');
    }
    // La nota puede decir que PayPal lo estaba revisando o que lo rechazó: se aclara cómo terminó.
    if (confirmedPayment && order.note) await Order.addNote(env.DB, orderId, 'PayPal confirmó el cobro.');
    // Pago de cursos que la persona ya tenía: queda anotado para revisarlo y reembolsar.
    const repeated = items.filter((item) => owned.has(item.course_id));
    if (order.provider !== 'free' && repeated.length) {
        console.warn('Pago de cursos que ya tenía', orderId);
        await Order.addNote(env.DB, orderId, repeated.length === items.length
            ? 'Pago repetido: la persona ya tenía estos cursos. Revisa si corresponde reembolsar.'
            : `La persona ya tenía ${repeated.map((item) => `«${item.title}»`).join(', ')}. Revisa si corresponde reembolsar esa parte.`);
    }
    return { ...order, status: 'paid', paid_at: now };
}

// Marca el reembolso y, si se pide, quita el acceso que dio ese pedido (en el mismo lote).
// También devuelve los créditos usados y quita los que se ganaron con ese pedido.
export async function refundOrder(env, orderId, { revoke = true } = {}) {
    const order = await Order.find(env.DB, orderId);
    // Un pedido que ya estaba reembolsado se deja como está: se respeta lo que se decidió entonces sobre el acceso.
    if (order?.status !== 'paid') return;
    const [courses, losing] = await Promise.all([Course.forOrder(env.DB, orderId), revoke ? Enrollment.lostWithRefund(env.DB, orderId) : new Set()]);
    await env.DB.batch([
        Order.markRefundedStatement(env.DB, orderId),
        ...(revoke ? [Enrollment.undoExtensionStatement(env.DB, orderId), Enrollment.revokeOrderStatement(env.DB, orderId), Enrollment.keepFromOtherOrdersStatement(env.DB, orderId), OrganizationCourse.keepStatement(env.DB, order.user_id, new Date().toISOString())] : []),
        ...(await refundStatements(env, order)),
        ...notice(env, {
            key: `refund:${orderId}`, user: order.user_id,
            ...say.refund({ lost: courses.filter((course) => losing.has(course.id)), kept: courses.filter((course) => !losing.has(course.id)) })
        }, ['order', orderId, 'refunded'])
    ]);
}

// No se devuelve un curso que ya dio su certificado o del que se completó más de la mitad. Un derecho de ley, un cobro doble o una
// falla se atienden por fuera y se anotan con «Solo registrar».
async function ensureRefundable(env, orderId) {
    const items = await Order.itemProgress(env.DB, orderId);
    if (items.some((item) => item.certified)) throw conflict('Esta persona ya tiene el certificado de un curso de este pedido, así que no se puede reembolsar. Si corresponde devolverlo por ley, por un cobro doble o por una falla, devuelve el dinero por fuera y marca «Solo registrar».');
    if (items.some((item) => item.lessons && item.done * 2 > item.lessons)) throw conflict('Esta persona ya completó más de la mitad de un curso de este pedido, así que no se puede reembolsar. Si corresponde devolverlo por ley, por un cobro doble o por una falla, devuelve el dinero por fuera y marca «Solo registrar».');
}

// Reembolso desde el panel. Con PayPal activo, el dinero se devuelve por PayPal; con «Solo registrar»
// (o en pedidos manuales) solo se registra.
export async function refundFromPanel(env, orderId, { recordOnly, revoke, note }) {
    const order = await Order.find(env.DB, orderId);
    if (!order) throw notFound('Pedido no encontrado.');
    if (order.status !== 'paid') throw conflict('Solo se pueden reembolsar pedidos pagados.');
    if (!recordOnly && order.total_cents > 0) await ensureRefundable(env, orderId);
    let paypalRefund = null;
    if (!recordOnly && order.provider === 'paypal' && order.total_cents > 0) {
        if (!paypalEnabled(env) || !order.provider_capture_id) throw new HttpError(503, 'payments_unavailable', 'PayPal no está configurado: haz el reembolso en PayPal y vuelve a intentarlo con «Solo registrar».');
        // PayPal puede avisar del reembolso antes de que esta llamada termine: lo decidido se guarda primero.
        await Order.setKeepAccess(env.DB, orderId, !revoke);
        paypalRefund = await refundPaypalCapture(env, order.provider_capture_id).catch(async (error) => {
            // Si no se sabe si PayPal devolvió el dinero (ahora o en un intento anterior), se conserva lo decidido: su aviso
            // puede llegar después.
            if (error.code !== 'paypal_unknown' && (error.answered || !order.keep_access)) await Order.setKeepAccess(env.DB, orderId, false);
            else if (note) await Order.addNote(env.DB, orderId, note);
            throw error;
        });
    }
    await refundOrder(env, orderId, { revoke });
    if (note) await Order.addNote(env.DB, orderId, note);
    return { paypalRefundId: paypalRefund?.id ?? null };
}

const METHOD_LABELS = { paypal: 'PayPal', demo: 'PayPal (demostración)', free: 'Cupón' };

// Compras de una persona en el formato del campus: una fila por curso, con su parte del descuento.
// La parte de cada curso se redondea sobre lo acumulado del pedido, así las líneas suman exactamente el total.
export async function purchasesFor(env, userId) {
    const rows = await Order.purchaseLines(env.DB, userId);
    const sums = new Map();
    return rows.map((row) => {
        const before = sums.get(row.order_id) ?? 0;
        const after = before + row.price_cents;
        sums.set(row.order_id, after);
        const upTo = (price) => (row.subtotal_cents ? Math.round((row.discount_cents * price) / row.subtotal_cents) : 0);
        return {
            order: row.order_id,
            course: row.course_id,
            date: (row.paid_at ?? row.created_at).slice(0, 10),
            paidAt: row.paid_at ?? row.created_at, // con la hora: el campus muestra el día de quien compró
            amount: (row.price_cents - (upTo(after) - upTo(before))) / 100,
            provider: row.provider,
            method: METHOD_LABELS[row.provider] ?? 'Manual',
            status: row.status,
            // Pago simulado (solo en desarrollo): el campus lo dice en el recibo.
            demo: row.provider === 'demo'
        };
    });
}
