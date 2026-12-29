// Cuentas administradas desde el panel: alta, cambios de rol o estado, borrado, accesos a cursos y
// contraseñas (ponerla o entregar un enlace para elegirla). Siempre queda al menos un administrador activo.
import { HttpError, conflict, notFound } from '../lib/http.js';
import { newId, randomToken, sha256, hashPassword } from '../lib/crypto.js';
import { User, hasPassword } from '../models/User.js';
import { splitName } from '../requests/people.js';
import { Course } from '../models/Course.js';
import { Order } from '../models/Order.js';
import { Enrollment } from '../models/Enrollment.js';
import { OrganizationCourse } from '../models/OrganizationCourse.js';
import { PasswordReset } from '../models/Account.js';
import { Identity } from '../models/Identity.js';
import { Session, AuthAttempt } from '../models/Session.js';
import { Feedback } from '../models/Feedback.js';
import { SentMail } from '../models/SentMail.js';
import { Subscriber } from '../models/Subscriber.js';
import { CourseLead } from '../models/CourseLead.js';
import { notice, shownInCampus, withOpening } from './NotificationService.js';
import { sweepFiles } from './CourseWorkService.js';
import * as say from '../views/notifications.js';

export const RESET_LINK_HOURS = 72;

const lastAdmin = () => conflict('Debe quedar al menos un administrador activo.');
async function ensureAnotherAdmin(env, id) {
    if (!(await User.countActiveAdmins(env.DB, { except: id }))) throw lastAdmin();
}

// Otra contraseña: se cierran las sesiones y se anulan los enlaces pendientes.
const newPasswordStatements = (env, userId, hash) => [
    User.setPasswordStatement(env.DB, userId, hash),
    Session.deleteForUserStatement(env.DB, userId),
    PasswordReset.voidForUserStatement(env.DB, userId)
];

// Todo lo que permite entrar a una cuenta: contraseña, sesiones abiertas, enlaces pendientes y cuentas de Google,
// Microsoft o Apple. Se cierra junto cuando la cuenta pasa a manos de quien demostró ser su dueño. `hash` es la
// contraseña nueva; sin ella, la cuenta queda sin contraseña hasta que la persona elija una.
export const takeOverStatements = (env, userId, hash = `disabled$${randomToken(16)}`) => [
    ...newPasswordStatements(env, userId, hash),
    Identity.deleteForUserStatement(env.DB, userId)
];

// Enlace de un solo uso para elegir contraseña. La base guarda solo el hash del token.
export async function createResetLink(env, origin, userId, createdBy, { hours = RESET_LINK_HOURS } = {}) {
    const token = randomToken(32);
    await PasswordReset.create(env.DB, {
        tokenHash: await sha256(token), userId, createdBy,
        expiresAt: new Date(Date.now() + hours * 3600e3).toISOString()
    });
    return `${origin}/login.html?restablecer=${token}`;
}

export async function createUser(env, origin, admin, data) {
    // Con el identificador de la cuenta que ya existe, el panel ofrece abrirla (solo llega aquí quien puede ver personas).
    const taken = await User.findByEmail(env.DB, data.email);
    if (taken) throw new HttpError(409, 'conflict', 'Ya existe una cuenta con ese correo.', { user: taken.id, role: taken.role });
    const id = newId();
    // Sin contraseña se guarda una imposible y se entrega un enlace para que la persona elija la suya.
    const passwordHash = data.password ? await hashPassword(data.password) : `disabled$${randomToken(16)}`;
    await env.DB.batch([User.createStatement(env.DB, {
        // El correo lo puso administración: no hay que desconfiar de quién creó la cuenta.
        id, email: data.email, email_verified: true, password_hash: passwordHash, first_name: data.firstName, last_name: data.lastName, role: data.role, country: data.country,
        language: data.language, phone: data.phone, profession: data.profession, education_level: data.education_level
    }), ...(data.role === 'student' ? notice(env, { key: `welcome:${id}`, user: id, ...say.welcome() }) : [])]);
    const resetLink = data.password ? null : await createResetLink(env, origin, id, admin.id);
    return { id, resetLink };
}

// Una cuenta que alguien creó por su cuenta con un correo sin confirmar pasa al equipo: quien la creó pudo no ser el
// dueño del correo, así que se cierra todo acceso anterior y se entrega un enlace para elegir otra contraseña.
export const joinsTeamUnverified = (before, data) => before.role === 'student' && data.role !== 'student' && !before.email_verified;

// Por qué hay que entregarle a la persona un enlace para elegir contraseña, porque el cambio la deja sin entrada:
// 'team' (la regla anterior) o 'email' (entraba con el Google, Microsoft o Apple del correo anterior y no tiene contraseña).
export function needsResetLink(before, data) {
    if (joinsTeamUnverified(before, data)) return 'team';
    return data.email !== before.email && !hasPassword(before) ? 'email' : null;
}

// Contraseña nueva que administración le pone a otra persona: cierra sus sesiones y anula los enlaces pendientes. Con el
// correo sin confirmar, la cuenta la pudo abrir otra persona: tampoco sirve ya su entrada con Google, Microsoft o Apple.
// Quien es estudiante lo ve en la campana de su campus. Se olvidan los intentos fallidos: quien pide otra contraseña casi
// siempre viene de equivocarse varias veces, y con la espera de 15 minutos la nueva tampoco le abriría.
const givenPasswordStatements = (env, user, hash, { role, email } = user) => [
    ...(user.email_verified ? newPasswordStatements : takeOverStatements)(env, user.id, hash),
    AuthAttempt.clearForUserStatement(env.DB, { id: user.id, email }),
    ...(role === 'student' ? notice(env, { key: `password:${user.id}:${newId()}`, user: user.id, ...say.passwordByTeam() }) : [])
];

export async function setPassword(env, id, password) {
    const user = await User.find(env.DB, id);
    if (!user) throw notFound('Persona no encontrada.');
    await env.DB.batch(givenPasswordStatements(env, user, await hashPassword(password)));
}

// Al cambiar el rol, el estado o el correo se cierran las sesiones de la cuenta para que aplique de inmediato. Con
// otro correo, además, deja de servir lo que dependía del anterior: los enlaces que se le habían enviado y la entrada
// con Google, Microsoft o Apple (la del correo nuevo se une sola la primera vez que se usa). `password`: la que administración
// pone en el mismo paso; con ella no hace falta entregar un enlace.
export async function updateUser(env, id, before, data, { password = null } = {}) {
    if (before.role === 'admin' && (data.role !== 'admin' || data.status !== 'active')) await ensureAnotherAdmin(env, id);
    if (data.email !== before.email && (await User.emailTaken(env.DB, data.email, { except: id }))) throw conflict('Otra cuenta ya usa ese correo.', { field: 'email' });
    const newEmail = data.email !== before.email;
    const statements = [User.updateStatement(env.DB, id, data)];
    if (data.status !== before.status || data.role !== before.role || newEmail) statements.push(Session.deleteForUserStatement(env.DB, id));
    if (newEmail) statements.push(PasswordReset.voidForUserStatement(env.DB, id), Identity.deleteForUserStatement(env.DB, id));
    if (password) statements.push(...givenPasswordStatements(env, before, await hashPassword(password), data));
    else if (joinsTeamUnverified(before, data)) statements.push(...takeOverStatements(env, id));
    const [saved] = await env.DB.batch(statements);
    if (!saved.meta.changes) throw lastAdmin();
    return Object.fromEntries(Object.entries(data).filter(([key, value]) => before[key] !== value));
}

// Las cuentas con pedidos no se borran: se desactivan (los pedidos deben conservar a su comprador). Los mensajes y los
// avisos que la persona pidió con su correo no son parte de la cuenta: `remaining` dice cuántos siguen guardados.
export async function deleteUser(env, id) {
    const user = await User.find(env.DB, id);
    if (!user) throw notFound('Persona no encontrada.');
    if (user.role === 'admin') await ensureAnotherAdmin(env, id);
    if (await Order.countForUser(env.DB, id)) throw conflict('Esta persona tiene pedidos registrados. Desactiva la cuenta en lugar de borrarla.');
    const remaining = { feedback: await Feedback.countFor(env.DB, id, user.email), leads: await CourseLead.countForEmail(env.DB, user.email), newsletter: await Subscriber.countForEmail(env.DB, user.email), mails: await SentMail.countForEmail(env.DB, user.email) };
    if (!(await User.destroy(env.DB, id))) throw lastAdmin();
    await sweepFiles(env); // lo que entregó en las tareas
    return { user, remaining };
}

// Un curso en borrador todavía no aparece en el campus: se avisa cuando abra (announceOpenCourses).
export async function grantEnrollment(env, admin, userId, { course: id, source }) {
    const course = await Course.find(env.DB, id);
    if (!course) throw notFound('Curso no encontrado.');
    if (!(await User.exists(env.DB, userId))) throw notFound('Persona no encontrada.');
    const at = new Date().toISOString();
    const [granted] = await env.DB.batch([
        Enrollment.grantStatement(env.DB, userId, id, source, admin.id, at),
        ...(shownInCampus(course) ? notice(env, { key: `access:${userId}:${id}:${at}`, user: userId, course: id, at, ...say.access(withOpening(course)) }, ['granted', userId, id, at]) : [])
    ]);
    if (!granted.meta.changes) throw conflict('Esta persona ya tiene acceso a ese curso.');
}

// El aviso va antes de quitar el acceso: después ya no se sabría si lo tenía.
export async function revokeEnrollment(env, userId, courseId) {
    const team = (await Enrollment.forUserDetailed(env.DB, userId)).find((row) => row.course_id === courseId && row.organization_id);
    if (team) throw conflict(`Este acceso lo da la organización ${team.organization_name}. Quien la dirige lo quita desde «Mi organización».`);
    const course = await Course.find(env.DB, courseId);
    const at = new Date().toISOString();
    const results = await env.DB.batch([
        ...(course && shownInCampus(course) ? notice(env, { key: `access_removed:${userId}:${courseId}:${at}`, user: userId, course: courseId, at, ...say.accessRemoved(course) }, ['enrolled', userId, courseId]) : []),
        Enrollment.revokeStatement(env.DB, userId, courseId)
    ]);
    if (results.at(-1).meta.changes) await OrganizationCourse.keepStatement(env.DB, userId, at).run();
    else throw notFound('Esa persona no tenía acceso a ese curso.');
}

// Primera cuenta de administrador con el secreto SETUP_TOKEN. Deja de funcionar en cuanto existe un
// administrador. Si el correo ya tenía cuenta, se convierte en administradora y se cierra todo acceso anterior: quien
// la creó pudo no ser la escuela.
export async function createFirstAdmin(env, data) {
    if (await User.countAdmins(env.DB)) throw conflict('Ya existe un administrador. Inicia sesión.');
    const existing = await User.findByEmail(env.DB, data.email);
    const id = existing?.id ?? newId();
    const hash = await hashPassword(data.password);
    const { first, last } = splitName(data.name);
    if (existing) await env.DB.batch([User.promoteToAdminStatement(env.DB, id, { first, last }, hash), ...takeOverStatements(env, id, hash)]);
    else await User.create(env.DB, { id, email: data.email, email_verified: true, password_hash: hash, first_name: first, last_name: last, role: 'admin' });
    return id;
}
