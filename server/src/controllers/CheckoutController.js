// Pago de cursos: crear el pedido, confirmar el pago, cancelarlo y recibir los avisos de PayPal.
import { json, readJson, badRequest, forbidden, clientNetwork } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { isMinor } from '../lib/age.js';
import { verifyWebhook } from '../lib/paypal.js';
import { findOwnOrder } from '../policies/OrderPolicy.js';
import * as checkout from '../services/CheckoutService.js';
import { checkoutRequest } from '../requests/sales.js';

const MAX_WEBHOOK_BYTES = 256 * 1024;

export async function createCheckout(request, env) {
    const user = await requireUser(env, request);
    if (isMinor(user)) throw forbidden('Para comprar hay que tener 18 años o más.');
    const data = checkoutRequest(await readJson(request), user);
    const order = await checkout.startCheckout(env, user, data, clientNetwork(request));
    return json(order, { status: order.reused ? 200 : 201 });
}

export async function captureCheckout(request, env, { id }) {
    const user = await requireUser(env, request);
    return json(await checkout.captureCheckout(env, await findOwnOrder(env, user, id)));
}

export async function cancelCheckout(request, env, { id }) {
    const user = await requireUser(env, request);
    await checkout.cancelCheckout(env, await findOwnOrder(env, user, id));
    return json({ ok: true });
}

// PayPal llama desde sus servidores: no lleva sesión ni X-Solara, se valida por firma.
export async function paypalWebhook(request, env) {
    const raw = await request.text();
    if (raw.length > MAX_WEBHOOK_BYTES) throw badRequest('Aviso demasiado grande.');
    let event;
    try { event = JSON.parse(raw); } catch { throw badRequest('Aviso no válido.'); }
    if (!(await verifyWebhook(env, request, raw))) throw forbidden('Firma de PayPal no válida.');
    await checkout.handlePaypalEvent(env, event);
    return json({ ok: true });
}
