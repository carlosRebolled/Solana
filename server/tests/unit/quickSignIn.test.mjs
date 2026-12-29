// Inicio rápido con Google, Microsoft o Apple y «Completa tus datos». Los servicios se simulan: el
// cambio del código por el id_token responde con un token armado aquí.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, seed } from '../support/fakes.mjs';
import { configuredProviders, authorizeUrl, readClaims, appleClientSecret, decodeJwt, MICROSOFT_CONSUMER_TENANT } from '../../src/lib/oauth.js';
import { startQuickSignIn, finishQuickSignIn } from '../../src/services/QuickSignInService.js';
import { missingDetails, saveDetails, publicUser } from '../../src/services/AccountService.js';
import { detailsRequest, quickStartRequest } from '../../src/requests/people.js';
import { base64url, fromBase64url } from '../../src/lib/crypto.js';
import { TERMS_VERSION } from '../../src/config/legal.js';
import { api } from '../../src/routes.js';

const ORIGIN = 'https://solara.test';
const keys = { GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret', MICROSOFT_CLIENT_ID: 'm-id', MICROSOFT_CLIENT_SECRET: 'm-secret' };
const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
const encode = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));
const idToken = (claims) => `${encode({ alg: 'RS256' })}.${encode(claims)}.firma`;
const now = () => Math.floor(Date.now() / 1000);
const google = (extra = {}) => ({ iss: 'https://accounts.google.com', aud: 'g-id', sub: 'g-123', email: 'Ana@Example.test', email_verified: true, given_name: 'Ana', family_name: 'Mora', iat: now(), exp: now() + 600, ...extra });
const answer = (claims) => async () => ({ ok: true, json: async () => ({ id_token: idToken(claims) }) });

// Empieza un inicio y devuelve el «state» y el «nonce» que el servicio pondría en el id_token.
async function begin(env, provider = 'google', extra = {}) {
    const { state, url } = await startQuickSignIn(env, ORIGIN, { provider, returnTo: './checkout.html', ref: null, language: 'es', ...extra });
    return { state, nonce: new URL(url).searchParams.get('nonce'), url: new URL(url) };
}
async function signIn(env, claims, { provider = 'google', appleUser } = {}) {
    const { state, nonce } = await begin(env, provider);
    return finishQuickSignIn(env, ORIGIN, provider, { code: 'codigo', state, cookieState: state, appleUser }, answer({ ...claims, nonce }));
}

test('solo aparecen los servicios con todas sus claves', () => {
    assert.deepEqual(configuredProviders({}), []);
    assert.deepEqual(configuredProviders({ ...keys, APPLE_CLIENT_ID: 'a', APPLE_TEAM_ID: 't' }), ['google', 'microsoft'], 'a Apple le faltan la llave y su número');
    assert.deepEqual(configuredProviders({ GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: ' ' }), []);
});

test('la dirección de cada servicio lleva state, nonce y, en Google y Microsoft, PKCE', async () => {
    const env = { ...keys, APPLE_CLIENT_ID: 'com.solara.web' };
    const g = new URL(await authorizeUrl('google', env, { redirectUri: `${ORIGIN}/cb`, state: 's', nonce: 'n', verifier: 'v'.repeat(43) }));
    assert.equal(g.origin, 'https://accounts.google.com');
    assert.deepEqual(['client_id', 'state', 'nonce', 'code_challenge_method', 'scope'].map((key) => g.searchParams.get(key)), ['g-id', 's', 'n', 'S256', 'openid email profile']);
    const a = new URL(await authorizeUrl('apple', env, { redirectUri: `${ORIGIN}/cb`, state: 's', nonce: 'n', verifier: 'v' }));
    assert.equal(a.searchParams.get('response_mode'), 'form_post');
    assert.equal(a.searchParams.get('code_challenge'), null);
});

test('id_token: se revisan emisor, destinatario, vencimiento y nonce', () => {
    const ok = readClaims('google', keys, google({ nonce: 'n' }), { nonce: 'n' });
    assert.deepEqual([ok.subject, ok.email, ok.emailVerified, ok.firstName, ok.lastName], ['g-123', 'ana@example.test', true, 'Ana', 'Mora']);
    for (const bad of [{ aud: 'otro' }, { iss: 'https://malo.test' }, { exp: now() - 3600 }, { nonce: 'otro' }, { sub: '' }]) {
        assert.throws(() => readClaims('google', keys, google({ nonce: 'n', ...bad }), { nonce: 'n' }), /no son válidos/, JSON.stringify(bad));
    }
    assert.equal(readClaims('google', keys, google({ nonce: 'n', email_verified: false }), { nonce: 'n' }).emailVerified, false);
});

test('Microsoft: el correo de cuentas personales vale; el de empresa sin verificar, no', () => {
    const base = (tid, extra = {}) => ({ iss: `https://login.microsoftonline.com/${tid}/v2.0`, tid, aud: 'm-id', sub: 'm-1', name: 'Luis Vargas', iat: now(), exp: now() + 600, nonce: 'n', ...extra });
    const personal = readClaims('microsoft', keys, base(MICROSOFT_CONSUMER_TENANT, { email: 'luis@outlook.test' }), { nonce: 'n' });
    assert.equal(personal.emailVerified, true);
    const work = readClaims('microsoft', keys, base('11111111-2222-3333-4444-555555555555', { preferred_username: 'Luis@Empresa.test' }), { nonce: 'n' });
    assert.deepEqual([work.email, work.emailVerified], ['luis@empresa.test', false]);
    assert.throws(() => readClaims('microsoft', keys, base('abc', { iss: 'https://login.microsoftonline.com/otro/v2.0' }), { nonce: 'n' }), /iss/);
});

test('Apple: la clave del cliente es un JWT ES256 firmado con la llave .p8', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pkcs8 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))));
    const pem = `-----BEGIN PRIVATE KEY-----\\n${pkcs8.match(/.{1,64}/g).join('\\n')}\\n-----END PRIVATE KEY-----`;
    const env = { APPLE_CLIENT_ID: 'com.solara.web', APPLE_TEAM_ID: 'TEAM123', APPLE_KEY_ID: 'KEY456', APPLE_PRIVATE_KEY: pem };
    const token = await appleClientSecret(env);
    const [header, payload, signature] = token.split('.');
    assert.deepEqual(JSON.parse(new TextDecoder().decode(fromBase64url(header))), { alg: 'ES256', kid: 'KEY456' });
    const claims = decodeJwt(token);
    assert.deepEqual([claims.iss, claims.sub, claims.aud, claims.exp - claims.iat], ['TEAM123', 'com.solara.web', 'https://appleid.apple.com', 300]);
    assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, fromBase64url(signature), new TextEncoder().encode(`${header}.${payload}`)), true);
});

test('primera vez: crea la cuenta sin contraseña y pide después los datos que faltan', async () => {
    const env = createEnv(keys);
    const { user, returnTo } = await signIn(env, google());
    assert.equal(returnTo, './checkout.html');
    assert.deepEqual([user.email, user.full_name, user.email_verified, user.password_hash.startsWith('disabled$')], ['ana@example.test', 'Ana Mora', 1, true]);
    assert.deepEqual(missingDetails(user), ['country', 'adult', 'terms']);
    assert.ok(await one(env, "SELECT 1 FROM user_identities WHERE provider = 'google' AND subject = 'g-123' AND user_id = ?", user.id));
    // La segunda vez entra a la misma cuenta, aunque cambie el correo en Google.
    const again = await signIn(env, google({ email: 'nuevo@example.test' }));
    assert.equal(again.user.id, user.id);
});

test('un código de invitación que no vale se avisa al crear la cuenta; uno que vale no estorba', async () => {
    const env = createEnv(keys);
    await seed(env, { users: [{ id: 'beto' }] });
    await env.DB.prepare("UPDATE users SET referral_code = 'BETO2345' WHERE id = 'beto'").run();
    const realFetch = globalThis.fetch;
    try {
        for (const [ref, notice] of [['NOEXISTE', 'notice=referral&'], ['BETO2345', ''], [null, '']]) {
            const { state, nonce } = await begin(env, 'google', { ref });
            const claims = google({ sub: `g-${ref}`, email: `${ref ?? 'sin'}@example.test`.toLowerCase(), nonce });
            globalThis.fetch = answer(claims);
            const back = await route(env, 'GET', `/api/auth/oauth/google/callback?code=c&state=${encodeURIComponent(state)}`, { cookie: `__Host-solara_oauth=${state}` });
            assert.equal(new URL(back.headers.get('Location'), ORIGIN).href, `${ORIGIN}/login.html?${notice}next=.%2Fcheckout.html#complete-profile`, String(ref));
        }
    } finally { globalThis.fetch = realFetch; }
    assert.equal((await one(env, "SELECT referred_by FROM users WHERE email = 'beto2345@example.test'")).referred_by, 'beto');
});

test('el «state» sirve una vez, en este navegador y por 10 minutos', async () => {
    const env = createEnv(keys);
    const { state, nonce } = await begin(env);
    const fetcher = answer({ ...google(), nonce });
    await assert.rejects(finishQuickSignIn(env, ORIGIN, 'google', { code: 'c', state, cookieState: 'otro' }, fetcher), { reason: 'expired' });
    await finishQuickSignIn(env, ORIGIN, 'google', { code: 'c', state, cookieState: state }, fetcher);
    await assert.rejects(finishQuickSignIn(env, ORIGIN, 'google', { code: 'c', state, cookieState: state }, fetcher), { reason: 'expired' }, 'no se puede usar dos veces');
    const late = await begin(env);
    await env.DB.prepare("UPDATE oauth_states SET expires_at = '2000-01-01T00:00:00Z'").run();
    await assert.rejects(finishQuickSignIn(env, ORIGIN, 'google', { code: 'c', state: late.state, cookieState: late.state }, answer({ ...google(), nonce: late.nonce })), { reason: 'expired' });
    await assert.rejects(startQuickSignIn(createEnv(), ORIGIN, { provider: 'google', returnTo: './campus.html', language: 'es' }), { reason: 'unavailable' });
});

test('mismo correo que una cuenta existente: se une solo si el servicio verificó el correo', async () => {
    const env = createEnv(keys);
    await seed(env, { users: [{ id: 'ana', email: 'ana@example.test', name: 'Ana Mora' }, { id: 'luis', email: 'luis@empresa.test', name: 'Luis', status: 'disabled' }] });
    const linked = await signIn(env, google());
    assert.equal(linked.user.id, 'ana');
    assert.equal(linked.user.email_verified, 1);
    await assert.rejects(signIn(env, google({ sub: 'g-2', email: 'ana@example.test', email_verified: false })), { reason: 'email_unverified' });
    await assert.rejects(signIn(env, google({ sub: 'g-3', email: 'luis@empresa.test' })), { reason: 'disabled' });
    await assert.rejects(signIn(env, google({ sub: 'g-4', email: undefined })), { reason: 'no_email' });
});

test('Apple manda el nombre solo la primera vez, en el formulario de regreso', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pkcs8 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))));
    const env = createEnv({ APPLE_CLIENT_ID: 'com.solara.web', APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_PRIVATE_KEY: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----` });
    const { state, nonce } = await begin(env, 'apple');
    const claims = { iss: 'https://appleid.apple.com', aud: 'com.solara.web', sub: 'apple-1', email: 'x@privaterelay.appleid.test', email_verified: 'true', iat: now(), exp: now() + 600, nonce };
    let sent;
    const fetcher = async (url, init) => { sent = new URLSearchParams(init.body); return answer(claims)(); };
    const { user } = await finishQuickSignIn(env, ORIGIN, 'apple', { code: 'c', state, cookieState: state, appleUser: JSON.stringify({ name: { firstName: 'Sofía', lastName: 'Rojas' } }) }, fetcher);
    assert.deepEqual([user.first_name, user.last_name, user.email_verified], ['Sofía', 'Rojas', 1]);
    assert.equal(decodeJwt(sent.get('client_secret')).sub, 'com.solara.web', 'Apple recibe la clave firmada');
    assert.equal(sent.get('code_verifier'), null);
});

test('«Completa tus datos»: pide nombre, apellidos, país, edad y condiciones si faltan', async () => {
    const env = createEnv(keys);
    const { user } = await signIn(env, google({ given_name: undefined, family_name: undefined, name: undefined }));
    assert.equal(user.full_name, 'ana', 'sin nombre, se usa la parte del correo mientras tanto');
    assert.deepEqual(missingDetails(user), ['name', 'country', 'adult', 'terms']);
    const body = { firstName: 'Ana', lastName: 'Mora', country: 'cr', phone: '+506 8888 8888' };
    assert.throws(() => detailsRequest(body, user), /mayor de 18/);
    assert.throws(() => detailsRequest({ ...body, adult: true }, user), /condiciones/);
    assert.throws(() => detailsRequest({ ...body, adult: true, acceptTerms: true, country: '' }, user), /país/);
    const saved = await saveDetails(env, user, detailsRequest({ ...body, adult: true, acceptTerms: true, marketing: true }, user));
    assert.deepEqual(missingDetails(saved), []);
    assert.deepEqual([saved.full_name, saved.country, saved.phone, saved.terms_version, saved.marketing_opt_in], ['Ana Mora', 'CR', '+506 8888 8888', TERMS_VERSION, 1]);
    assert.ok(saved.adult_confirmed_at && saved.terms_accepted_at);
    // Después solo corrige datos: no vuelve a pedir edad ni condiciones, y la fecha de la edad no cambia.
    const again = await saveDetails(env, saved, detailsRequest({ ...body, country: 'MX' }, saved));
    assert.deepEqual([again.country, again.adult_confirmed_at, again.marketing_opt_in], ['MX', saved.adult_confirmed_at, 1]);
    assert.deepEqual(publicUser(again).missing, []);
    assert.deepEqual(missingDetails({ ...user, role: 'editor' }), [], 'el equipo no pasa por este paso');
});

test('el inicio rápido solo vuelve a páginas de este sitio', () => {
    const url = (query) => new URL(`${ORIGIN}/api/auth/oauth/google?${query}`);
    assert.equal(quickStartRequest('google', url('next=./checkout.html?course=campo')).returnTo, './checkout.html?course=campo');
    assert.equal(quickStartRequest('google', url('next=https://malo.test')).returnTo, './campus.html');
    assert.equal(quickStartRequest('google', url('ref=<x>')).ref, null);
    assert.throws(() => quickStartRequest('facebook', url('')), /no está disponible/);
});

// ---------- Rutas completas (redirecciones y cookies) ----------

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

async function route(env, method, path, { cookie, body } = {}) {
    const request = new Request(`${ORIGIN}${path}`, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body, redirect: 'manual' });
    const found = api.match(method, new URL(request.url).pathname);
    return found.handler(request, env, found.params);
}

test('rutas: de Google al campus con sesión, o a «Completa tus datos» si falta algo', async () => {
    const env = createEnv(keys);
    const started = await route(env, 'GET', '/api/auth/oauth/google?next=./campus.html&lang=es');
    assert.equal(started.status, 302);
    const target = new URL(started.headers.get('Location'));
    assert.equal(target.origin, 'https://accounts.google.com');
    assert.equal(target.searchParams.get('redirect_uri'), `${ORIGIN}/api/auth/oauth/google/callback`);
    const stateCookie = started.headers.get('Set-Cookie');
    assert.match(stateCookie, /^__Host-solara_oauth=[^;]+; Path=\/; HttpOnly; Max-Age=600; SameSite=Lax; Secure$/);
    const state = target.searchParams.get('state');
    globalThis.fetch = answer({ ...google(), nonce: target.searchParams.get('nonce') });
    const back = await route(env, 'GET', `/api/auth/oauth/google/callback?code=c&state=${encodeURIComponent(state)}`, { cookie: stateCookie.split(';')[0] });
    assert.equal(back.status, 302);
    assert.equal(back.headers.get('Location'), `${ORIGIN}/login.html?next=.%2Fcampus.html#complete-profile`);
    const cookies = back.headers.getSetCookie();
    assert.ok(cookies.some((cookie) => cookie.startsWith('__Host-solara_session=') && !cookie.includes('Max-Age=0')));
    assert.ok(cookies.some((cookie) => cookie.startsWith('__Host-solara_oauth=;') && cookie.includes('Max-Age=0')), 'la cookie temporal se borra');
});

test('rutas: sin claves, cancelado o con otro navegador vuelve a la página de acceso con el motivo', async () => {
    const off = await route(createEnv(), 'GET', '/api/auth/oauth/apple');
    assert.equal(off.headers.get('Location'), `${ORIGIN}/login.html?error=unavailable`);
    const env = createEnv(keys);
    const cancelled = await route(env, 'GET', '/api/auth/oauth/google/callback?error=access_denied&state=x');
    assert.equal(cancelled.headers.get('Location'), `${ORIGIN}/login.html?error=cancelled`);
    const foreign = await route(env, 'GET', '/api/auth/oauth/google/callback?code=c&state=robado');
    assert.equal(foreign.headers.get('Location'), `${ORIGIN}/login.html?error=expired`);
    // Apple vuelve con un formulario (POST) desde su sitio.
    const apple = await route(createEnv(), 'POST', '/api/auth/oauth/apple/callback', { body: 'state=x&code=c' });
    assert.equal(apple.headers.get('Location'), `${ORIGIN}/login.html?error=expired`);
    const unknown = await route(env, 'GET', '/api/auth/oauth/facebook');
    assert.equal(unknown.headers.get('Location'), `${ORIGIN}/login.html?error=unavailable`);
});
