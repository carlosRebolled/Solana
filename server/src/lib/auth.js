// Autenticación: sesiones con cookie HttpOnly y límite de intentos fallidos. La cookie lleva un
// token aleatorio; la base guarda solo su hash. Los permisos por rol están en policies/StaffPolicy.js.
import { randomToken, sha256 } from './crypto.js';
import { unauthorized, tooMany, clientIp } from './http.js';
import { Session, AuthAttempt } from '../models/Session.js';
import { User } from '../models/User.js';

const SESSION_DAYS = 30;
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_FAILURES = 8;

export const isSecure = (request) => new URL(request.url).protocol === 'https:';
export const cookieName = (request) => (isSecure(request) ? '__Host-solara_session' : 'solara_session');

export function readCookie(request, name) {
    const header = request.headers.get('Cookie') ?? '';
    for (const part of header.split(';')) {
        const [key, ...rest] = part.trim().split('=');
        if (key === name) return decodeURIComponent(rest.join('='));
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

export async function requireUser(env, request) {
    const user = await currentUser(env, request);
    if (!user) throw unauthorized();
    return user;
}

// Límite de intentos fallidos (acceso, registro, cupones y mensajes) por correo y por IP.
// `max` cambia el límite para estos grupos (por defecto, LOGIN_MAX_FAILURES).
export async function checkAttempts(env, buckets, max = LOGIN_MAX_FAILURES) {
    const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60e3).toISOString();
    for (const bucket of buckets) {
        if ((await AuthAttempt.countSince(env.DB, bucket, since)) >= max) throw tooMany('Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.');
    }
}

export const recordFailure = (env, buckets) => AuthAttempt.record(env.DB, buckets);
export const clearFailures = (env, buckets) => AuthAttempt.clear(env.DB, buckets);
