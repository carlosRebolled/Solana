// Inicio rápido con Google, Microsoft o Apple (OpenID Connect con «authorization code»).
// Aquí está solo el protocolo: a dónde enviar a la persona, cómo cambiar el código por los datos de su
// cuenta y cómo revisar esos datos. Qué cuenta de Solara se abre o se crea lo decide
// services/QuickSignInService.js.
//
// El id_token llega directo del servicio por HTTPS, a cambio del código y de la clave del cliente, así
// que su firma no hace falta revisarla (OpenID Connect Core 3.1.3.7, punto 6). Sí se revisan quién lo
// emitió, para quién es, que no haya vencido y que traiga el «nonce» de este inicio.
//
// Claves (con `wrangler secret put`; en tu computadora, en server/.dev.vars). Un servicio aparece en el
// sitio solo si tiene todas las suyas:
//   Google:    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
//   Microsoft: MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET
//   Apple:     APPLE_CLIENT_ID (el «Services ID»), APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (archivo .p8)
import { base64url, fromBase64url } from './crypto.js';

// Cuentas personales de Microsoft (Outlook, Hotmail, Live): Microsoft ya verificó su correo.
export const MICROSOFT_CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';

export const PROVIDERS = {
    google: {
        name: 'Google',
        authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
        token: 'https://oauth2.googleapis.com/token',
        scope: 'openid email profile',
        pkce: true,
        secrets: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        clientId: (env) => env.GOOGLE_CLIENT_ID,
        validIssuer: (iss) => iss === 'https://accounts.google.com' || iss === 'accounts.google.com',
        emailVerified: (claims) => claims.email_verified === true || claims.email_verified === 'true'
    },
    microsoft: {
        name: 'Microsoft',
        authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
        token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        scope: 'openid email profile',
        pkce: true,
        secrets: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'],
        clientId: (env) => env.MICROSOFT_CLIENT_ID,
        // Con «common» el emisor lleva el directorio (tid) de la cuenta.
        validIssuer: (iss, claims) => typeof claims.tid === 'string' && iss === `https://login.microsoftonline.com/${claims.tid}/v2.0`,
        // Las cuentas de empresa pueden tener un correo que nadie verificó: solo se confía en el de las
        // cuentas personales o cuando Microsoft lo marca como verificado (xms_edov).
        emailVerified: (claims) => claims.tid === MICROSOFT_CONSUMER_TENANT || claims.xms_edov === true || claims.xms_edov === 1
    },
    apple: {
        name: 'Apple',
        authorize: 'https://appleid.apple.com/auth/authorize',
        token: 'https://appleid.apple.com/auth/token',
        scope: 'name email',
        // Con nombre y correo, Apple responde con un formulario (POST) a la dirección de regreso.
        responseMode: 'form_post',
        pkce: false,
        secrets: ['APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'],
        clientId: (env) => env.APPLE_CLIENT_ID,
        validIssuer: (iss) => iss === 'https://appleid.apple.com',
        emailVerified: (claims) => claims.email_verified === true || claims.email_verified === 'true'
    }
};

export const PROVIDER_IDS = Object.keys(PROVIDERS);

// Error del inicio rápido: `reason` va en la dirección de regreso (?error=) y el sitio lo explica.
export class QuickSignInError extends Error {
    constructor(reason, message = reason) {
        super(message);
        this.reason = reason;
    }
}

export const configuredProviders = (env) => PROVIDER_IDS.filter((id) => PROVIDERS[id].secrets.every((key) => typeof env[key] === 'string' && env[key].trim()));

export async function pkceChallenge(verifier) {
    return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

export async function authorizeUrl(id, env, { redirectUri, state, nonce, verifier }) {
    const provider = PROVIDERS[id];
    const url = new URL(provider.authorize);
    const params = { client_id: provider.clientId(env), redirect_uri: redirectUri, response_type: 'code', scope: provider.scope, state, nonce };
    if (provider.responseMode) params.response_mode = provider.responseMode;
    else params.prompt = 'select_account';
    if (provider.pkce) Object.assign(params, { code_challenge: await pkceChallenge(verifier), code_challenge_method: 'S256' });
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
}

// Lee la parte de datos de un JWT (sin revisar la firma; ver el comentario de arriba).
export function decodeJwt(token) {
    const parts = String(token ?? '').split('.');
    if (parts.length !== 3) throw new QuickSignInError('invalid_token', 'El servicio devolvió datos que no se pueden leer.');
    try {
        return JSON.parse(new TextDecoder().decode(fromBase64url(parts[1])));
    } catch {
        throw new QuickSignInError('invalid_token', 'El servicio devolvió datos que no se pueden leer.');
    }
}

// Revisa los datos del id_token y devuelve lo que Solara usa de la cuenta.
export function readClaims(id, env, claims, { nonce, now = Date.now() }) {
    const provider = PROVIDERS[id];
    const seconds = Math.floor(now / 1000);
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const problems = [
        !provider.validIssuer(claims.iss, claims) && 'iss',
        !audience.includes(provider.clientId(env)) && 'aud',
        !(Number(claims.exp) > seconds - 60) && 'exp',
        Number(claims.iat) > seconds + 300 && 'iat',
        claims.nonce !== nonce && 'nonce',
        !(typeof claims.sub === 'string' && claims.sub) && 'sub'
    ].filter(Boolean);
    if (problems.length) throw new QuickSignInError('invalid_token', `Los datos de ${provider.name} no son válidos (${problems.join(', ')}).`);
    const email = typeof claims.email === 'string' && claims.email.includes('@') ? claims.email.trim().toLowerCase()
        : id === 'microsoft' && typeof claims.preferred_username === 'string' && claims.preferred_username.includes('@') ? claims.preferred_username.trim().toLowerCase() : null;
    return {
        subject: claims.sub,
        email,
        emailVerified: Boolean(email) && provider.emailVerified(claims) && (id !== 'microsoft' || claims.email === undefined || claims.email.trim().toLowerCase() === email),
        firstName: typeof claims.given_name === 'string' ? claims.given_name.trim() : '',
        lastName: typeof claims.family_name === 'string' ? claims.family_name.trim() : '',
        name: typeof claims.name === 'string' ? claims.name.trim() : ''
    };
}

// Clave del cliente de Apple: un JWT firmado (ES256) con la llave .p8, válido 5 minutos.
export async function appleClientSecret(env, now = Date.now()) {
    const pem = String(env.APPLE_PRIVATE_KEY).replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const key = await crypto.subtle.importKey('pkcs8', fromBase64url(pem.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const iat = Math.floor(now / 1000);
    const encode = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));
    const unsigned = `${encode({ alg: 'ES256', kid: env.APPLE_KEY_ID })}.${encode({ iss: env.APPLE_TEAM_ID, iat, exp: iat + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_CLIENT_ID })}`;
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
    return `${unsigned}.${base64url(new Uint8Array(signature))}`;
}

// Cambia el código por el id_token. `fetcher` se reemplaza en las pruebas.
export async function exchangeCode(id, env, { code, redirectUri, verifier }, fetcher = fetch) {
    const provider = PROVIDERS[id];
    const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: provider.clientId(env) });
    if (id === 'google') form.set('client_secret', env.GOOGLE_CLIENT_SECRET);
    if (id === 'microsoft') { form.set('client_secret', env.MICROSOFT_CLIENT_SECRET); form.set('scope', provider.scope); }
    if (id === 'apple') form.set('client_secret', await appleClientSecret(env));
    if (provider.pkce) form.set('code_verifier', verifier);
    let response;
    try {
        response = await fetcher(provider.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: form.toString() });
    } catch {
        throw new QuickSignInError('provider_unreachable', `No se pudo conectar con ${provider.name}.`);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.id_token) {
        // El motivo queda en los registros del servidor; a la persona se le da un mensaje simple.
        console.warn(`[inicio rápido] ${provider.name} no aceptó el código: ${response.status} ${data.error ?? ''}`);
        throw new QuickSignInError('code_rejected', `${provider.name} no confirmó el inicio de sesión.`);
    }
    return decodeJwt(data.id_token);
}
