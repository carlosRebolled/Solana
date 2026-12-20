// Cuenta propia: registro, acceso, salida, datos de la persona y el estado de su campus.
import { json, readJson, clientIp } from '../lib/http.js';
import { createSession, destroySession, currentUser, requireUser, sessionCookie } from '../lib/auth.js';
import { User } from '../models/User.js';
import * as accounts from '../services/AccountService.js';
import { registerRequest, loginRequest, changePasswordRequest, resetPasswordRequest, forgotPasswordRequest } from '../requests/people.js';
import { stateKey, stateValueRequest, reviewRequest, MAX_STATE_BYTES } from '../requests/site.js';
import { reviewCourse } from '../services/RewardService.js';

const withCookie = (cookie) => ({ 'Set-Cookie': cookie });

export async function register(request, env) {
    const data = registerRequest(await readJson(request));
    const user = await accounts.register(env, clientIp(request), data);
    const cookie = await createSession(env, request, user.id);
    return json({ user: User.toPublic(user) }, { status: 201, headers: withCookie(cookie) });
}

export async function login(request, env) {
    const user = await accounts.login(env, clientIp(request), loginRequest(await readJson(request)));
    const cookie = await createSession(env, request, user.id);
    return json({ user: User.toPublic(user) }, { headers: withCookie(cookie) });
}

export async function logout(request, env) {
    return json({ ok: true }, { headers: withCookie(await destroySession(env, request)) });
}

// Sin sesión responde { user: null } (no es un error: el sitio lo usa para saber si hay cuenta).
export async function me(request, env) {
    const user = await currentUser(env, request);
    if (!user) return json({ user: null });
    return json(await accounts.profile(env, user));
}

export async function putState(request, env, { key }) {
    const user = await requireUser(env, request);
    stateKey(key);
    const value = stateValueRequest(await readJson(request, MAX_STATE_BYTES + 1024));
    const earned = await accounts.saveState(env, user, key, value);
    return json({ ok: true, earned });
}

// Opinión de un curso terminado (da créditos una vez por curso).
export async function review(request, env) {
    const user = await requireUser(env, request);
    return json(await reviewCourse(env, user, reviewRequest(await readJson(request))), { status: 201 });
}

// Cierra la sesión en todos los dispositivos y abre una nueva en este.
export async function changePassword(request, env) {
    const user = await requireUser(env, request);
    await accounts.changePassword(env, user, changePasswordRequest(await readJson(request)));
    return json({ ok: true }, { headers: withCookie(await createSession(env, request, user.id)) });
}

export async function forgotPassword(request, env) {
    const email = forgotPasswordRequest(await readJson(request));
    await accounts.requestPasswordReset(env, new URL(request.url).origin, clientIp(request), email);
    return json({ ok: true, message: 'Si el correo tiene una cuenta, te enviamos un enlace para elegir una contraseña nueva. Vence en 1 hora.' });
}

export async function resetPassword(request, env) {
    await accounts.resetPassword(env, resetPasswordRequest(await readJson(request)));
    return json({ ok: true }, { headers: withCookie(sessionCookie(request, '', 0)) });
}
