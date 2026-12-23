// Avisos de la bandeja del campus. Es el único lugar que los crea: cada servicio suma `notice(…)` al lote del hecho que
// avisa, así se guardan juntos o no se guarda ninguno, y la clave del hecho evita que se repita.
import { badRequest, conflict, needsConfirmation, notFound } from '../lib/http.js';
import { timedId } from '../lib/crypto.js';
import { lessonsOpen, saleOf, schoolToday } from '../lib/courseSale.js';
import * as say from '../views/notifications.js';
import { Notification } from '../models/Notification.js';
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { User } from '../models/User.js';
import { Feedback } from '../models/Feedback.js';

const DAY = 24 * 60 * 60 * 1000;
// Hora en UTC a la que empieza un día en Costa Rica: a esa hora abre un Early Bird.
const dayStart = (date) => `${date}T06:00:00.000Z`;

// `only`: ['order', id, 'paid'] y las demás condiciones de Notification (WHEN). `before`: solo quien ya tenía el curso.
export const notice = (env, { key, user = null, course = null, feedback = null, by = null, audience = 'user', at = new Date().toISOString(), ...content }, only = [], { before = null } = {}) => Notification.statements(env.DB, {
    id: timedId(), event_key: key, audience, user_id: user, course_id: course, feedback_id: feedback, created_by: by, created_at: at, ...content
}, { when: only[0] ?? null, values: only.slice(1), before });

// Curso con `opens`: la fecha en que se abren sus clases, si es un Early Bird que todavía no abre.
export const withOpening = (course) => ({ ...course, opens: saleOf(course).state === 'presale' ? course.launch_date : null });
// La persona lo ve en su campus: abierto o en Early Bird. Un borrador todavía no aparece, así que no se avisa.
export const shownInCampus = (course) => lessonsOpen(course) || saleOf(course).state === 'presale';

// ---------- Cursos que abren, clases nuevas y «Avísame» ----------

// Avisa una sola vez cada apertura. La llaman updateCourse (si administración lo abre antes) y la tarea diaria (el día del
// lanzamiento). Sus clases cuentan como avisadas. Si abrió por fecha, no le llega a quien lo compró ya abierto.
export async function announceOpenCourses(env, id = null) {
    const now = new Date().toISOString();
    const courses = (await Course.openNotAnnounced(env.DB, id)).filter((course) => lessonsOpen(course));
    if (!courses.length) return 0;
    await env.DB.batch(courses.flatMap((course) => [
        Course.setOpenNoticeStatement(env.DB, course.id, now),
        ...notice(env, { key: `course_open:${course.id}:${schoolToday()}`, audience: 'course', course: course.id, at: now, ...say.courseOpen(course) }, ['opened', course.id, now], { before: course.status === 'coming_soon' ? dayStart(course.launch_date) : null }),
        Lesson.announceAllStatement(env.DB, course.id, now)
    ]));
    return courses.length;
}

// Un solo aviso por curso y día, con cuántas clases con video se sumaron. No le llega a quien obtuvo el curso en las
// últimas 24 horas: para esa persona todas son nuevas.
export async function announceNewLessons(env) {
    const now = new Date();
    const courses = (await Lesson.notAnnounced(env.DB)).filter((course) => lessonsOpen(course));
    if (!courses.length) return 0;
    await env.DB.batch(courses.flatMap((course) => [
        ...notice(env, { key: `lessons:${course.first_id}`, audience: 'course', course: course.id, at: now.toISOString(), ...say.lessons(course, course.total, course.first) }, [], { before: new Date(now - DAY).toISOString() }),
        Lesson.announceStatement(env.DB, course.lesson_ids, now.toISOString())
    ]));
    return courses.length;
}

export async function dailyNotices(env) {
    await announceOpenCourses(env);
    await announceNewLessons(env);
}

// Lo que hay que avisar después de guardar un curso.
export async function courseChanged(env, id, before, after, updatedAt) {
    if (lessonsOpen(after)) await announceOpenCourses(env, id);
    else if (before.open_notice_at) await Course.setOpenNoticeStatement(env.DB, id, null).run();
    const [was, now] = [saleOf(before), saleOf(after)];
    const statements = [];
    if (now.state === 'presale' && before.launch_date !== after.launch_date) {
        statements.push(...notice(env, { key: `course_date:${id}:${updatedAt}`, audience: 'course', course: id, ...say.courseDate(after, after.launch_date) }));
    }
    // Disponible sin precio todavía no se puede comprar: se avisa cuando lo tenga.
    const onSale = (sale) => ['presale', 'available'].includes(sale.state) && sale.price_cents !== null;
    if (onSale(now) && !onSale(was) && before.status !== 'archived') {
        statements.push(...notice(env, { key: `course_available:${id}:${schoolToday()}`, audience: 'leads', course: id, ...say.courseAvailable({ id, ...after }) }));
    }
    if (statements.length) await env.DB.batch(statements);
}

// ---------- Envíos del equipo ----------

const students = (total) => (total === 1 ? '1 persona' : `${total} personas`);

// A quién se le responde en el campus un mensaje del formulario: la cuenta con la que se escribió, y solo si dejó ese mismo
// correo (en una computadora compartida pudo escribir otra persona). La usa también el chat.
export async function feedbackPerson(env, id) {
    const item = await Feedback.find(env.DB, id);
    if (!item) throw notFound('Mensaje no encontrado.');
    const person = item.user_id ? await User.find(env.DB, item.user_id) : null;
    if (!person) throw conflict('Este mensaje se envió sin iniciar sesión: no se puede responder en el campus.');
    if (person.status !== 'active') throw conflict('Esta cuenta está desactivada: la persona no vería tu respuesta.');
    if ((item.email ?? '').toLowerCase() !== person.email.toLowerCase()) throw conflict('Quien escribió dejó otro correo, así que puede ser otra persona. Responde a ese correo.');
    return person;
}

async function resolve(env, data) {
    if (data.course && !(await Course.exists(env.DB, data.course))) throw badRequest('Ese curso ya no existe. Vuelve a cargar la página.', { field: 'course' });
    if (data.feedback) return { user: (await feedbackPerson(env, data.feedback)).id };
    if (data.audience !== 'user') return { user: null };
    const person = await User.findByEmail(env.DB, data.email);
    if (person?.status !== 'active') throw badRequest('No hay una cuenta activa con ese correo.', { field: 'email' });
    if (data.kind === 'news' && !person.marketing_opt_in) throw badRequest('Esta persona no aceptó recibir novedades. Mándalo como aviso solo si es sobre su cuenta o sus cursos.', { field: 'kind' });
    return { user: person.id };
}

// Devuelve { row, people, repeated }. Un segundo clic manda la misma `key`: no se envía otra vez.
export async function sendTeamNotice(env, staff, data, { confirmed = false } = {}) {
    const { user } = await resolve(env, data);
    const people = user ? 1 : await Notification.audienceCount(env.DB, { audience: data.audience, course: data.course, news: data.kind === 'news' });
    if (!people) throw badRequest('Nadie recibiría esta notificación: elige otro destino.', { field: 'audience' });
    if (!user && !confirmed) throw needsConfirmation(`La van a recibir ${students(people)}. ¿Enviarla?`, { people });
    const key = `team:${data.key}`;
    const { title_es, title_en, body_es, body_en, link, kind, event_on, event_time } = data;
    const results = await env.DB.batch([
        ...notice(env, { key, kind, user, course: data.course, feedback: data.feedback, by: staff.id, audience: user ? 'user' : data.audience, title_es, title_en, body_es, body_en, link, event_on, event_time }),
        ...(data.feedback && data.done ? [Feedback.setStatusStatement(env.DB, data.feedback, 'resolved')] : [])
    ]);
    return { row: await Notification.findByKey(env.DB, key), people: results[1].meta.changes || people, repeated: !results[0].meta.changes };
}

export async function withdrawNotice(env, staff, row) {
    const [saved] = await env.DB.batch(Notification.withdrawStatements(env.DB, row.id, staff.id, new Date().toISOString()));
    if (!saved.meta.changes) throw conflict('Esta notificación ya se había retirado.');
}
