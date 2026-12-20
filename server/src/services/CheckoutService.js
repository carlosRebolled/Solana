// Pago de cursos. El servidor calcula el total, crea la orden en PayPal y solo da acceso cuando
// PayPal confirma el cobro exacto. El pago de demostración existe solo en desarrollo y con
// DEMO_PAYMENTS = "true" (ver config/environment.js).
import { badRequest, conflict, forbidden, HttpError } from '../lib/http.js';
import { orderId as newOrderId } from '../lib/crypto.js';
import { paypalEnabled, createPaypalOrder, capturePaypalOrder } from '../lib/paypal.js';
import { Order } from '../models/Order.js';
import { environmentOf } from '../config/environment.js';
import { priceCart, fulfillOrder, refundOrder } from './OrderService.js';
import { cartIds } from '../requests/sales.js';

export const demoPaymentsEnabled = (env) => environmentOf(env).demoPayments;

// PayPal devuelve el monto como texto con dos decimales.
const amountText = (cents) => (cents / 100).toFixed(2);

export async function startCheckout(env, user, { method, buyer, courses, coupon, useCredits }, ip) {
    // Un pago anterior sin terminar con los mismos cursos se cancela antes de calcular, así sus
    // créditos apartados vuelven a estar disponibles y no se cobra dos veces.
    await env.DB.batch([Order.cancelPendingWithCoursesStatement(env.DB, user.id, cartIds(courses))]);
    const cart = await priceCart(env, user, courses, coupon, ip, { useCredits });
    const provider = cart.total === 0 ? 'free' : method;
    if (provider === 'demo' && !demoPaymentsEnabled(env)) throw forbidden('Los pagos de demostración están desactivados.');
    if (provider === 'paypal' && !paypalEnabled(env)) throw new HttpError(503, 'payments_unavailable', 'Los pagos con PayPal todavía no están activos.');

    const order = {
        id: newOrderId(), user_id: user.id, subtotal_cents: cart.subtotal, discount_cents: cart.discount, total_cents: cart.total,
        currency: cart.currency, coupon_code: cart.coupon?.code ?? null, provider, credits_used: cart.credits
    };
    await Order.create(env.DB, order, buyer, cart.items);

    const summary = { order: order.id, subtotal: cart.subtotal / 100, discount: cart.discount / 100, credits: cart.credits, creditDiscount: cart.creditDiscount / 100, total: cart.total / 100, currency: cart.currency, provider };
    if (provider === 'free') {
        await fulfillOrder(env, order.id);
        return { ...summary, status: 'paid' };
    }
    if (provider === 'paypal') {
        const paypal = await createPaypalOrder(env, order, cart.items);
        await Order.setProviderOrder(env.DB, order.id, paypal.id);
        return { ...summary, status: 'pending', paypalOrderId: paypal.id };
    }
    return { ...summary, status: 'pending' };
}

export async function captureCheckout(env, order) {
    if (order.status === 'paid') return { order: order.id, status: 'paid' };
    if (order.status !== 'pending') throw conflict('Este pedido ya no se puede pagar.');

    if (order.provider === 'demo') {
        if (!demoPaymentsEnabled(env)) throw forbidden('Los pagos de demostración están desactivados.');
        await fulfillOrder(env, order.id, { captureId: `DEMO-${order.id}` });
        return { order: order.id, status: 'paid' };
    }
    if (order.provider !== 'paypal' || !order.provider_order_id) throw badRequest('Este pedido no usa PayPal.');
    const result = await capturePaypalOrder(env, order.provider_order_id);
    const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
    const paid = result.status === 'COMPLETED' && capture?.status === 'COMPLETED';
    // Se comprueba que PayPal cobró exactamente el total calculado por el servidor.
    if (!paid || capture.amount?.value !== amountText(order.total_cents) || capture.amount?.currency_code !== order.currency) {
        console.error('Captura de PayPal no válida', order.id, result.status, capture?.status, capture?.amount);
        await Order.markFailed(env.DB, order.id, `PayPal: ${result.status ?? 'sin estado'} ${capture?.amount?.value ?? ''}`.trim());
        throw new HttpError(402, 'payment_failed', 'PayPal no confirmó el pago. No se hizo ningún cargo de acceso.');
    }
    await fulfillOrder(env, order.id, { captureId: capture.id });
    return { order: order.id, status: 'paid' };
}

export async function cancelCheckout(env, order) {
    if (order.status === 'pending') await Order.cancelIfPending(env.DB, order.id);
}

// Aviso de PayPal (ya verificado por firma): respaldo por si la persona cierra la ventana antes de
// volver al sitio, y reembolsos hechos directamente en PayPal.
export async function handlePaypalEvent(env, event) {
    const resource = event.resource ?? {};
    const reference = resource.custom_id ?? resource.purchase_units?.[0]?.custom_id;
    if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED' && reference) {
        const order = await Order.find(env.DB, reference);
        const exact = order && resource.amount?.value === amountText(order.total_cents) && resource.amount?.currency_code === order.currency;
        if (exact && ['pending', 'cancelled'].includes(order.status)) {
            await fulfillOrder(env, order.id, { captureId: resource.id, confirmedPayment: true });
        } else if (order && order.status !== 'paid') {
            console.error('Aviso de cobro de PayPal que no coincide con el pedido', order.id, order.status, resource.amount);
        }
    }
    if (event.event_type === 'PAYMENT.CAPTURE.REFUNDED') {
        const captureId = resource.links?.find((link) => link.rel === 'up')?.href?.split('/').pop();
        const order = captureId ? await Order.findByCapture(env.DB, captureId) : null;
        if (order) await refundOrder(env, order.id, { revoke: true });
    }
}
