// Cuenta propia: registro, acceso, contraseñas y estado del campus.
import { badRequest, conflict, forbidden, unauthorized } from '../lib/http.js';
import { hashPassword, verifyPassword, newId, sha256, DUMMY_HASH } from '../lib/crypto.js';
import { checkAttempts, recordFailure, clearFailures } from '../lib/auth.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Enrollment } from '../models/Enrollment.js';
import { PasswordReset, UserState, LessonProgress } from '../models/Account.js';
import { purchasesFor } from './OrderService.js';

export async function register(env, ip, data) {
    const bucket = [`register:${ip}`];
    await checkAttempts(env, bucket);
    if (await User.emailTaken(env.DB, data.email)) {
        await recordFailure(env, bucket);
        throw conflict('Ya existe una cuenta con ese correo. Inicia sesión.');
    }
    const id = newId();
    await User.create(env.DB, { id, email: data.email, password_hash: await hashPassword(data.password), full_name: data.name, country: data.country, language: data.language });
    return User.find(env.DB, id);
}

// Siempre se verifica una contraseña, exista o no la cuenta, para que el tiempo de respuesta no
// revele qué correos están registrados.
export async function login(env, ip, { email, password }) {
    const buckets = [`login:${email}`, `login-ip:${ip}`];
    await checkAttempts(env, buckets);
    const user = await User.findByEmail(env.DB, email);
    const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !valid) {
        await recordFailure(env, buckets);
        throw unauthorized('El correo o la contraseña no son correctos.');
    }
    if (user.status !== 'active') throw forbidden('Esta cuenta está desactivada. Escríbenos si crees que es un error.');
    await clearFailures(env, [`login:${email}`]);
    return user;
}

// Cuenta, cursos con acceso, compras y estado del campus.
export async function profile(env, user) {
    const [enrollments, purchases, state] = await Promise.all([
        Enrollment.forUser(env.DB, user.id), purchasesFor(env, user.id), UserState.forUser(env.DB, user.id)
    ]);
    return {
        user: User.toPublic(user),
        enrollments: enrollments.map((row) => ({ course: row.course_id, source: row.source, order: row.order_id, grantedAt: row.granted_at })),
        purchases,
        state
    };
}

// Las clases completadas («curso:índice») también se guardan en su tabla para las estadísticas.
export function progressEntries(value) {
    let list = [];
    try { list = value ? JSON.parse(value) : []; } catch { list = []; }
    return (Array.isArray(list) ? list : [])
        .map((item) => String(item).match(/^([a-z0-9-]+):(\d+)$/))
        .filter(Boolean)
        .slice(0, 2000)
        .map(([, course, index]) => [course, Number(index) + 1]);
}

export async function saveState(env, user, key, value) {
    if (value === null) await UserState.delete(env.DB, user.id, key);
    else await UserState.save(env.DB, user.id, key, value);
    if (key === 'solara-demo-progress') await LessonProgress.replace(env.DB, user.id, progressEntries(value));
}

// Cierra las sesiones en todos los dispositivos; el controlador abre una nueva en este.
export async function changePassword(env, user, { current, password }) {
    const row = await User.find(env.DB, user.id);
    if (!(await verifyPassword(current, row.password_hash))) throw unauthorized('La contraseña actual no es correcta.');
    await env.DB.batch([User.setPasswordStatement(env.DB, user.id, await hashPassword(password)), Session.deleteForUserStatement(env.DB, user.id)]);
}

// Con un enlace generado desde el panel. El enlace sirve una sola vez.
export async function resetPassword(env, { token, password }) {
    const hash = await sha256(token);
    const reset = await PasswordReset.find(env.DB, hash);
    if (!reset || reset.used_at || reset.expires_at < new Date().toISOString()) throw badRequest('El enlace venció o ya se usó. Pide uno nuevo.');
    await env.DB.batch([
        User.setPasswordStatement(env.DB, reset.user_id, await hashPassword(password)),
        PasswordReset.markUsedStatement(env.DB, hash),
        Session.deleteForUserStatement(env.DB, reset.user_id)
    ]);
}
