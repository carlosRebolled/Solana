// Integración con PayPal (Orders v2). El total lo calcula el servidor; el navegador solo aprueba.
// Credenciales como secretos: PAYPAL_CLIENT_ID, PAYPAL_SECRET y PAYPAL_WEBHOOK_ID. PAYPAL_ENV = sandbox | live.
// Se cargan con «npm.cmd run server:paypal-keys»; sin ellas, los pagos quedan apagados.
import { HttpError } from './http.js';
import { environmentOf } from '../config/environment.js';

const live = (env) => env.PAYPAL_ENV === 'live';
const base = (env) => (live(env) ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

export const paypalEnabled = (env) => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET) && (live(env) || environmentOf(env).sandboxPayments);

// Estado para Ajustes → Pagos, con lo que falta para cobrar: 'client', 'secret', 'live' (las claves son de
// prueba) y 'webhook' (el aviso automático; a tu computadora no puede llegar, así que ahí no se pide).
export function paypalStatus(env) {
    const environment = environmentOf(env);
    const missing = [
        !env.PAYPAL_CLIENT_ID && 'client',
        !env.PAYPAL_SECRET && 'secret',
        env.PAYPAL_CLIENT_ID && !live(env) && !environment.sandboxPayments && 'live',
        !env.PAYPAL_WEBHOOK_ID && environment.production && 'webhook'
    ].filter(Boolean);
    return { enabled: paypalEnabled(env), env: live(env) ? 'live' : 'sandbox', webhook: Boolean(env.PAYPAL_WEBHOOK_ID), missing };
}

// Dos fallos distintos: `paypal_error`, PayPal dijo que no (o no se le llegó a pedir nada), y `paypal_unknown`, no
// contestó o no se entiende su respuesta, así que no se sabe si hizo la operación.
const NO_CONNECTION = 'No se pudo conectar con PayPal.';
const request = (url, init, code) => fetch(url, init).catch((error) => {
    console.error('Sin conexión con PayPal', error);
    throw new HttpError(502, code, NO_CONNECTION);
});

async function accessToken(env) {
    const response = await request(`${base(env)}/v1/oauth2/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials'
    }, 'paypal_error');
    if (!response.ok) throw new HttpError(502, 'paypal_error', NO_CONNECTION);
    return (await response.json()).access_token;
}

export const paypalEnvironment = (env) => (live(env) ? 'live' : 'sandbox');
// `empty`: una operación que PayPal confirma sin contenido (204).
export async function call(env, path, { method = 'POST', body, raw, requestId, empty = false } = {}) {
    const token = await accessToken(env);
    const response = await request(`${base(env)}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            ...(requestId ? { 'PayPal-Request-Id': requestId } : {})
        },
        body: raw ?? (body ? JSON.stringify(body) : undefined)
    }, 'paypal_unknown');
    const data = await response.json().catch(() => null);
    if (response.ok && (data || empty)) return data;
    console.error('PayPal respondió con error', response.status, JSON.stringify(data).slice(0, 1000));
    const unknown = response.ok || response.status >= 500;
    const error = new HttpError(502, unknown ? 'paypal_unknown' : 'paypal_error', 'PayPal no pudo procesar la operación.');
    // `answered`: PayPal contestó sobre esta operación. Un 401, un 408 o un 429 rechazan la llamada y no dicen nada de ella.
    const answered = !unknown && ![401, 408, 429].includes(response.status);
    throw Object.assign(error, { paypalStatus: response.status, answered, issue: data?.details?.[0]?.issue });
}

const amount = (cents, currency) => ({ currency_code: currency, value: (cents / 100).toFixed(2) });

// Lo que ya se sabe de quien compra, para que el formulario de la tarjeta llegue con eso escrito. Se puede cambiar ahí. Va
// solo lo que PayPal admite: correo de hasta 254 letras, nombre y apellidos de hasta 140 (con una sola palabra no se sabe
// cuál es cuál, y no se manda) y país de dos letras. China lleva en PayPal otro código (C2), así que tampoco se manda.
const words = (value) => String(value ?? '').replace(/[\p{Cc}\p{Cf}<>]/gu, ' ').trim().split(/\s+/).filter(Boolean);
export function payerOf({ name, firstName, lastName, email, country } = {}) {
    if (!email || email.length > 254) return null;
    const parts = words(name);
    const given = (words(firstName).join(' ') || parts[0] || '').slice(0, 140).trim();
    const surname = (words(firstName).length ? words(lastName) : parts.slice(1)).join(' ').slice(0, 140).trim();
    return {
        email_address: email,
        ...(given && surname ? { name: { given_name: given, surname } } : {}),
        ...(/^[A-Z]{2}$/.test(country ?? '') && country !== 'CN' ? { address: { country_code: country } } : {})
    };
}

export function createPaypalOrder(env, order, items) {
    const create = (payer, requestId) => call(env, '/v2/checkout/orders', {
        requestId,
        body: {
            intent: 'CAPTURE',
            ...(payer ? { payer } : {}),
            purchase_units: [{
                reference_id: order.id,
                custom_id: order.id,
                description: 'Solara',
                amount: {
                    ...amount(order.total_cents, order.currency),
                    breakdown: {
                        item_total: amount(order.subtotal_cents, order.currency),
                        ...(order.discount_cents ? { discount: amount(order.discount_cents, order.currency) } : {})
                    }
                },
                items: items.map((item) => ({ name: item.title.slice(0, 120), quantity: '1', category: 'DIGITAL_GOODS', unit_amount: amount(item.price_cents, order.currency) }))
            }],
            application_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', brand_name: 'Solara' }
        }
    });
    const payer = payerOf(order.buyer);
    // Esos datos son una comodidad: si PayPal no acepta la orden con ellos, se crea sin ellos (con otra clave, porque es otra orden).
    return create(payer, `create-${order.id}`).catch((error) => {
        if (!payer || ![400, 422].includes(error.paypalStatus)) throw error;
        return create(null, `create-${order.id}-sin-datos`);
    });
}

const orderPath = (paypalOrderId) => `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`;

// Cobra la orden aprobada. Si no llega la respuesta se pide otra vez con la misma clave: PayPal contesta lo mismo sin
// cobrar de nuevo. Cada intento de la persona lleva su clave, para que elegir otra tarjeta no repita el rechazo de la
// anterior; aun así no hay dos cobros, porque PayPal cobra cada orden una sola vez.
// Si el segundo intento tampoco dice nada del cobro (por ejemplo, PayPal no dio el permiso para pedirlo),
// sigue sin saberse si el primero cobró. Si dice que ya estaba cobrada, se lee cómo quedó.
export const capturePaypalOrder = (env, paypalOrderId) => {
    const requestId = `capture-${paypalOrderId}-${crypto.randomUUID().slice(0, 8)}`;
    const capture = () => call(env, `${orderPath(paypalOrderId)}/capture`, { requestId, body: {} });
    return capture()
        .catch((error) => { if (error.code !== 'paypal_unknown') throw error; return capture().catch((again) => { throw again.answered ? again : error; }); })
        .catch((error) => {
            if (error.issue !== 'ORDER_ALREADY_CAPTURED') throw error;
            return call(env, orderPath(paypalOrderId), { method: 'GET' }).catch((unread) => { throw Object.assign(unread, { code: 'paypal_unknown' }); });
        });
};

// Cómo quedó una orden. Una que PayPal ya no conoce venció sin cobrarse.
export const findPaypalOrder = (env, paypalOrderId) => call(env, orderPath(paypalOrderId), { method: 'GET' })
    .catch((error) => { if (error.paypalStatus !== 404) throw error; return {}; });

// Sin monto, PayPal devuelve lo que falte: el total o, si ya hubo un reembolso parcial, el resto.
export const refundPaypalCapture = (env, captureId) => call(env, `/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, { requestId: `refund-${captureId}`, body: {} });

// Verifica la firma de un webhook con la API de PayPal. `raw` es el aviso tal como llegó: PayPal pide devolverlo exacto,
// porque leerlo y volver a escribirlo puede cambiarlo (un acento, un número) y la firma ya no coincide.
export async function verifyWebhook(env, request, raw) {
    if (!env.PAYPAL_WEBHOOK_ID) return false;
    const headers = request.headers;
    const fields = JSON.stringify({
        auth_algo: headers.get('PAYPAL-AUTH-ALGO'),
        cert_url: headers.get('PAYPAL-CERT-URL'),
        transmission_id: headers.get('PAYPAL-TRANSMISSION-ID'),
        transmission_sig: headers.get('PAYPAL-TRANSMISSION-SIG'),
        transmission_time: headers.get('PAYPAL-TRANSMISSION-TIME'),
        webhook_id: env.PAYPAL_WEBHOOK_ID
    });
    const result = await call(env, '/v1/notifications/verify-webhook-signature', { raw: `${fields.slice(0, -1)},"webhook_event":${raw}}` });
    return result.verification_status === 'SUCCESS';
}
