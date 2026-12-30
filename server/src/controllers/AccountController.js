// Cuenta propia: registro, acceso, salida, datos de la persona y el estado de su campus.
import { json, readJson, clientNetwork } from '../lib/http.js';
import { createSession, destroySession, currentUser, requireUser, sessionCookie } from '../lib/auth.js';
import * as accounts from '../services/AccountService.js';
import { registerRequest, loginRequest, changePasswordRequest, resetPasswordRequest, forgotPasswordRequest, detailsRequest } from '../requests/people.js';
import { stateKey, stateRequest, reviewRequest, MAX_STATE_BODY } from '../requests/site.js';
import { reviewCourse } from '../services/RewardService.js';
import { certificatesFor } from '../services/CertificateService.js';
import { completionFor, saveSurvey } from '../services/CompletionService.js';
import { redeemScholarship as redeemScholarshipService } from '../services/AgreementService.js';
import { scholarshipRequest } from '../requests/sales.js';
import { listSessions, closeSession, closeOtherSessions } from '../services/SessionService.js';

const withCookie = (cookie) => ({ 'Set-Cookie': cookie });

export async function register(request, env) {
    const data = registerRequest(await readJson(request));
    const user = await accounts.register(env, clientNetwork(request), data);
    const cookie = await createSession(env, request, user.id);
    // Si llegó con un enlace de invitación, dice si el código existía.
    return json({ user: accounts.publicUser(user), ...(data.ref ? { referralApplied: Boolean(user.referred_by) } : {}) }, { status: 201, headers: withCookie(cookie) });
}

export async function login(request, env) {
    const user = await accounts.login(env, clientNetwork(request), loginRequest(await readJson(request)));
    const cookie = await createSession(env, request, user.id);
    return json({ user: accounts.publicUser(user) }, { headers: withCookie(cookie) });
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

// «Completa tus datos»: lo que falta o lo que la persona corrige de su cuenta.
export async function saveDetails(request, env) {
    const user = await requireUser(env, request, { waiting: true });
    const fresh = await accounts.saveDetails(env, user, detailsRequest(await readJson(request), user));
    return json({ user: accounts.publicUser(fresh) });
}

export async function putState(request, env, { key }) {
    const user = await requireUser(env, request);
    stateKey(key);
    const { value, base, lessons } = stateRequest(await readJson(request, MAX_STATE_BODY));
    const saved = await accounts.storeState(env, user, key, value, base, lessons);
    // `value` va solo si quedó distinto de lo enviado (se unió con lo de otro dispositivo).
    return json({ ok: true, earned: saved.earned, ...(saved.value !== value ? { value: saved.value } : {}), ...(saved.notifications ? { notifications: saved.notifications } : {}) });
}

// Certificados de la persona (emite los que falten al terminar un curso).
export async function certificates(request, env) {
    const user = await requireUser(env, request);
    return json({ certificates: await certificatesFor(env, user) });
}

// Lo que pasa al terminar: evaluación final de las rutas, constancias y encuestas.
export async function completion(request, env) {
    return json(await completionFor(env, await requireUser(env, request)));
}
export async function survey(request, env, { course }) {
    const user = await requireUser(env, request);
    await saveSurvey(env, user, course, await readJson(request));
    return json({ ok: true });
}

// Usar una beca de un convenio con el código del colegio.
export async function redeemScholarship(request, env) {
    const user = await requireUser(env, request);
    return json(await redeemScholarshipService(env, user, scholarshipRequest(await readJson(request))), { status: 201 });
}

// Opinión de un curso terminado (da créditos una vez por curso).
export async function review(request, env) {
    const user = await requireUser(env, request);
    return json(await reviewCourse(env, user, reviewRequest(await readJson(request))), { status: 201 });
}

// Cierra la sesión en todos los dispositivos y abre una nueva en este.
export async function changePassword(request, env) {
    const user = await requireUser(env, request, { waiting: true });
    await accounts.changePassword(env, user, changePasswordRequest(await readJson(request)));
    return json({ ok: true }, { headers: withCookie(await createSession(env, request, user.id)) });
}

// Dónde tiene abierta su cuenta. Solo ve y cierra las suyas.
export async function sessions(request, env) {
    const user = await requireUser(env, request);
    return json({ sessions: await listSessions(env, request, user) });
}
export async function destroyOneSession(request, env, { id }) {
    const user = await requireUser(env, request);
    await closeSession(env, request, user, id);
    return json({ ok: true });
}
export async function destroyOtherSessions(request, env) {
    const user = await requireUser(env, request);
    return json({ ok: true, closed: await closeOtherSessions(env, request, user) });
}

export async function forgotPassword(request, env, params, ctx) {
    const email = forgotPasswordRequest(await readJson(request));
    await accounts.requestPasswordReset(env, new URL(request.url).origin, clientNetwork(request), email, ctx && ((work) => { ctx.waitUntil(work); }));
    return json({ ok: true, message: 'Si el correo tiene una cuenta, te enviamos un enlace para elegir una contraseña nueva. Vence en 1 hora.' });
}

export async function resetPassword(request, env) {
    const user = await accounts.resetPassword(env, resetPasswordRequest(await readJson(request)));
    if (user.status !== 'active') return json({ ok: true }, { headers: withCookie(sessionCookie(request, '', 0)) });
    // Entra de una vez en este dispositivo. Así también sale de un bloqueo por contraseñas que probó otra persona.
    return json({ ok: true, user: accounts.publicUser(user) }, { headers: withCookie(await createSession(env, request, user.id)) });
}
