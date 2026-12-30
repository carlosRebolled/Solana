// Cuenta propia: registro, acceso, contraseñas y estado del campus.
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';
import { Notification } from '../models/Notification.js';
import { sendDueNotices } from './ScheduledNoticeService.js';
import { Chat } from '../models/Chat.js';
import { isStaff } from '../policies/StaffPolicy.js';
import { badRequest, conflict, forbidden, networkOf, tooMany, unauthorized, HttpError } from '../lib/http.js';
import { hashPassword, verifyPassword, newId, sha256 } from '../lib/crypto.js';
import { takeAttempt, undoAttempt, clearAttempts, ensureAttemptsLeft } from '../lib/auth.js';
import { isMinor, isWaiting, yearsAfter } from '../lib/age.js';
import { ageFor } from './ConsentService.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Identity } from '../models/Identity.js';
import { Enrollment } from '../models/Enrollment.js';
import { PasswordReset, UserState, LessonProgress } from '../models/Account.js';
import { purchasesFor } from './OrderService.js';
import { archivedCoursesFor, ownCourses } from './CatalogService.js';
import { createResetLink } from './UserService.js';
import { environmentOf } from '../config/environment.js';
import { sendMail } from '../lib/mail.js';
import { passwordResetMail } from '../views/mail/passwordReset.js';
import { progressEntries, progressList } from '../lib/progress.js';
import { mergeState } from '../lib/stateMerge.js';
import { MAX_STATE_BYTES } from '../requests/site.js';
import { lessonsOpen } from '../lib/courseSale.js';
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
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
        !user.adult_confirmed_at && !isMinor(user) && 'adult',
        user.terms_version !== TERMS_VERSION && 'terms'
    ].filter(Boolean);
}

// Datos de la propia cuenta, con lo que falta completar.
// `termsCurrent`: ya aceptó las condiciones vigentes, así que al pagar no se le piden otra vez.
export const publicUser = (user) => ({ ...User.toPublic(user), missing: missingDetails(user), termsCurrent: user.terms_version === TERMS_VERSION, ...(isMinor(user) ? { minor: true, ...(user.permitted === undefined ? {} : { waiting: isWaiting(user) }) } : {}) });

export async function saveDetails(env, user, { birthDate, invitation, ...data }) {
    if (birthDate) {
        // Quien ya había dado su fecha como menor no la cambia por su cuenta.
        if (user.adult_on && yearsAfter(birthDate, 18) !== user.adult_on) throw conflict('Ya diste tu fecha de nacimiento. Si está mal, escríbenos.');
        const { adult = false, adultOn = null } = await ageFor(env, birthDate, invitation);
        Object.assign(data, { confirm_adult: adult, adult_on: adultOn });
    }
    await User.saveDetailsStatement(env.DB, user.id, data).run();
    return User.find(env.DB, user.id);
}

export { progressEntries };

// Por red: pocos intentos con correos que ya existen, y un máximo amplio de cuentas nuevas (un colegio o un taller
// completo puede registrarse desde la misma conexión).
export async function register(env, network, data) {
    const repeated = `register:${network}`;
    await ensureAttemptsLeft(env, repeated);
    await takeAttempt(env, { [`register-new:${network}`]: 150 });
    const taken = async () => {
        await takeAttempt(env, { [repeated]: null });
        return conflict('Ya existe una cuenta con ese correo. Inicia sesión.');
    };
    if (await User.emailTaken(env.DB, data.email)) throw await taken();
    if (data.birthDate) data.consent = { ...data.consent, adult: false, ...await ageFor(env, data.birthDate, data.invitation) };
    const id = newId();
    const password_hash = await hashPassword(data.password);
    try {
        await env.DB.batch([User.createStatement(env.DB, {
            id, email: data.email, password_hash, first_name: data.firstName, last_name: data.lastName, country: data.country,
            language: data.language, phone: data.phone, profession: data.profession, education_level: data.education, consent: data.consent
        }), ...notice(env, { key: `welcome:${id}`, user: id, ...say.welcome() })]);
    } catch (error) {
        // Dos registros a la vez con el mismo correo: el segundo choca con el índice único.
        if (await User.emailTaken(env.DB, data.email)) throw await taken();
        throw error;
    }
    if (data.ref) await linkReferrer(env, id, data.ref);
    return User.find(env.DB, id);
}

export async function login(env, network, { email, password }) {
    // El límite normal es por correo y red. Por red es más alto, para no dejar afuera a un aula por los errores de
    // una persona. Solo por correo también, y no vale para las redes donde la cuenta tiene una sesión: así nadie la
    // bloquea desde otras redes. A quien ya la había cerrado le queda «¿Olvidaste tu contraseña?», que abre la sesión.
    const own = `login:${email}:${network}`;
    const known = (await Session.ipsForEmail(env.DB, email)).some((ip) => networkOf(ip) === network);
    const limits = { [own]: null, [`login-ip:${network}`]: 60, ...(known ? {} : { [`login:${email}`]: 50 }) };
    await takeAttempt(env, limits);
    const user = await User.findByEmail(env.DB, email);
    if (!(await verifyPassword(password, user?.password_hash))) throw unauthorized('El correo o la contraseña no son correctos.');
    await undoAttempt(env, limits);
    if (user.status !== 'active') throw forbidden('Esta cuenta está desactivada. Escríbenos si crees que es un error.');
    await clearAttempts(env, [own]);
    return user;
}

// Cuenta, cursos con acceso, compras, créditos y estado del campus.
export async function profile(env, user) {
    const [enrollments, expired, purchases, state, archived, rewards, own, unread, chatUnread, organizations] = await Promise.all([
        Enrollment.forUser(env.DB, user.id), Enrollment.expired(env.DB, user.id), purchasesFor(env, user.id), UserState.forUser(env.DB, user.id), archivedCoursesFor(env, user.id), summaryFor(env, user), ownCourses(env, user),
        sendDueNotices(env).then(() => Notification.unread(env.DB, user.id)), isStaff(user) ? 0 : Chat.unreadForUser(env.DB, user.id), Organization.forUser(env.DB, user.id)
    ]);
    return {
        user: publicUser(user),
        enrollments: enrollments.map((row) => ({ course: row.course_id, source: row.organization_id ? 'organization' : row.source, order: row.order_id, grantedAt: row.granted_at, ...(row.expires_at ? { expiresAt: row.expires_at } : {}) })),
        // Compras cuyos 12 meses terminaron: se pueden extender.
        expired: expired.map((row) => ({ course: row.course_id, endedAt: row.expires_at })),
        purchases,
        state,
        archivedCourses: archived,
        ...own,
        rewards,
        organizations,
        notifications: { unread },
        // Las cuentas del equipo no tienen conversación propia: responden desde el panel.
        chat: { unread: chatUnread, ...(isStaff(user) ? { staff: true } : {}) }
    };
}

// ---------- Estado del campus ----------

const PROGRESS = 'solara-demo-progress';

// Guarda el valor y devuelve cómo quedó y los créditos que se ganaron (clases, cursos, perfil o racha). Con `base` (el
// valor del que partió ese dispositivo) se une con lo que haya guardado otro; sin ella, lo reemplaza.
export async function storeState(env, user, key, value, base, lessons = null) {
    if (key === PROGRESS && lessons) await checkLessonOrder(env, base, value, lessons);
    const saved = await writeState(env, user.id, key, value, base);
    const issued = key === PROGRESS ? await issueCertificates(env, user) : [];
    // Terminó un curso: el número de avisos sin leer cambia sin esperar a volver a pedir la cuenta.
    const news = issued.length ? { unread: await Notification.unread(env.DB, user.id) } : null;
    return { value: saved, earned: await awardForState(env, user, key, saved), ...(news ? { notifications: news } : {}) };
}
export const saveState = async (env, user, key, value, base) => (await storeState(env, user, key, value, base)).earned;

async function writeState(env, userId, key, value, base) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const current = await UserState.find(env.DB, userId, key);
        let next = base === undefined || value === null ? value : mergeState(key, { base, mine: value, theirs: current });
        if (key === PROGRESS && next !== null) next = await openProgress(env, current, next);
        if (next === current) return next;
        if (next !== null && next.length > MAX_STATE_BYTES) throw badRequest('El valor es demasiado grande.');
        // Las clases completadas también van en su tabla (estadísticas y certificados), en el mismo lote.
        const [result] = await env.DB.batch([
            UserState.replaceStatement(env.DB, userId, key, current, next),
            ...(key === PROGRESS ? LessonProgress.syncStatements(env.DB, userId) : [])
        ]);
        if (next === null || result.meta.changes > 0) return next;
    }
    throw conflict('Tu campus se está guardando desde otro dispositivo. Inténtalo de nuevo.');
}

const courseOf = (item) => item.split(':')[0];
// Lo que está en una lista y no en la otra.
const missingIn = (list, other) => { const known = new Set(other); return list.filter((item) => !known.has(item)); };

// El avance se marca por número de clase. Si el panel movió o borró clases con el campus abierto, el número que ve esa
// página ya es de otra clase: no se guarda y se le dice de qué cursos, para que los vuelva a cargar.
async function checkLessonOrder(env, base, value, lessons) {
    const [before, now] = [progressList(base), progressList(value)];
    const touched = [...new Set([...missingIn(now, before), ...missingIn(before, now)].map(courseOf))].filter((id) => Object.hasOwn(lessons, id));
    const courses = touched.length ? (await Course.findForSale(env.DB, touched)).filter((course) => course.lessons_version !== lessons[course.id]).map((course) => course.id) : [];
    if (courses.length) throw new HttpError(409, 'lessons_changed', 'Las clases de este curso cambiaron de orden. Vuelve a cargar la página.', { courses });
}

// No se agregan las clases de un curso que todavía no abre, porque no se pudieron ver (si no, el certificado saldría solo
// el día del lanzamiento), ni las que no existen (nacería completada la que se cree después con ese número). Lo que ya
// estaba guardado no se toca.
async function openProgress(env, current, next) {
    const list = progressList(next);
    const before = new Set(progressList(current));
    const added = [...new Set(missingIn(list, before).map(courseOf))];
    if (!added.length) return JSON.stringify(list);
    const [courses, positions] = await Promise.all([Course.findForSale(env.DB, added), Lesson.positionsFor(env.DB, added)]);
    const open = new Set(courses.filter((course) => lessonsOpen(course)).map((course) => course.id));
    const seen = (item) => open.has(courseOf(item)) && positions.get(courseOf(item)).includes(Number(item.split(':')[1]) + 1);
    return JSON.stringify(list.filter((item) => before.has(item) || seen(item)));
}

// Contraseña nueva: cierra las sesiones en todos los dispositivos y anula los enlaces pendientes.
const newPasswordStatements = async (env, userId, password) => [
    User.setPasswordStatement(env.DB, userId, await hashPassword(password)),
    Session.deleteForUserStatement(env.DB, userId),
    PasswordReset.voidForUserStatement(env.DB, userId),
    ...notice(env, { key: `password:${userId}:${newId()}`, user: userId, ...say.password() })
];

// El controlador abre una sesión nueva en este dispositivo.
export async function changePassword(env, user, { current, password }) {
    const limits = { [`password:${user.id}`]: null };
    await takeAttempt(env, limits);
    const row = await User.find(env.DB, user.id);
    if (!(await verifyPassword(current, row.password_hash))) throw unauthorized('La contraseña actual no es correcta.', { field: 'current' });
    await undoAttempt(env, limits);
    await env.DB.batch(await newPasswordStatements(env, user.id, password));
}

export const SELF_RESET_HOURS = 1;

// «¿Olvidaste tu contraseña?». La respuesta es siempre la misma, exista o no la cuenta, para no
// revelar qué correos están registrados. El enlace dura 1 hora y sirve una sola vez. `later` deja el envío para
// después de responder: así tampoco se nota por el tiempo.
export async function requestPasswordReset(env, origin, network, email, later = (work) => work) {
    const { passwordRecovery: delivery, recoveryMail } = environmentOf(env);
    if (!delivery) throw new HttpError(503, 'recovery_unavailable', 'La recuperación por correo todavía no está activa. Escríbenos desde el correo de tu cuenta y te enviaremos un enlace.');
    // Cada pedido cuenta como intento: así no se puede inundar un correo con enlaces. Por red es más alto, para no
    // dejar sin recuperación a un aula que comparte la conexión.
    await takeAttempt(env, { [`forgot-ip:${network}`]: 60, [`forgot:${email}`]: null }).catch((error) => {
        throw error.status === 429 ? tooMany('Ya se pidieron varios enlaces para ese correo. Revísalo, también en la carpeta de no deseados, o espera 15 minutos.') : error;
    });
    await later(sendResetLink(env, origin, email, { delivery, recoveryMail }));
}

async function sendResetLink(env, origin, email, { delivery, recoveryMail }) {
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

// Con un enlace generado desde el panel o pedido con «¿Olvidaste tu contraseña?». Sirve una sola vez. El que pidió la
// propia persona (sin created_by) llegó a su correo: abrirlo confirma que es suyo. Si el correo todavía no estaba
// confirmado, la cuenta la pudo abrir otra persona: además de su contraseña y sus sesiones, deja de servir su entrada
// con Google, Microsoft o Apple. Devuelve la cuenta, para abrir la sesión en este dispositivo.
export async function resetPassword(env, { token, password }) {
    const hash = await sha256(token);
    const reset = await PasswordReset.find(env.DB, hash);
    if (!reset || reset.used_at || reset.expires_at < new Date().toISOString()) throw badRequest('El enlace venció o ya se usó. Pide uno nuevo.');
    const user = await User.find(env.DB, reset.user_id);
    await env.DB.batch([
        ...(await newPasswordStatements(env, user.id, password)),
        ...(user.email_verified ? [] : [Identity.deleteForUserStatement(env.DB, user.id)]),
        ...(reset.created_by ? [] : [User.markEmailVerifiedStatement(env.DB, user.id)])
    ]);
    return User.find(env.DB, user.id);
}
