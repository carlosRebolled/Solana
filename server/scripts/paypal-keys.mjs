// Conecta PayPal cuando exista la cuenta oficial: sin copiar claves a mano ni tocar el código.
//   npm.cmd run server:paypal-keys               → claves de prueba (Sandbox) en server/.dev.vars, para tu computadora
//   npm.cmd run server:paypal-keys -- --remote   → claves reales (Live) como secretos en Cloudflare, para el sitio publicado
// Pregunta el Client ID y el Secret de la app (developer.paypal.com → Apps & Credentials); el Secret no se ve al
// escribirlo. Comprueba con PayPal que sirven, registra el aviso automático (webhook) del sitio y guarda todo.
// Mientras no se corra, los pagos siguen apagados y el sitio dice que abren pronto.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { ask, saveKeys } from './oauth-keys.mjs';

const HOSTS = { live: 'https://api-m.paypal.com', sandbox: 'https://api-m.sandbox.paypal.com' };
export const WEBHOOK_URL = 'https://solarafieldschool.com/api/paypal/webhook';
// Lo que el servidor sabe atender (services/CheckoutService.js → handlePaypalEvent).
export const WEBHOOK_EVENTS = [
    'PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.PENDING', 'PAYMENT.CAPTURE.DENIED', 'PAYMENT.CAPTURE.DECLINED',
    'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED', 'CUSTOMER.DISPUTE.CREATED', 'CUSTOMER.DISPUTE.RESOLVED'
];

// Pide un permiso a PayPal con las claves: si lo da, son válidas, y según dónde lo dio son reales o de prueba.
export async function checkKeys({ clientId, secret }) {
    for (const [env, host] of Object.entries(HOSTS)) {
        const response = await fetch(`${host}/v1/oauth2/token`, {
            method: 'POST',
            headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'grant_type=client_credentials'
        }).catch(() => { throw new Error('No se pudo conectar con PayPal. Revisa tu internet y vuelve a intentarlo; no se guardó nada.'); });
        if (response.ok) return { env, token: (await response.json()).access_token };
        if (response.status !== 401) throw new Error(`PayPal respondió con un error (${response.status}). Inténtalo más tarde; no se guardó nada.`);
    }
    throw new Error('PayPal no reconoce esas claves. Cópialas de nuevo desde developer.paypal.com → Apps & Credentials; no se guardó nada.');
}

// Las de prueba no cobran dinero de verdad: en el sitio publicado, cualquiera se llevaría los cursos sin pagar.
// Las reales cobran: en tu computadora, una prueba sería un cobro de verdad.
export function wrongPlace(env, remote) {
    if (remote && env === 'sandbox') return 'Esas claves son de prueba (Sandbox). El sitio publicado necesita las reales: en developer.paypal.com cambia a «Live» y copia las de ahí. No se guardó nada.';
    if (!remote && env === 'live') return 'Esas claves son reales (Live) y en tu computadora harían cobros de verdad. Para probar aquí usa las de «Sandbox»; para el sitio publicado agrega --remote. No se guardó nada.';
    return null;
}

// Deja un solo aviso para la dirección del sitio, con todos los eventos que atiende. Devuelve su id.
export async function ensureWebhook({ env, token }, url = WEBHOOK_URL) {
    const call = async (method, path, body) => {
        const response = await fetch(`${HOSTS[env]}/v1/notifications/webhooks${path}`, {
            method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(`${data.name ?? response.status} ${data.message ?? ''}`.trim());
        return data;
    };
    const names = (list) => list.map((name) => ({ name }));
    const existing = (await call('GET', '')).webhooks?.find((webhook) => webhook.url === url);
    if (!existing) return (await call('POST', '', { url, event_types: names(WEBHOOK_EVENTS) })).id;
    const current = (existing.event_types ?? []).map((type) => type.name);
    // «*» = todos los eventos.
    if (!current.includes('*') && WEBHOOK_EVENTS.some((name) => !current.includes(name))) {
        await call('PATCH', `/${encodeURIComponent(existing.id)}`, [{ op: 'replace', path: '/event_types', value: names([...new Set([...current, ...WEBHOOK_EVENTS])]) }]);
    }
    return existing.id;
}

// Cambia PAYPAL_ENV en el texto de wrangler.jsonc, sin tocar lo demás ni sus comentarios.
export function setPaypalEnv(text, env) {
    const pattern = /("PAYPAL_ENV"\s*:\s*)"[^"]*"/;
    if (!pattern.test(text)) throw new Error('No se encontró PAYPAL_ENV en server/wrangler.jsonc.');
    return text.replace(pattern, `$1"${env}"`);
}

const MANUAL_WEBHOOK = `En developer.paypal.com → tu app → Webhooks → Add Webhook:
  Dirección: ${WEBHOOK_URL}
  Eventos: ${WEBHOOK_EVENTS.join(', ')}
Copia el «Webhook ID» y cárgalo con: npx.cmd wrangler secret put PAYPAL_WEBHOOK_ID --config server/wrangler.jsonc`;

async function main() {
    const remote = process.argv.includes('--remote');
    console.log(remote ? 'Claves reales (Live) para el sitio publicado.' : 'Claves de prueba (Sandbox) para tu computadora.');
    const clientId = await ask('Client ID de PayPal: ');
    const secret = await ask('Secret (no se ve al escribirlo): ', true);
    if (!clientId || !secret) throw new Error('Faltan el Client ID o el Secret; no se guardó nada.');

    const account = await checkKeys({ clientId, secret });
    const problem = wrongPlace(account.env, remote);
    if (problem) throw new Error(problem);
    const keys = { PAYPAL_CLIENT_ID: clientId, PAYPAL_SECRET: secret };
    if (!remote) {
        await saveKeys({ ...keys, PAYPAL_ENV: account.env }, false);
        return;
    }

    // Sin el aviso, un cobro que PayPal deja en revisión o un reembolso hecho en PayPal no llegarían al sitio.
    const webhook = await ensureWebhook(account).catch((error) => {
        console.error(`PayPal no dejó registrar el aviso automático (${error.message}).\n${MANUAL_WEBHOOK}`);
        return null;
    });
    await saveKeys(webhook ? { ...keys, PAYPAL_WEBHOOK_ID: webhook } : keys, true);
    const config = join(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.jsonc');
    writeFileSync(config, setPaypalEnv(readFileSync(config, 'utf8'), account.env));
    console.log('server/wrangler.jsonc quedó con PAYPAL_ENV en "live". Los pagos se encienden al publicar: npm.cmd run server:deploy');
    console.log('Después compra un curso de verdad y reembólsalo desde el panel para comprobar todo el recorrido.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
