// Pago de cursos. El servidor calcula el total, crea la orden en PayPal y solo da acceso cuando
// PayPal confirma el cobro exacto. El pago de demostración existe solo en desarrollo y con
// DEMO_PAYMENTS = "true" (ver config/environment.js).
import { subscriptionEvent } from './SubscriptionService.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';
import { badRequest, conflict, forbidden, HttpError } from '../lib/http.js';
import { orderId as newOrderId } from '../lib/crypto.js';
import { paypalEnabled, createPaypalOrder, capturePaypalOrder, findPaypalOrder } from '../lib/paypal.js';
import { saleOf } from '../lib/courseSale.js';
import { Coupon, normalizeCode } from '../models/Coupon.js';
import { Course } from '../models/Course.js';
import { Enrollment } from '../models/Enrollment.js';
import { Order } from '../models/Order.js';
import { environmentOf } from '../config/environment.js';
import { TERMS_VERSION } from '../config/legal.js';
import { takeAttempt } from '../lib/auth.js';
import { priceCart, fulfillOrder, refundOrder } from './OrderService.js';
import { cartIds } from '../requests/sales.js';

export const demoPaymentsEnabled = (env) => environmentOf(env).demoPayments;

// PayPal devuelve el monto como texto con dos decimales.
const amountText = (cents) => (cents / 100).toFixed(2);
const amountCents = (amount) => Math.round(Number(amount?.value ?? NaN) * 100);
const chargedExactly = (capture, order) => capture?.amount?.value === amountText(order.total_cents) && capture.amount.currency_code === order.currency;

// Lo que lee el equipo en la nota del pedido.
const IN_REVIEW = 'PayPal está revisando este cobro. El acceso se da solo cuando PayPal lo confirme.';
const NO_ANSWER = 'PayPal no contestó al cobrar y no se sabe si el cobro se hizo. Se revisa solo; si mañana sigue pendiente, búscalo en PayPal.';
const RETURNED = 'PayPal devolvió este cobro antes de que se diera el acceso.';
// Lo que lee la persona si intenta pagar otra vez mientras tanto.
const CONFIRMING = 'Tu pago anterior de uno de estos cursos todavía se está confirmando con PayPal. Espera unos minutos y revisa tu campus: si el curso no aparece, vuelve a intentarlo.';
const CAPTURE_WAIT = 10 * 60 * 1000;
// Un pedido solo se cancela si no tiene ningún cobro en marcha: aquí se sabe que no se cobró. La página lo distingue por su código.
const closedUnpaid = () => new HttpError(409, 'order_closed', 'Este pago se cambió en otra pestaña. No se cobró nada: escribe la tarjeta otra vez para pagar.');

// La tarjeta se abre al llegar a la página, sin tocar ningún botón: recargar o volver atrás no crea otro pedido, se sigue con el
// que ya estaba abierto. PayPal guarda una orden unas tres horas; aquí se reutiliza dos, para que quede tiempo de pagar.
const REUSE_FOR = 2 * 60 * 60 * 1000;
// Lo que tarda PayPal en crear una orden: si otra pestaña la está creando, se espera la misma en lugar de pedir otra.
const OPENING = 20 * 1000;
const ORDERS_PER_WINDOW = 60; // órdenes nuevas en PayPal cada 15 minutos por persona (ver takeAttempt)

const ageOf = (order) => Date.now() - Date.parse(order.created_at);
// ¿El pedido abierto dice exactamente lo mismo que el que se va a hacer?
const matches = (order, wanted) => Object.entries(wanted).every(([key, value]) => (order[key] ?? null) === (value ?? null));

// El pedido abierto con su orden de PayPal lista, o null si no llegó a tenerla.
async function withProviderOrder(env, order) {
    let current = order;
    // Se pregunta cada vez más despacio: Cloudflare limita las consultas de cada visita.
    let pause = 200;
    while (current?.status === 'pending' && current.provider === 'paypal' && !current.provider_order_id) {
        if (ageOf(order) > OPENING) return null;
        await new Promise((resolve) => { setTimeout(resolve, pause); });
        pause = Math.min(pause * 2, 2000);
        current = await Order.find(env.DB, order.id);
    }
    return current?.status === 'pending' ? { ...order, ...current } : null;
}

// Lo que recibe la página de pago sobre un pedido.
const summaryOf = (order) => ({
    order: order.id, subtotal: order.subtotal_cents / 100, discount: order.discount_cents / 100, credits: order.credits_used, creditDiscount: order.credits_value_cents / 100,
    total: order.total_cents / 100, currency: order.currency, provider: order.provider
});
const openSummary = (order) => ({ ...summaryOf(order), status: 'pending', ...(order.provider_order_id ? { paypalOrderId: order.provider_order_id } : {}), reused: true });

// El nombre de la cuenta ya viene separado del apellido; si escribió otro para esta compra, se usa ese.
const payerDetails = (user, buyer) => (user.first_name && user.last_name && buyer.name === user.full_name ? { ...buyer, firstName: user.first_name, lastName: user.last_name } : buyer);

// Precio de hoy y medio de pago. Si algo no permite cobrar, se avisa antes de crear nada.
async function quote(env, user, { method, courses, coupon, useCredits, expectedTotal, freed }, network) {
    const cart = await priceCart(env, user, courses, coupon, network, { useCredits, freed });
    // Lo que la persona vio en la página debe ser lo que se cobra (el precio pudo cambiar con la página abierta).
    if (expectedTotal !== null && expectedTotal !== cart.total) {
        throw new HttpError(409, 'total_changed', `El total cambió a $${amountText(cart.total)} ${cart.currency}. No se hizo ningún cobro: revisa el total antes de pagar.`,
            { total: cart.total / 100, subtotal: cart.subtotal / 100, discount: cart.discount / 100, currency: cart.currency });
    }
    const provider = cart.total === 0 ? 'free' : method;
    if (provider === 'demo' && !demoPaymentsEnabled(env)) throw forbidden('Los pagos de demostración están desactivados.');
    if (provider === 'paypal' && !paypalEnabled(env)) throw new HttpError(503, 'payments_unavailable', 'Los pagos con PayPal todavía no están activos.');
    return { cart, provider };
}

export async function startCheckout(env, user, { method, buyer, courses, coupon, useCredits, expectedTotal = null, acceptTerms = false, fresh = false }, network, { again = false } = {}) {
    const ids = cartIds(courses);
    let reuse = !fresh;
    // Con un cobro anterior de alguno de estos cursos sin respuesta final, no se cobra otra vez.
    for (const charge of await Order.chargesWithCourses(env.DB, user.id, ids)) {
        if (charge.provider_capture_id) throw conflict('PayPal todavía está revisando tu pago de uno de estos cursos. Cuando lo confirme, el curso aparecerá en tu campus: no hace falta que pagues otra vez.');
        if (Date.parse(charge.capturing_at) > Date.now() - CAPTURE_WAIT) throw conflict(CONFIRMING);
        await settleCharge(env, charge);
        reuse = false; // esa orden ya se intentó cobrar: el pago siguiente lleva una nueva
    }
    const terms = acceptTerms ? { version: TERMS_VERSION, at: new Date().toISOString() } : { version: user.terms_version, at: user.terms_accepted_at };
    const same = {
        provider: method, buyer_name: buyer.name, buyer_email: buyer.email, buyer_country: buyer.country, coupon_code: normalizeCode(coupon) || null,
        terms_version: terms.version, courses: [...ids].sort().join(' ')
    };
    const found = reuse ? (await Order.openWithCourses(env.DB, user.id, ids)).find((row) => ageOf(row) < REUSE_FOR && matches(row, same)) : null;
    const open = found ? await withProviderOrder(env, found) : null;
    // Los demás pagos sin terminar con estos cursos se cancelan antes de calcular, así sus créditos apartados vuelven a estar
    // disponibles y no se cobra dos veces.
    await Order.cancelPendingStatement(env.DB, user.id, ids, { keep: open?.id, before: new Date(Date.now() - REUSE_FOR * 2).toISOString(), credits: useCredits }).run();
    const { cart, provider } = await quote(env, user, { method, courses, coupon, useCredits, expectedTotal, freed: open?.credits_used }, network).catch(async (error) => {
        if (open) await Order.cancelIfPending(env.DB, open.id);
        // Otra pestaña abrió este mismo pago mientras tanto y apartó los créditos: el total no cambió, se sigue con ese pedido.
        else if (reuse && useCredits && !again && error.code === 'total_changed' && (await Order.openWithCourses(env.DB, user.id, ids)).some((row) => matches(row, same))) return null;
        throw error;
    }) ?? {};
    if (!cart) return startCheckout(env, user, { method, buyer, courses, coupon, useCredits, expectedTotal, acceptTerms, fresh }, network, { again: true });

    const order = {
        id: newOrderId(), user_id: user.id, subtotal_cents: cart.subtotal, discount_cents: cart.discount, total_cents: cart.total,
        currency: cart.currency, coupon_code: cart.coupon?.code ?? null, provider, credits_used: cart.credits, credits_value_cents: cart.creditDiscount,
        // Condiciones aceptadas: al marcar la casilla de este pago o, si no, las que ya aceptó en su cuenta.
        terms_version: terms.version ?? null, terms_accepted_at: terms.at ?? null
    };
    const { id: _id, terms_accepted_at: _at, ...amounts } = order;
    const exact = { ...same, ...amounts, prices: cart.items.map((item) => `${item.course_id}:${item.price_cents}`).sort().join(' ') };
    if (open && matches(open, exact)) return openSummary(open);
    if (open) await Order.cancelIfPending(env.DB, open.id);
    if (provider === 'paypal') await takeAttempt(env, { [`checkout:${user.id}`]: ORDERS_PER_WINDOW });

    // Si no se guarda porque otra pestaña abrió antes un pedido igual, se sigue con ese; si es distinto, vale el último.
    for (let attempt = 1; !(await Order.create(env.DB, order, buyer, cart.items)); attempt += 1) {
        const others = await Order.openWithCourses(env.DB, user.id, ids);
        if (!others.length || attempt === 3) throw conflict('Tus créditos cambiaron mientras pagabas. Vuelve a intentarlo.');
        const twin = others.find((row) => matches(row, exact));
        if (twin && provider === 'free') {
            await fulfillOrder(env, twin.id);
            return { ...summaryOf(twin), status: 'paid', reused: true };
        }
        const ready = twin ? await withProviderOrder(env, twin) : null;
        if (ready) return openSummary(ready);
        for (const other of others) await Order.cancelIfPending(env.DB, other.id);
    }

    const summary = summaryOf(order);
    if (provider === 'free') {
        await fulfillOrder(env, order.id);
        return { ...summary, status: 'paid' };
    }
    if (provider === 'paypal') {
        const paypal = await createPaypalOrder(env, { ...order, buyer: payerDetails(user, buyer) }, cart.items).catch(async (error) => {
            // Sin orden en PayPal no hay nada que pagar: se suelta el pedido y los créditos que apartó.
            await Order.cancelIfPending(env.DB, order.id);
            throw error;
        });
        if (!await Order.setProviderOrder(env.DB, order.id, paypal.id)) {
            // Otra pestaña canceló este pedido mientras PayPal creaba la orden: se sigue con el de ella si es igual.
            const twin = (await Order.openWithCourses(env.DB, user.id, ids)).find((row) => matches(row, exact));
            const ready = twin ? await withProviderOrder(env, twin) : null;
            if (ready) return openSummary(ready);
            throw conflict('Este pago se abrió también en otra pestaña. No se hizo ningún cobro: recarga la página para continuar.');
        }
        return { ...summary, status: 'pending', paypalOrderId: paypal.id };
    }
    return { ...summary, status: 'pending' };
}

// Última revisión antes de cobrar: si con el pago abierto la persona recibió alguno de los cursos (por ejemplo, con
// una beca), uno dejó de estar a la venta o el código de descuento se quedó sin usos, el pedido se cancela sin cobrar.
// El precio no se revisa: vale el que la persona aprobó. Devuelve false si otro intento lo terminó de cobrar mientras se revisaba:
// ahí ya tiene los cursos porque los pagó.
async function ensureStillPayable(env, order) {
    const items = await Order.items(env.DB, order.id);
    const ids = items.map((item) => item.course_id);
    const [courses, owned, coupon] = await Promise.all([
        Course.findForSale(env.DB, ids), Enrollment.courseIds(env.DB, order.user_id), order.coupon_code ? Coupon.find(env.DB, order.coupon_code) : null
    ]);
    const onSale = courses.filter((course) => ['presale', 'available'].includes(saleOf(course).state));
    let problem = null;
    if (ids.some((id) => owned.has(id))) problem = 'Ya tienes acceso a uno de los cursos de este pedido. No se hizo ningún cobro: vuelve a pagar solo los cursos que te faltan.';
    else if (onSale.length < ids.length) problem = 'Uno de los cursos de este pedido ya no está a la venta. No se hizo ningún cobro: quítalo del carrito y vuelve a intentarlo.';
    else if (coupon && coupon.max_uses !== null && coupon.used >= coupon.max_uses) problem = 'El código de descuento ya no tiene usos disponibles. No se hizo ningún cobro: revisa el total y vuelve a intentarlo.';
    else if (coupon && await Coupon.usedBy(env.DB, coupon.code, order.user_id)) problem = 'Ya usaste este código de descuento en otra compra. No se hizo ningún cobro: quítalo y vuelve a intentarlo.';
    if (!problem) return true;
    if ((await Order.find(env.DB, order.id)).status === 'paid') return false;
    await Order.releaseCapture(env.DB, order.id);
    await Order.cancelIfPending(env.DB, order.id);
    throw conflict(problem);
}

// ¿PayPal ya cobró este pedido? Se le pregunta cuando un intento anterior quedó sin respuesta.
const alreadyCharged = async (env, order) => Boolean((await findPaypalOrder(env, order.provider_order_id)).purchase_units?.[0]?.payments?.captures?.length);

// No se sabe si PayPal cobró. El pedido sigue marcado, así que sus cursos no se cobran otra vez mientras tanto.
async function unconfirmed(env, order) {
    await Order.addNote(env.DB, order.id, NO_ANSWER);
    return new HttpError(502, 'payment_unconfirmed', 'No recibimos la respuesta de PayPal, así que todavía no sabemos si el cobro se hizo. Espera unos minutos y revisa tu campus antes de volver a pagar: si se hizo, el curso aparecerá ahí.');
}

export async function captureCheckout(env, order) {
    if (order.status === 'paid') return { order: order.id, status: 'paid' };
    if (order.status === 'cancelled' && !order.provider_capture_id && !order.capturing_at) throw closedUnpaid();
    if (order.status !== 'pending') throw conflict('Este pedido ya no se puede pagar.');
    const demo = order.provider === 'demo';
    if (demo && !demoPaymentsEnabled(env)) throw forbidden('Los pagos de demostración están desactivados.');
    if (!demo && (order.provider !== 'paypal' || !order.provider_order_id)) throw badRequest('Este pedido no usa PayPal.');
    // Un intento anterior de cobrar este pedido quedó sin respuesta: puede que PayPal ya lo haya cobrado.
    const unanswered = !demo && Boolean(order.capturing_at);
    // Con provider_capture_id el cobro ya existe (PayPal lo está revisando): ahí solo falta su respuesta.
    if (!order.provider_capture_id) {
        // Desde aquí, y hasta saber qué contestó PayPal, el pedido no se cancela ni se cobra otro con sus cursos.
        if (!(await Order.claimCapture(env.DB, order.id))) {
            const { status } = await Order.find(env.DB, order.id);
            if (status === 'paid') return { order: order.id, status }; // lo terminó otro intento
            if (status === 'cancelled') throw closedUnpaid(); // se canceló entre la lectura y el cobro, que no llegó a pedirse
            throw conflict(status === 'pending' ? CONFIRMING : 'Este pedido ya no se puede pagar.');
        }
        // Si ya se cobró solo falta entregarlo: lo que cambió después (el cupón, la venta) no lo cancela.
        const charged = unanswered && await alreadyCharged(env, order).catch(async () => { throw await unconfirmed(env, order); });
        if (!charged && !(await ensureStillPayable(env, order))) return { order: order.id, status: 'paid' };
    }

    if (demo) {
        await fulfillOrder(env, order.id, { captureId: `DEMO-${order.id}` });
        return { order: order.id, status: 'paid' };
    }
    const result = await capturePaypalOrder(env, order.provider_order_id).catch(async (error) => {
        // El pedido se suelta solo si se sabe que no hubo cobro: PayPal lo dijo, o ni siquiera se le llegó a pedir.
        if (error.code === 'paypal_unknown' || (unanswered && !error.answered)) throw await unconfirmed(env, order);
        await Order.releaseCapture(env.DB, order.id);
        // El pedido sigue abierto: la página abre otra vez el formulario para escribir otra tarjeta.
        if (error.issue === 'INSTRUMENT_DECLINED') throw new HttpError(402, 'card_declined', 'Tu tarjeta no fue aceptada. No se cobró nada. Prueba otra o paga con PayPal.');
        throw error;
    });
    const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
    // Se comprueba que PayPal cobró exactamente el total calculado por el servidor.
    const exact = chargedExactly(capture, order);
    // PayPal puede retener un cobro para revisarlo: el pedido sigue pendiente y se entrega con su aviso.
    if (exact && capture.status === 'PENDING') {
        await Order.markInReview(env.DB, order.id, capture.id, IN_REVIEW);
        return { order: order.id, status: 'pending', inReview: true };
    }
    if (!exact || result.status !== 'COMPLETED' || capture.status !== 'COMPLETED') {
        console.error('Captura de PayPal no válida', order.id, result.status, capture?.status, capture?.amount);
        await Order.markFailed(env.DB, order.id, `PayPal: ${capture?.status ?? result.status ?? 'sin estado'} ${capture?.amount?.value ?? ''}`.trim());
        throw new HttpError(402, 'payment_failed', 'PayPal no confirmó el pago, así que todavía no tienes acceso al curso. Revisa tu cuenta de PayPal y, si no aparece el cobro, inténtalo de nuevo o usa otro medio de pago.');
    }
    // El dinero ya se cobró: se entrega aunque el estado del pedido haya cambiado mientras tanto.
    await fulfillOrder(env, order.id, { captureId: capture.id, confirmedPayment: true });
    return { order: order.id, status: 'paid' };
}

// PayPal rechazó el cobro después, cuando la persona ya no está en la página de pago: se le avisa en su campus. (Si lo
// rechaza en el momento, la página ya se lo dice.)
async function paymentRejected(env, order, note) {
    if (order.status !== 'pending') return;
    await env.DB.batch([
        Order.markFailedStatement(env.DB, order.id, note),
        ...notice(env, { key: `payment_failed:${order.id}`, user: order.user_id, ...say.paymentFailed() }, ['order', order.id, 'failed'])
    ]);
}

// PayPal devolvió el dinero antes de entregar los cursos: el pedido se cierra y la persona se entera.
const paymentReturned = (env, order, captureId) => env.DB.batch([
    Order.markReturnedStatement(env.DB, order.id, captureId, RETURNED),
    ...notice(env, { key: `refund:${order.id}`, user: order.user_id, ...say.paymentReturned() }, ['order', order.id, 'refunded'])
]);

// Le pregunta a PayPal cómo quedó un cobro del que nunca llegó la respuesta final y deja el pedido como corresponde.
export async function settleCharge(env, order) {
    const result = await findPaypalOrder(env, order.provider_order_id);
    const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
    if (!capture) {
        await Order.releaseCapture(env.DB, order.id);
        await Order.addNote(env.DB, order.id, 'PayPal confirmó que este cobro no se hizo.');
    } else if (capture.status === 'REFUNDED') {
        await paymentReturned(env, order, capture.id);
    } else if (!chargedExactly(capture, order) || ['DECLINED', 'FAILED'].includes(capture.status)) {
        await paymentRejected(env, order, `PayPal: ${capture.status} ${capture.amount?.value ?? ''}`.trim());
    } else if (['COMPLETED', 'PARTIALLY_REFUNDED'].includes(capture.status)) {
        await fulfillOrder(env, order.id, { captureId: capture.id, confirmedPayment: true });
        if (capture.status === 'PARTIALLY_REFUNDED') {
            const returned = (result.purchase_units[0].payments.refunds ?? []).reduce((sum, refund) => sum + (amountCents(refund.amount) || 0), 0);
            await Order.setPartialRefund(env.DB, order.id, returned);
            await Order.addNote(env.DB, order.id, 'PayPal ya devolvió una parte de este cobro. Revisa el monto en PayPal.');
        }
    } else {
        await Order.markInReview(env.DB, order.id, capture.id, IN_REVIEW);
    }
}

export async function cancelCheckout(env, order) {
    if (order.status === 'pending') await Order.cancelIfPending(env.DB, order.id);
}

// Aviso de PayPal (ya verificado por firma): respaldo por si la persona cierra la ventana antes de
// volver al sitio, cobros que PayPal estaba revisando y reembolsos hechos directamente en PayPal.
export async function handlePaypalEvent(env, event) {
    const resource = event.resource ?? {};
    const type = String(event.event_type ?? '');
    if (type === 'PAYMENT.CAPTURE.REFUNDED' || type === 'PAYMENT.CAPTURE.REVERSED') return moneyReturned(env, type, resource);
    if (await subscriptionEvent(env, type, resource)) return undefined;
    if (type.startsWith('CUSTOMER.DISPUTE.')) return disputeNotice(env, type, resource);
    const reference = resource.custom_id ?? resource.purchase_units?.[0]?.custom_id;
    const order = reference && type.startsWith('PAYMENT.CAPTURE.') ? await Order.find(env.DB, reference) : null;
    if (!order || order.provider !== 'paypal') return undefined;

    if (type === 'PAYMENT.CAPTURE.COMPLETED') {
        if (chargedExactly(resource, order) && ['pending', 'cancelled', 'failed'].includes(order.status)) {
            await fulfillOrder(env, order.id, { captureId: resource.id, confirmedPayment: true });
        } else if (order.status !== 'paid') {
            console.error('Aviso de cobro de PayPal que no coincide con el pedido', order.id, order.status, resource.amount);
        }
    }
    if (type === 'PAYMENT.CAPTURE.PENDING' && chargedExactly(resource, order)) await Order.markInReview(env.DB, order.id, resource.id, IN_REVIEW);
    // El cobro que estaba en revisión no pasó: el pedido se cierra y la persona puede volver a pagar.
    if (type === 'PAYMENT.CAPTURE.DENIED' || type === 'PAYMENT.CAPTURE.DECLINED') await paymentRejected(env, order, 'PayPal rechazó el cobro.');
    return undefined;
}

// Disputa abierta o resuelta en PayPal: queda anotada en cada pedido para que administración la atienda. No cambia el
// pedido ni el acceso; si PayPal devuelve el dinero, llega aparte el aviso de reembolso o de cobro revertido.
async function disputeNotice(env, type, resource) {
    const text = {
        'CUSTOMER.DISPUTE.CREATED': `PayPal abrió la disputa ${resource.dispute_id ?? ''} por este cobro. Respóndela en PayPal antes de su fecha límite.`,
        'CUSTOMER.DISPUTE.RESOLVED': `PayPal resolvió la disputa ${resource.dispute_id ?? ''}${resource.dispute_outcome?.outcome_code ? ` (${resource.dispute_outcome.outcome_code})` : ''}. Revisa el resultado en PayPal.`
    }[type]?.replace(/  +/g, ' ');
    if (!text) return;
    for (const { seller_transaction_id: captureId } of resource.disputed_transactions ?? []) {
        const order = captureId ? await Order.findByCapture(env.DB, captureId) : null;
        if (order) await Order.addNote(env.DB, order.id, text);
    }
}

// Dinero que PayPal devolvió. Un reembolso completo quita el acceso, como «Reembolsar» del panel. Un cobro que PayPal
// revirtió (la persona ganó la disputa o el contracargo) cuenta igual. Uno parcial solo queda anotado en el pedido.
async function moneyReturned(env, type, resource) {
    const captureId = resource.links?.find((link) => link.rel === 'up')?.href?.split('/').pop();
    // Si el aviso del cobro todavía no llegó, el pedido no tiene su número: se busca por la referencia que lleva el aviso.
    const order = (captureId ? await Order.findByCapture(env.DB, captureId) : null)
        ?? (resource.custom_id ? await Order.find(env.DB, resource.custom_id) : null);
    // Si ya está reembolsado (por ejemplo, desde el panel sin quitar el acceso), se respeta lo decidido.
    if (!order || order.provider !== 'paypal' || order.status === 'refunded') return;
    const reversed = type === 'PAYMENT.CAPTURE.REVERSED';
    const returned = resource.seller_payable_breakdown?.total_refunded_amount ?? resource.amount;
    const partial = !reversed && amountCents(returned) < order.total_cents;
    if (order.status !== 'paid' && !partial) {
        await paymentReturned(env, order, captureId);
    } else if (reversed) {
        await refundOrder(env, order.id, { revoke: true });
        await Order.addNote(env.DB, order.id, 'PayPal revirtió este cobro (disputa o contracargo): cuenta como reembolso y se quitó el acceso.');
    } else if (partial) {
        const access = order.status === 'paid' ? ' El acceso sigue activo.' : '';
        await Order.setPartialRefund(env.DB, order.id, amountCents(returned));
        await Order.addNote(env.DB, order.id, `Reembolso parcial en PayPal: ${returned.currency_code ?? order.currency} ${returned.value} de ${order.currency} ${amountText(order.total_cents)}.${access}`);
    } else {
        await refundOrder(env, order.id, { revoke: !order.keep_access });
    }
}
