// Correo saliente. Sale siempre desde MAIL_FROM (info@solarafieldschool.com) por uno de dos caminos,
// elegido con MAIL_PROVIDER en wrangler.jsonc:
//   google     → Gmail de Google Workspace con una cuenta de servicio que solo puede ENVIAR como
//                MAIL_FROM (permiso gmail.send). Su clave JSON va en el secreto GOOGLE_SERVICE_ACCOUNT.
//   cloudflare → Cloudflare Email Service (binding `send_email` llamado EMAIL). Sin claves, pero con
//                el plan gratuito de Workers solo llega a direcciones verificadas de la cuenta.
// Ver server/README.md → «Correo saliente».
import { MailLog } from '../models/MailLog.js';

const PROVIDERS = {
    google: { ready: (env) => Boolean(env.GOOGLE_SERVICE_ACCOUNT), send: sendWithGmail },
    cloudflare: { ready: (env) => Boolean(env.EMAIL), send: sendWithCloudflare }
};

const providerName = (env) => (env.MAIL_PROVIDER === 'google' ? 'google' : 'cloudflare');
const providerOf = (env) => PROVIDERS[providerName(env)];

export const mailConfigured = (env) => Boolean(env.MAIL_FROM && providerOf(env).ready(env));

// Límite de envíos en 24 horas que se muestra en el panel. Gmail de Workspace: unos 2,000 por
// cuenta (MAIL_DAILY_LIMIT lo cambia si el plan tiene otro). Cloudflare no tiene uno fijo.
export function mailDailyLimit(env) {
    const custom = Number(env.MAIL_DAILY_LIMIT);
    if (custom > 0) return custom;
    return providerName(env) === 'google' ? 2000 : null;
}

// Devuelve true si el servicio aceptó el correo. Si falla, deja el motivo en los registros del
// Worker y devuelve false: quien llama decide qué hacer (nunca se muestra a la persona).
// Cada intento queda en mail_log (sin destinatario) para el contador del panel.
// `headers`: cabeceras de más (la baja del boletín).
export async function sendMail(env, { to, subject, text, html, headers = {}, kind = 'other' }) {
    let ok = false;
    try {
        await providerOf(env).send(env, { from: env.MAIL_FROM, name: 'Solara Field School', to, subject, text, html, headers });
        ok = true;
    } catch (error) {
        console.error(`[correo] No se pudo enviar «${subject}»: ${error.code ?? error.name} ${error.message}`);
    }
    if (env.DB) {
        try { await MailLog.create(env.DB, { kind, provider: providerName(env), ok }); } catch (error) { console.error(`[correo] No se pudo registrar el envío: ${error.message}`); }
    }
    return ok;
}

// Para el panel: cuántos correos salieron en las últimas 24 horas frente al límite.
export async function mailStatus(env) {
    const since = new Date(Date.now() - 864e5).toISOString();
    const { sent, failed } = await MailLog.countSince(env.DB, since);
    const limit = mailDailyLimit(env);
    return {
        configured: mailConfigured(env),
        provider: providerName(env),
        from: env.MAIL_FROM || null,
        sent,
        failed,
        limit,
        remaining: limit ? Math.max(0, limit - sent) : null
    };
}

async function sendWithCloudflare(env, { from, name, to, subject, text, html, headers = {} }) {
    await env.EMAIL.send({ from: { email: from, name }, to, subject, text, html, ...(Object.keys(headers).length ? { headers } : {}) });
}

// ---- Gmail (Google Workspace) ----

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

const encoder = new TextEncoder();
const base64 = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const base64url = (bytes) => base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = (value) => encoder.encode(value);

function mailError(code, message) {
    return Object.assign(new Error(message), { code });
}

function serviceAccount(env) {
    let account;
    try { account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT); } catch { throw mailError('GOOGLE_KEY_INVALID', 'GOOGLE_SERVICE_ACCOUNT no es un JSON válido.'); }
    if (!account.client_email || !account.private_key) throw mailError('GOOGLE_KEY_INVALID', 'Al JSON de la cuenta de servicio le falta client_email o private_key.');
    return account;
}

async function signingKey(pem) {
    const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
    return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

// El permiso dura una hora; se reutiliza mientras le queden al menos 5 minutos.
let cachedToken = null;

async function accessToken(env) {
    const account = serviceAccount(env);
    const key = `${account.client_email}|${env.MAIL_FROM}`;
    if (cachedToken?.key === key && cachedToken.expires > Date.now() + 300e3) return cachedToken.value;
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
    // `sub` = la persona en cuyo nombre se envía (delegación de todo el dominio en Workspace).
    const claims = base64url(utf8(JSON.stringify({ iss: account.client_email, sub: env.MAIL_FROM, scope: GMAIL_SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })));
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(account.private_key), utf8(`${header}.${claims}`));
    const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${base64url(new Uint8Array(signature))}` })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) throw mailError('GOOGLE_AUTH_FAILED', `Google no dio permiso para enviar (${data.error ?? response.status}: ${data.error_description ?? 'sin detalle'}).`);
    cachedToken = { key, value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return data.access_token;
}

// Texto no ASCII en cabeceras (asunto, nombre): formato =?UTF-8?B?…?=
const header = (value) => (/^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${base64(utf8(value))}?=`);
const wrapped = (value) => base64(utf8(value)).replace(/.{1,76}/g, '$&\r\n');

export function mimeMessage({ from, name, to, subject, text, html, headers = {} }) {
    const boundary = `solara-${crypto.randomUUID()}`;
    const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', wrapped(body)].join('\r\n');
    return [
        `From: ${header(name)} <${from}>`,
        `To: ${to}`,
        `Subject: ${header(subject)}`,
        ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
        'MIME-Version: 1.0',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        '',
        part('text/plain', text),
        part('text/html', html),
        `--${boundary}--`,
        ''
    ].join('\r\n');
}

async function sendWithGmail(env, message) {
    const response = await fetch(SEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await accessToken(env)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: base64url(utf8(mimeMessage(message))) })
    });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw mailError('GMAIL_SEND_FAILED', `Gmail rechazó el correo (${response.status}: ${data.error?.message ?? 'sin detalle'}).`);
    }
}

// Solo para las pruebas: olvida el permiso guardado.
export const resetMailCache = () => { cachedToken = null; };
