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
import { Enrollment, seconds } from '../models/Enrollment.js';
import { Feedback } from '../models/Feedback.js';
import { Assignment } from '../models/Assignment.js';
import { CourseLead } from '../models/CourseLead.js';
import { isBuyable } from '../lib/buyable.js';
import { isOpen, opensOn } from '../policies/CourseWorkPolicy.js';
import { addDays, schoolDay } from '../../../site/js/coursework-rules.js';
import { REMIND_DAYS, isReminder } from '../../../site/js/schedule-rules.js';

const DAY = 24 * 60 * 60 * 1000;
// Hora en UTC a la que empieza un día en Costa Rica: a esa hora abre un Early Bird.
const dayStart = (date) => `${date}T06:00:00.000Z`;

// `only`: ['order', id, 'paid'] y las demás condiciones de Notification (WHEN). `before`: solo quien ya tenía el curso. `people`: ['due', …],
// si le llega solo a una parte (PEOPLE).
export const notice = (env, { key, user = null, course = null, feedback = null, by = null, audience = 'user', at = new Date().toISOString(), ...content }, only = [], { before = null, people = null } = {}) => Notification.statements(env.DB, {
    id: timedId(), event_key: key, audience, user_id: user, course_id: course, feedback_id: feedback, created_by: by, created_at: at, ...content
}, { when: only[0] ?? null, values: only.slice(1), before, only: people });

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

// Cada uno por su cuenta: si uno falla, los demás salen igual. «Vence mañana» no tendría otro día para enviarse.
export async function dailyNotices(env) {
    for (const work of [announceOpenCourses, announceNewLessons, announceDueTomorrow, announcePaymentsOpen, announceEndingAccess, remindIdle]) await work(env).catch((error) => console.error('Tarea diaria', work.name, error));
}

// El acceso a un curso comprado que está por terminar o terminó ayer. Una vez por persona, curso, fecha y momento.
export async function announceEndingAccess(env, now = Date.now()) {
    const day = 864e5;
    for (const [mark, from, until] of [['30', now + 7 * day, now + 30 * day], ['7', now, now + 7 * day], ['0', now - 2 * day, now]]) {
        for (const row of await Enrollment.expiring(env.DB, seconds(from), seconds(until))) {
            await env.DB.batch(notice(env, { key: `access_${mark}:${row.user_id}:${row.course_id}:${row.expires_at.slice(0, 10)}`, user: row.user_id, course: row.course_id, ...say.accessEnding(row, mark === '0') }));
        }
    }
}

// A quien dejó de estudiar se le recuerda en el campus: tras 14 días sin entrar, como mucho una vez cada 30 días y dos por curso.
export const COME_BACK = { idle: 14, every: 30, max: 2 };
export async function remindIdle(env, now = Date.now()) {
    const ago = (days) => new Date(now - days * 864e5).toISOString();
    const rows = await Enrollment.idle(env.DB, { idle: ago(COME_BACK.idle), recent: ago(COME_BACK.every), max: COME_BACK.max });
    for (const row of rows) await env.DB.batch(notice(env, { key: `come_back:${row.user_id}:${row.course_id}:${row.told + 1}`, user: row.user_id, course: row.course_id, at: new Date(now).toISOString(), ...say.comeBack(row) }));
    return rows.length;
}

// Quien pidió «Avísame» mientras los pagos estaban apagados se entera el día que se encienden: una sola vez por persona y curso.
export async function announcePaymentsOpen(env) {
    for (const course of (await CourseLead.pending(env.DB)).filter((row) => isBuyable(env, row))) {
        await env.DB.batch(notice(env, { key: `payments_open:${course.id}:${schoolToday()}`, audience: 'leads', course: course.id, ...say.courseAvailable(course) }, [], { people: ['untold'] }));
    }
}

// Tareas de los cursos que vencen mañana, solo a quien no las ha entregado. Una vez por tarea y fecha.
export async function announceDueTomorrow(env) {
    const tomorrow = addDays(schoolToday(), 1);
    const tasks = (await Assignment.published(env.DB)).filter((row) => isOpen(row) && (row.due_kind === 'date' ? row.due_on === tomorrow : row.due_kind === 'days'))
        .map((row) => ({ id: row.id, course: row.course_id, row, start: [schoolDay(row.published_at), opensOn(row)].filter(Boolean).sort().at(-1), days: row.due_kind === 'days' ? row.due_days : null }));
    if (!tasks.length) return;
    const due = await Notification.dueOn(env.DB, tasks.map(({ row, ...task }) => task), tomorrow);
    for (const { id, course, row, start, days } of tasks) {
        if (due.has(id)) await env.DB.batch(notice(env, { key: `assignment_due:${id}:${tomorrow}`, audience: 'course', course, ...say.assignmentDue(row) }, ['published', id], { people: ['due', id, start, days, tomorrow] }));
    }
}

// Lo que hay que avisar después de guardar un curso.
export async function courseChanged(env, id, before, after, updatedAt) {
    if (lessonsOpen(after)) await announceOpenCourses(env, id);
    else if (before.open_notice_at) await Course.setOpenNoticeStatement(env.DB, id, null).run();
    const now = saleOf(after);
    const statements = [];
    if (now.state === 'presale' && before.launch_date !== after.launch_date) {
        statements.push(...notice(env, { key: `course_date:${id}:${updatedAt}`, audience: 'course', course: id, ...say.courseDate(after, after.launch_date) }));
    }
    // Disponible sin precio, o con los pagos apagados, todavía no se puede comprar: se avisa cuando se pueda (announcePaymentsOpen).
    if (isBuyable(env, after) && !isBuyable(env, before) && before.status !== 'archived') {
        statements.push(...notice(env, { key: `course_available:${id}:${schoolToday()}`, audience: 'leads', course: id, ...say.courseAvailable({ id, ...after }) }));
    }
    if (statements.length) await env.DB.batch(statements);
}

// ---------- Envíos del equipo ----------

export const students = (total) => (total === 1 ? '1 persona' : `${total} personas`);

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

const daysAgo = (days) => new Date(Date.now() - days * DAY).toISOString();
// A quiénes, de una parte del curso o de todo el grupo, con los datos que pide PEOPLE en Notification.
export const recipientsOf = ({ segment, idle_days }) => (segment ? ['segment', segment, daysAgo(idle_days ?? 14), isReminder(segment) ? daysAgo(REMIND_DAYS) : null] : null);

// { people, skipped }: a cuántas personas les llegaría ahora y a cuántas no porque ya se les recordó esta semana.
export async function countPeople(env, { audience, course, kind, segment, idle_days }) {
    const news = kind === 'news';
    if (!segment) return { people: await Notification.audienceCount(env.DB, { audience, course, news }), skipped: 0 };
    const [, state, since, recent] = recipientsOf({ segment, idle_days });
    return Notification.segmentCount(env.DB, { course, news, segment: state, since, recent });
}

export function ensureOpenFor(segment, course, at = null) {
    if (segment && !lessonsOpen(course, at ? new Date(at) : undefined)) throw badRequest('Las clases de este curso no están abiertas: todavía nadie puede avanzar. Avisa a todos sus estudiantes.', { field: 'segment' });
}

// Comprueba el curso y la persona. `at`: cuándo sale, si se programa.
export async function resolveNotice(env, data, at = null) {
    const course = data.course ? await Course.find(env.DB, data.course) : null;
    if (data.course && !course) throw badRequest('Ese curso ya no existe. Vuelve a cargar la página.', { field: 'course' });
    ensureOpenFor(data.segment, course, at);
    if (data.feedback) return { user: (await feedbackPerson(env, data.feedback)).id };
    if (data.audience !== 'user') return { user: null };
    const person = await User.findByEmail(env.DB, data.email);
    if (person?.status !== 'active') throw badRequest('No hay una cuenta activa con ese correo.', { field: 'email' });
    if (data.kind === 'news' && !person.marketing_opt_in) throw badRequest('Esta persona no aceptó recibir novedades. Mándalo como aviso solo si es sobre su cuenta o sus cursos.', { field: 'kind' });
    return { user: person.id };
}

// Devuelve { row, people, repeated }. Un segundo clic manda la misma `key`: no se envía otra vez.
export async function sendTeamNotice(env, staff, data, { confirmed = false } = {}) {
    const { user } = await resolveNotice(env, data);
    const { people, skipped } = user ? { people: 1 } : await countPeople(env, data);
    const told = () => badRequest(`A todas esas personas ya se les recordó este curso en los últimos ${REMIND_DAYS} días.`, { field: 'segment' });
    if (!people && skipped) throw told();
    if (!people) throw badRequest('Nadie recibiría esta notificación: elige otro destino.', { field: 'audience' });
    if (!user && !confirmed) throw needsConfirmation(`La van a recibir ${students(people)}. ¿Enviarla?`, { people });
    const key = `team:${data.key}`;
    const { title_es, title_en, body_es, body_en, link, kind, event_on, event_time, segment, idle_days } = data;
    const results = await env.DB.batch([
        ...notice(env, { key, kind, user, course: data.course, feedback: data.feedback, by: staff.id, sender_name: kind === 'answer' ? null : staff.full_name, audience: user ? 'user' : data.audience, title_es, title_en, body_es, body_en, link, event_on, event_time, segment, idle_days }, [], { people: recipientsOf(data) }),
        ...(data.feedback && data.done ? Feedback.resolveStatements(env.DB, data.feedback, staff.id) : [])
    ]);
    const row = await Notification.findByKey(env.DB, key);
    if (!row) throw told(); // otra persona del equipo se lo recordó en ese mismo instante
    return { row, people: results[1].meta.changes || people, repeated: !results[0].meta.changes };
}

export async function withdrawNotice(env, staff, row) {
    const [saved] = await env.DB.batch(Notification.withdrawStatements(env.DB, row.id, staff.id, new Date().toISOString()));
    if (!saved.meta.changes) throw conflict('Esta notificación ya se había retirado.');
}
