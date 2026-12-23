// Inicio rápido con Google, Microsoft o Apple: qué cuenta de Solara se abre o se crea.
//   1. La cuenta de ese servicio ya está unida a una de Solara → se entra a esa.
//   2. Hay una cuenta de Solara con el mismo correo → se une solo si el servicio confirma que el correo
//      es de la persona (si no, alguien podría entrar a una cuenta ajena con un correo sin verificar). Si en
//      Solara ese correo nunca se había confirmado, otra persona pudo registrarlo antes: se cierra todo acceso
//      anterior (contraseña, sesiones, enlaces) y queda solo el del servicio.
//   3. No hay cuenta → se crea, sin contraseña. Lo que falte (apellidos, país, edad, condiciones) se
//      pide después en «Completa tus datos» (ver missingDetails en AccountService.js).
// El protocolo con cada servicio está en lib/oauth.js.
import { newId, randomToken, sha256 } from '../lib/crypto.js';
import { PROVIDERS, configuredProviders, authorizeUrl, exchangeCode, readClaims, QuickSignInError } from '../lib/oauth.js';
import { User } from '../models/User.js';
import { Identity, OAuthState } from '../models/Identity.js';
import { linkReferrer } from './RewardService.js';
import { takeOverStatements } from './UserService.js';
import { splitName } from '../requests/people.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';

export const STATE_MINUTES = 10;

export const redirectUri = (origin, provider) => `${origin}/api/auth/oauth/${provider}/callback`;

export async function startQuickSignIn(env, origin, { provider, returnTo, ref, language }) {
    if (!configuredProviders(env).includes(provider)) throw new QuickSignInError('unavailable', `El inicio con ${PROVIDERS[provider].name} todavía no está activo.`);
    const state = randomToken(32);
    const nonce = randomToken(16);
    const verifier = randomToken(48);
    await OAuthState.create(env.DB, {
        stateHash: await sha256(state), provider, verifier, nonce, returnTo, ref, language,
        expiresAt: new Date(Date.now() + STATE_MINUTES * 60e3).toISOString()
    });
    return { state, url: await authorizeUrl(provider, env, { redirectUri: redirectUri(origin, provider), state, nonce, verifier }) };
}

// `cookieState` es el «state» que guardó este navegador al empezar: así nadie puede terminar el
// inicio por otra persona. `appleUser` es el nombre que Apple manda solo la primera vez.
export async function finishQuickSignIn(env, origin, provider, { code, state, cookieState, appleUser }, fetcher) {
    if (!state || !cookieState || state !== cookieState) throw new QuickSignInError('expired', 'El inicio de sesión venció o empezó en otra ventana. Vuelve a intentarlo.');
    const saved = await OAuthState.take(env.DB, await sha256(state));
    if (!saved || saved.provider !== provider || saved.expires_at < new Date().toISOString()) throw new QuickSignInError('expired', 'El inicio de sesión venció. Vuelve a intentarlo.');
    if (!code) throw new QuickSignInError('code_rejected', `${PROVIDERS[provider].name} no confirmó el inicio de sesión.`);
    const claims = readClaims(provider, env, await exchangeCode(provider, env, { code, redirectUri: redirectUri(origin, provider), verifier: saved.verifier }, fetcher), { nonce: saved.nonce });
    const { user, passwordRemoved = false, invitationRejected = false } = await accountFor(env, provider, claims, { appleUser, ref: saved.ref, language: saved.language });
    return { user, returnTo: saved.return_to, passwordRemoved, invitationRejected };
}

function namesFrom(claims, appleUser) {
    let first = claims.firstName;
    let last = claims.lastName;
    if (!first && appleUser) {
        try {
            const name = JSON.parse(appleUser)?.name ?? {};
            first = typeof name.firstName === 'string' ? name.firstName.trim() : '';
            last = typeof name.lastName === 'string' ? name.lastName.trim() : '';
        } catch { /* Apple no mandó el nombre: se pide después */ }
    }
    if (!first && claims.name) ({ first, last } = splitName(claims.name));
    const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
    return { first: clean(first, 60), last: clean(last, 80) };
}

async function accountFor(env, provider, claims, { appleUser, ref, language }) {
    const name = PROVIDERS[provider].name;
    const disabled = () => new QuickSignInError('disabled', 'Esta cuenta está desactivada. Escríbenos si crees que es un error.');
    const linked = await Identity.find(env.DB, provider, claims.subject);
    if (linked) {
        const user = await User.find(env.DB, linked.user_id);
        if (!user || user.status !== 'active') throw disabled();
        await Identity.touch(env.DB, provider, claims.subject, claims.email);
        return { user };
    }
    if (!claims.email) throw new QuickSignInError('no_email', `${name} no compartió tu correo. Permite compartirlo o crea la cuenta con tu correo y una contraseña.`);
    const existing = await User.findByEmail(env.DB, claims.email);
    if (existing) {
        if (!claims.emailVerified) throw new QuickSignInError('email_unverified', `Ya hay una cuenta con ese correo, pero ${name} no confirmó que el correo es tuyo. Inicia sesión con tu contraseña.`);
        if (existing.status !== 'active') throw disabled();
        await env.DB.batch([
            ...(existing.email_verified ? [] : takeOverStatements(env, existing.id)),
            Identity.createStatement(env.DB, { provider, subject: claims.subject, userId: existing.id, email: claims.email }),
            User.markEmailVerifiedStatement(env.DB, existing.id)
        ]);
        return { user: await User.find(env.DB, existing.id), passwordRemoved: !existing.email_verified && !existing.password_hash.startsWith('disabled$') };
    }
    const { first, last } = namesFrom(claims, appleUser);
    const id = newId();
    // Sin contraseña: si un día la quiere, la elige con «¿Olvidaste tu contraseña?».
    await env.DB.batch([
        User.createStatement(env.DB, { id, email: claims.email, password_hash: `disabled$${randomToken(16)}`, first_name: first, last_name: last, language, email_verified: claims.emailVerified }),
        Identity.createStatement(env.DB, { provider, subject: claims.subject, userId: id, email: claims.email }),
        ...notice(env, { key: `welcome:${id}`, user: id, ...say.welcome() })
    ]);
    if (ref) await linkReferrer(env, id, ref);
    const user = await User.find(env.DB, id);
    return { user, invitationRejected: Boolean(ref) && !user.referred_by };
}
