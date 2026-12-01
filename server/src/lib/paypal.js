// Integración con PayPal (Orders v2). El total lo calcula el servidor; el navegador solo aprueba.
// Credenciales como secretos: PAYPAL_CLIENT_ID, PAYPAL_SECRET y PAYPAL_WEBHOOK_ID. PAYPAL_ENV = sandbox | live.
import { HttpError } from './http.js';

export const paypalEnabled = (env) => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET);
const base = (env) => (env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

async function accessToken(env) {
    const response = await fetch(`${base(env)}/v1/oauth2/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials'
    });
    if (!response.ok) throw new HttpError(502, 'paypal_error', 'No se pudo conectar con PayPal.');
    return (await response.json()).access_token;
}

async function call(env, path, { method = 'POST', body, requestId } = {}) {
    const token = await accessToken(env);
    const response = await fetch(`${base(env)}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            ...(requestId ? { 'PayPal-Request-Id': requestId } : {})
        },
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        console.error('PayPal respondió con error', response.status, JSON.stringify(data).slice(0, 1000));
        throw new HttpError(502, 'paypal_error', 'PayPal no pudo procesar la operación.');
    }
    return data;
}

const amount = (cents, currency) => ({ currency_code: currency, value: (cents / 100).toFixed(2) });

export function createPaypalOrder(env, order, items) {
    return call(env, '/v2/checkout/orders', {
        requestId: `create-${order.id}`,
        body: {
            intent: 'CAPTURE',
            purchase_units: [{
                reference_id: order.id,
                custom_id: order.id,
                description: 'Solara Field School',
                amount: {
                    ...amount(order.total_cents, order.currency),
                    breakdown: {
                        item_total: amount(order.subtotal_cents, order.currency),
                        ...(order.discount_cents ? { discount: amount(order.discount_cents, order.currency) } : {})
                    }
                },
                items: items.map((item) => ({ name: item.title.slice(0, 120), quantity: '1', category: 'DIGITAL_GOODS', unit_amount: amount(item.price_cents, order.currency) }))
            }],
            application_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', brand_name: 'Solara Field School' }
        }
    });
}

export const capturePaypalOrder = (env, paypalOrderId) => call(env, `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, { requestId: `capture-${paypalOrderId}`, body: {} });

export const refundPaypalCapture = (env, captureId, cents, currency) => call(env, `/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, {
    requestId: `refund-${captureId}`,
    body: { amount: amount(cents, currency) }
});

// Verifica la firma de un webhook con la API de PayPal.
export async function verifyWebhook(env, request, body) {
    if (!env.PAYPAL_WEBHOOK_ID) return false;
    const headers = request.headers;
    const result = await call(env, '/v1/notifications/verify-webhook-signature', {
        body: {
            auth_algo: headers.get('PAYPAL-AUTH-ALGO'),
            cert_url: headers.get('PAYPAL-CERT-URL'),
            transmission_id: headers.get('PAYPAL-TRANSMISSION-ID'),
            transmission_sig: headers.get('PAYPAL-TRANSMISSION-SIG'),
            transmission_time: headers.get('PAYPAL-TRANSMISSION-TIME'),
            webhook_id: env.PAYPAL_WEBHOOK_ID,
            webhook_event: body
        }
    });
    return result.verification_status === 'SUCCESS';
}
