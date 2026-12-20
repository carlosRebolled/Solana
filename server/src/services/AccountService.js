// Cuenta propia: registro, acceso, contraseñas y estado del campus.
import { badRequest, conflict, forbidden, unauthorized, HttpError } from '../lib/http.js';
import { hashPassword, verifyPassword, newId, sha256, DUMMY_HASH } from '../lib/crypto.js';
import { checkAttempts, recordFailure, clearFailures } from '../lib/auth.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Enrollment } from '../models/Enrollment.js';
import { PasswordReset, UserState, LessonProgress } from '../models/Account.js';
import { purchasesFor } from './OrderService.js';
import { archivedCoursesFor } from './CatalogService.js';
import { createResetLink } from './UserService.js';
import { environmentOf } from '../config/environment.js';
import { sendMail } from '../lib/mail.js';
import { passwordResetMail } from '../views/mail/passwordReset.js';
import { progressEntries } from '../lib/progress.js';
import { awardForState, linkReferrer, summaryFor } from './RewardService.js';
import { TERMS_VERSION } from '../config/legal.js';
import { issueCertificates } from './CertificateService.js';

// Datos obligatorios que le faltan a la cuenta (políticas 1.0). Las cuentas del inicio rápido y las
// anteriores a la versión 1.0 los completan en «Completa tus datos» antes de usar el campus o pagar.
// Al publicar una versión nueva de las condiciones, todas vuelven a pedir aceptarlas.
// El equipo (administración y colaboradores) se crea desde el panel: no pasa por «Completa tus datos».
export function missingDetails(user) {
    if (user.role && user.role !== 'student') return [];
    return [
        !(user.first_name && user.last_name) && 'name',
        !user.country && 'country',
        !user.adult_confirmed_at && 'adult',
        user.terms_version !== TERMS_VERSION && 'terms'
    ].filter(Boolean);
}

// Datos de la propia cuenta, con lo que falta completar.
export const publicUser = (user) => ({ ...User.toPublic(user), missing: missingDetails(user) });

export async function saveDetails(env, user, data) {
    await User.saveDetailsStatement(env.DB, user.id, data).run();
    return User.find(env.DB, user.id);
}

export { progressEntries };

export async function register(env, ip, data) {
    const bucket = [`register:${ip}`];
    await checkAttempts(env, bucket);
    if (await User.emailTaken(env.DB, data.email)) {
        await recordFailure(env, bucket);
        throw conflict('Ya existe una cuenta con ese correo. Inicia sesión.');
    }
    const id = newId();
    await User.create(env.DB, {
        id, email: data.email, password_hash: await hashPassword(data.password), first_name: data.firstName, last_name: data.lastName, country: data.country,
        language: data.language, phone: data.phone, profession: data.profession, education_level: data.education, consent: data.consent
    });
    if (data.ref) await linkReferrer(env, id, data.ref);
    return User.find(env.DB, id);
}

// Siempre se verifica una contraseña, exista o no la cuenta, para que el tiempo de respuesta no
// revele qué correos están registrados.
export async function login(env, ip, { email, password }) {
    // Por correo + IP y por IP con el límite normal; solo por correo con uno más alto. Así alguien
    // desde otra red no puede bloquear la cuenta de otra persona con unos pocos intentos.
    const buckets = [`login:${email}:${ip}`, `login-ip:${ip}`];
    const emailBucket = [`login:${email}`];
    await checkAttempts(env, buckets);
    await checkAttempts(env, emailBucket, 50);
    const user = await User.findByEmail(env.DB, email);
    const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !valid) {
        await recordFailure(env, [...buckets, ...emailBucket]);
        throw unauthorized('El correo o la contraseña no son correctos.');
    }
    if (user.status !== 'active') throw forbidden('Esta cuenta está desactivada. Escríbenos si crees que es un error.');
    await clearFailures(env, [`login:${email}:${ip}`]);
    return user;
}

// Cuenta, cursos con acceso, compras, créditos y estado del campus.
export async function profile(env, user) {
    const [enrollments, purchases, state, archived, rewards] = await Promise.all([
        Enrollment.forUser(env.DB, user.id), purchasesFor(env, user.id), UserState.forUser(env.DB, user.id), archivedCoursesFor(env, user.id), summaryFor(env, user)
    ]);
    return {
        user: publicUser(user),
        enrollments: enrollments.map((row) => ({ course: row.course_id, source: row.source, order: row.order_id, grantedAt: row.granted_at })),
        purchases,
        state,
        archivedCourses: archived,
        rewards
    };
}

// Las clases completadas («curso:índice») también se guardan en su tabla para las estadísticas.
// Devuelve los créditos que se ganaron con este cambio (clases, cursos, perfil o racha).
export async function saveState(env, user, key, value) {
    if (value === null) await UserState.delete(env.DB, user.id, key);
    else await UserState.save(env.DB, user.id, key, value);
    if (key === 'solara-demo-progress') {
        await LessonProgress.replace(env.DB, user.id, progressEntries(value));
        await issueCertificates(env, user);
    }
    return awardForState(env, user, key, value);
}

// Cierra las sesiones en todos los dispositivos; el controlador abre una nueva en este.
export async function changePassword(env, user, { current, password }) {
    const bucket = [`password:${user.id}`];
    await checkAttempts(env, bucket);
    const row = await User.find(env.DB, user.id);
    if (!(await verifyPassword(current, row.password_hash))) {
        await recordFailure(env, bucket);
        throw unauthorized('La contraseña actual no es correcta.');
    }
    await env.DB.batch([User.setPasswordStatement(env.DB, user.id, await hashPassword(password)), Session.deleteForUserStatement(env.DB, user.id)]);
}

export const SELF_RESET_HOURS = 1;

// «¿Olvidaste tu contraseña?». La respuesta es siempre la misma, exista o no la cuenta, para no
// revelar qué correos están registrados. El enlace dura 1 hora y sirve una sola vez.
export async function requestPasswordReset(env, origin, ip, email) {
    const { passwordRecovery: delivery, recoveryMail } = environmentOf(env);
    if (!delivery) throw new HttpError(503, 'recovery_unavailable', 'La recuperación por correo todavía no está activa. Escríbenos desde el correo de tu cuenta y te enviaremos un enlace.');
    const buckets = [`forgot-ip:${ip}`, `forgot:${email}`];
    await checkAttempts(env, buckets);
    // Cada pedido cuenta como intento: así no se puede inundar un correo con enlaces.
    await recordFailure(env, buckets);
    const user = await User.findByEmail(env.DB, email);
    if (!user || user.status !== 'active') return;
    const link = await createResetLink(env, origin, user.id, null, { hours: SELF_RESET_HOURS });
    // En desarrollo el enlace siempre se muestra en la terminal de `npm run server:dev`.
    if (delivery === 'console') console.log(`[desarrollo] Enlace para elegir contraseña de ${email} (vence en ${SELF_RESET_HOURS} hora): ${link}`);
    // Correo: real en producción, simulado por `wrangler dev` en desarrollo (con MAIL_FROM). Si el
    // envío falla, el motivo queda en los registros y la respuesta es la misma de siempre, para no
    // revelar qué correos tienen cuenta.
    if (recoveryMail) {
        const mail = passwordResetMail({ name: user.full_name, link, hours: SELF_RESET_HOURS, language: user.language });
        await sendMail(env, { to: user.email, kind: 'password_reset', ...mail });
    }
}

// Con un enlace generado desde el panel o pedido con «¿Olvidaste tu contraseña?». Sirve una sola vez.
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
