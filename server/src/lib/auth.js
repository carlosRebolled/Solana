// Autenticación: sesiones con cookie HttpOnly y límite de intentos fallidos. La cookie lleva un
// token aleatorio; la base guarda solo su hash. Los permisos por rol están en policies/StaffPolicy.js.
import { randomToken, sha256 } from './crypto.js';
import { HttpError, forbidden, unauthorized, tooMany, clientIp } from './http.js';
import { Session, AuthAttempt } from '../models/Session.js';
import { User } from '../models/User.js';
import { isWaiting } from './age.js';

const SESSION_DAYS = 30;
const ATTEMPT_WINDOW_MINUTES = 15;
const MAX_ATTEMPTS = 8;

export const isSecure = (request) => new URL(request.url).protocol === 'https:';
export const cookieName = (request) => (isSecure(request) ? '__Host-solara_session' : 'solara_session');

export function readCookie(request, name) {
    const header = request.headers.get('Cookie') ?? '';
    for (const part of header.split(';')) {
        const [key, ...rest] = part.trim().split('=');
        // Un valor mal codificado cuenta como si no hubiera cookie.
        if (key === name) try { return decodeURIComponent(rest.join('=')); } catch { return null; }
    }
    return null;
}

export function sessionCookie(request, token, maxAge) {
    const parts = [`${cookieName(request)}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
    if (isSecure(request)) parts.push('Secure');
    return parts.join('; ');
}

export async function createSession(env, request, userId) {
    const token = randomToken(32);
    await Session.create(env.DB, {
        tokenHash: await sha256(token),
        userId,
        expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString(),
        userAgent: (request.headers.get('User-Agent') ?? '').slice(0, 300),
        ip: clientIp(request)
    });
    await User.markLogin(env.DB, userId);
    return sessionCookie(request, token, SESSION_DAYS * 86400);
}

export async function destroySession(env, request) {
    const token = readCookie(request, cookieName(request));
    if (token) await Session.delete(env.DB, await sha256(token));
    return sessionCookie(request, '', 0);
}

// Devuelve el usuario de la sesión o null. Las sesiones vencidas o de cuentas desactivadas no valen.
export async function currentUser(env, request) {
    const token = readCookie(request, cookieName(request));
    if (!token || token.length > 100) return null;
    const hash = await sha256(token);
    const row = await Session.findWithUser(env.DB, hash);
    if (!row) return null;
    if (row.status !== 'active' || row.expires_at < new Date().toISOString()) {
        await Session.delete(env.DB, hash);
        return null;
    }
    // Se actualiza la última actividad como máximo una vez por hora.
    if (!row.last_seen_at || Date.now() - Date.parse(row.last_seen_at) > 3600e3) await Session.touch(env.DB, hash);
    const { expires_at, last_seen_at, ...user } = row;
    return user;
}

// `waiting`: también vale para una cuenta de 16 o 17 años que todavía espera el permiso firmado. Lo demás se le cierra aquí.
export async function requireUser(env, request, { waiting = false } = {}) {
    const user = await currentUser(env, request);
    if (!user) throw unauthorized();
    // La página dice de qué cuenta es: si en otra pestaña entró otra persona, sus cambios no se mezclan.
    const page = request.headers.get('X-Solara-Account');
    if (page && page !== user.id) throw new HttpError(409, 'other_account', 'En este navegador entró otra cuenta. Vuelve a cargar la página.');
    if (!waiting && isWaiting(user)) throw forbidden('Tu cuenta espera el permiso de tu madre, padre o tutor.');
    return user;
}

const windowStart = () => new Date(Date.now() - ATTEMPT_WINDOW_MINUTES * 60e3).toISOString();
const waitMessage = () => tooMany('Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.');

// Límite de intentos (acceso, registro, códigos y mensajes) por correo, cuenta o red. El intento se anota ANTES de
// revisar nada y se devuelve con undoAttempt si no era un fallo: así no se evade mandando muchos a la vez.
// `limits`: { grupo: máximo en 15 minutos }; con null vale MAX_ATTEMPTS.
export async function takeAttempt(env, limits) {
    const buckets = Object.keys(limits);
    const totals = await AuthAttempt.record(env.DB, buckets, windowStart());
    if (totals.every((total, index) => total <= (limits[buckets[index]] ?? MAX_ATTEMPTS))) return;
    // El intento rechazado no cuenta: la espera de 15 minutos no se alarga por insistir.
    await AuthAttempt.undo(env.DB, buckets);
    throw waitMessage();
}

// Corta si el grupo ya llegó a su máximo, sin anotar un intento.
export async function ensureAttemptsLeft(env, bucket, max = MAX_ATTEMPTS) {
    const { total } = await AuthAttempt.countStatement(env.DB, bucket, windowStart()).first();
    if (total >= max) throw waitMessage();
}

export const undoAttempt = (env, limits) => AuthAttempt.undo(env.DB, Object.keys(limits));
export const clearAttempts = (env, buckets) => AuthAttempt.clear(env.DB, buckets);
