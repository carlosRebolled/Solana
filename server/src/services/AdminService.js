// Lecturas y operaciones del panel que combinan varias tablas: cifras del inicio, ficha de un curso o
// de una persona, ajustes, exportaciones y limpieza diaria.
import { Notification } from '../models/Notification.js';
import { ScheduledNotice } from '../models/ScheduledNotice.js';
import { badRequest, notFound } from '../lib/http.js';
import { abilities } from '../policies/StaffPolicy.js';
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { LessonFile } from '../models/LessonFile.js';
import { LessonCaption } from '../models/LessonCaption.js';
import { LessonQuestion } from '../models/LessonQuestion.js';
import { LearningPath } from '../models/LearningPath.js';
import { Feedback } from '../models/Feedback.js';
import { setsAside } from './TeamService.js';
import { Enrollment } from '../models/Enrollment.js';
import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { Setting } from '../models/Setting.js';
import { Session, AuthAttempt } from '../models/Session.js';
import { PasswordReset, LessonProgress } from '../models/Account.js';
import { Report } from '../models/Report.js';
import { MailLog } from '../models/MailLog.js';
import { AuditLog } from '../models/AuditLog.js';
import { Identity, OAuthState } from '../models/Identity.js';
import { Certificate } from '../models/Certificate.js';
import { PathRecord } from '../models/PathRecord.js';
import { Agreement } from '../models/Agreement.js';
import { SentMail } from '../models/SentMail.js';
import { responseTimes } from '../models/ResponseTime.js';
import { PersonNote } from '../models/PersonNote.js';
import { mailStatus } from '../lib/mail.js';
import { paypalEnabled } from '../lib/paypal.js';
import { canPay } from '../lib/buyable.js';
import { withoutFaqTexts } from '../../../site/js/home-content.js';
import { adminSummary } from './RewardService.js';
import { settleCharge } from './CheckoutService.js';
import { CourseLead } from '../models/CourseLead.js';
import { saleOf } from '../lib/courseSale.js';
import { Submission } from '../models/Submission.js';

const DAY = 864e5;

const RECENT = 6;
async function recentWork(db, user) {
    if (!abilities.audit(user)) return AuditLog.recentFor(db, user.id, RECENT);
    const rows = await AuditLog.page(db, { limit: RECENT, offset: 0 });
    return rows.map(({ id, at, action, target, target_name, target_name_en, detail, full_name, user_label }) => ({ id, at, action, target, target_name, target_name_en, detail, author: full_name ?? user_label }));
}

// Cifras del inicio del panel. Las de ventas solo se calculan para quien puede verlas. `days`: cuántos días cuentan los ingresos,
// las cuentas y los accesos nuevos; cada cifra trae también la del periodo anterior, igual de largo.
export async function dashboard(env, user, days = 30) {
    const db = env.DB;
    const [since, before] = [1, 2].map((times) => new Date(Date.now() - times * days * DAY).toISOString());
    const [courses, lessons, messages, completedLessons, recent, coursework] = await Promise.all([
        Course.countByStatus(db), Lesson.publishedVideoStats(db), Feedback.counts(db, setsAside(user)), LessonProgress.count(db), recentWork(db, user), Submission.waiting(db)
    ]);
    // `messages`: cuántos esperan respuesta y desde cuándo. `recent`: lo último que hizo esta persona o, con el permiso del
    // registro, todo el equipo. `coursework`: cuántas entregas faltan por revisar y desde cuándo.
    const base = { coursework, courses, lessons, newFeedback: messages.new, messages, completedLessons, recent };
    if (!abilities.sales(user)) return base;
    // Correos de las últimas 24 horas frente al límite diario (solo administración).
    base.mail = await mailStatus(env);
    // Cuánto tarda el equipo en responder, en el mismo periodo.
    base.response = await responseTimes(db, since);

    const [students, revenue, demoRevenue, enrollments, daily, topCourses, recentOrders] = await db.batch([
        User.studentStatement(db, since, before),
        ...Order.salesStatements(db, since, before),
        Enrollment.countStatement(db, since, before),
        Order.dailyStatement(db, since),
        Enrollment.topCoursesStatement(db),
        Order.recentStatement(db)
    ]);
    const paid = revenue.results[0];
    // Cursos a la venta con interesados a los que todavía no se les avisó. Si `paymentsOpen` es falso nadie puede pagar todavía: no
    // hay que avisarles, sino esperar a que se enciendan los pagos.
    const waiting = (await CourseLead.pending(db)).filter((course) => ['available', 'presale'].includes(saleOf(course).state) && saleOf(course).price_cents !== null);
    return {
        ...base,
        days,
        paymentsOpen: canPay(env),
        pendingNotices: waiting.map((course) => ({ course: course.id, title: course.title_es, title_en: course.title_en, total: course.total })),
        students: students.results[0],
        // Los pagos de demostración se cuentan aparte para no inflar las ventas reales.
        revenue: { orders: paid.orders, total: paid.total / 100, recent: paid.recent / 100, recentOrders: paid.recent_orders, previous: paid.previous / 100, previousOrders: paid.previous_orders },
        demoRevenue: { orders: demoRevenue.results[0].orders, total: demoRevenue.results[0].total / 100 },
        enrollments: enrollments.results[0].total,
        access: { recent: enrollments.results[0].recent, previous: enrollments.results[0].previous },
        daily: daily.results.map((row) => ({ day: row.day, orders: row.orders, total: row.total / 100 })),
        topCourses: topCourses.results,
        recentOrders: recentOrders.results.map((row) => ({ ...row, total: row.total_cents / 100, refunded: row.refunded_cents / 100 }))
    };
}

export async function courseDetail(env, id) {
    const course = await Course.find(env.DB, id);
    if (!course) throw notFound('Curso no encontrado.');
    const [lessons, enrollments, completions] = await Promise.all([
        Lesson.forCourse(env.DB, id), Enrollment.countForCourse(env.DB, id), LessonProgress.completionsForCourse(env.DB, id)
    ]);
    const ids = lessons.map((lesson) => lesson.id);
    const [files, captions, questions] = await Promise.all([LessonFile.forLessons(env.DB, ids), LessonCaption.forLessons(env.DB, ids), LessonQuestion.countsFor(env.DB, ids)]);
    return { course: Course.serialize(course), lessons: lessons.map((lesson) => ({ ...lesson, files: files.get(lesson.id) ?? [], captions: captions.get(lesson.id) ?? [], questions: questions.get(lesson.id) ?? 0 })), enrollments, completions };
}

// Desde cuándo se cuenta el trabajo de una persona del equipo: los últimos 30 días.
export const workSince = () => new Date(Date.now() - 30 * DAY).toISOString();

// Lo que hizo en el panel una persona del equipo.
async function teamWork(db, id) {
    const [counts, recent] = await Promise.all([User.work(db, id, workSince()), AuditLog.page(db, { user: id, limit: 10, offset: 0 })]);
    return { ...counts, recent: recent.map(({ id: entry, at, action, target, target_name, target_name_en, detail }) => ({ id: entry, at, action, target, target_name, target_name_en, detail })) };
}

export async function userDetail(env, id) {
    const user = await User.find(env.DB, id);
    if (!user) throw notFound('Persona no encontrada.');
    const [enrollments, orders, sessions, progress, feedback, credits, identities, certificates, scholarships, mails, leads, work, notes] = await Promise.all([
        Enrollment.forUserDetailed(env.DB, id), Order.forUser(env.DB, id), Session.forUser(env.DB, id),
        LessonProgress.forUser(env.DB, id), Feedback.recentForUser(env.DB, id), adminSummary(env, id), Identity.forUser(env.DB, id),
        Certificate.forUser(env.DB, id), Agreement.forUser(env.DB, id), SentMail.forEmail(env.DB, user.email), CourseLead.forPerson(env.DB, id, user.email),
        user.role === 'student' ? null : teamWork(env.DB, id), PersonNote.forUser(env.DB, id)
    ]);
    const seen = sessions.reduce((last, session) => (session.last_seen_at > last ? session.last_seen_at : last), user.last_login_at ?? '');
    return {
        user: User.toAdmin({ ...user, seen_at: seen || null }),
        enrollments,
        orders: orders.map((row) => ({ ...row, total: row.total_cents / 100 })),
        sessions,
        progress,
        feedback,
        credits,
        // Servicios con los que entra (inicio rápido).
        identities,
        certificates: [...certificates.map(Certificate.toPublic), ...(await PathRecord.forUser(env.DB, id)).map(PathRecord.toPublic)],
        // Becas de convenios que usó.
        scholarships,
        // Correos que le envió el equipo y cursos de los que pidió aviso.
        mails,
        leads,
        // Notas internas del equipo: la persona no las ve.
        notes,
        ...(work ? { work } : {})
    };
}

// La ruta de la portada debe existir (regla que depende del estado; la forma la revisa el request).
export async function saveSetting(env, user, key, value) {
    if (key === 'salesPage' && !(await LearningPath.exists(env.DB, value.path))) throw badRequest('La ruta de la portada no existe.', { field: 'path' });
    // Las preguntas tenían sus textos entre los del sitio: al guardarlas como lista, o al volver a las originales, esos cambios ya no cuentan.
    const texts = key === 'faq' ? [Setting.saveStatement(env.DB, 'texts', withoutFaqTexts((await Setting.all(env.DB)).texts), user.id)] : [];
    await env.DB.batch([Setting.saveStatement(env.DB, key, value, user.id), ...texts]);
}

// ---------- Descargas (site/js/csv.js y, en Excel, site/admin/core/xlsx.js) ----------

// Con los mismos filtros que la lista. `language`: el de los encabezados y valores.
export const exportRows = (env, kind, filters = {}, language = 'es') => Report.rows(env.DB, kind, filters, language);

// ---------- Limpieza diaria (cron) ----------

// Sesiones vencidas, intentos viejos, enlaces vencidos y pedidos pendientes de más de un día.
// Mensajes, chats, notas y llamadas se guardan 24 meses, como dice la política de privacidad. Los archivos del chat se borran después de R2
// (sweepFiles). Las opiniones publicadas y los correos enviados no entran aquí.
const KEEP_CONVERSATIONS = 730 * DAY;
const oldConversations = (db, before) => [
    db.prepare('INSERT OR IGNORE INTO file_trash (key) SELECT f.storage_key FROM chat_files f JOIN chats c ON c.id = f.chat_id WHERE f.created_at < ?1 OR c.last_at < ?1').bind(before),
    ...['chat_messages', 'feedback', 'team_notes', 'person_notes'].map((table) => db.prepare(`DELETE FROM ${table} WHERE created_at < ?`).bind(before)),
    db.prepare('DELETE FROM chats WHERE last_at < ?').bind(before),
    db.prepare('DELETE FROM calls WHERE active = 0 AND updated_at < ?').bind(before)
];

export async function dailyCleanup(env) {
    const now = new Date().toISOString();
    const day = new Date(Date.now() - DAY).toISOString();
    // Cobros de los que nunca llegó la respuesta final: se le pregunta a PayPal cómo quedaron.
    for (const order of paypalEnabled(env) ? await Order.staleCharges(env.DB, day) : []) {
        await settleCharge(env, order).catch((error) => console.error('Cobro sin resolver', order.id, error));
    }
    await env.DB.batch([
        Session.deleteExpiredStatement(env.DB, now),
        AuthAttempt.deleteOlderStatement(env.DB, day),
        PasswordReset.deleteExpiredStatement(env.DB, now),
        OAuthState.deleteExpiredStatement(env.DB, now),
        Order.cancelAbandonedStatement(env.DB, day),
        // El contador del panel solo mira 24 horas; se guardan 90 días por si hay que revisar algo.
        MailLog.deleteOlderStatement(env.DB, new Date(Date.now() - 90 * DAY).toISOString()),
        ScheduledNotice.deleteOlderStatement(env.DB, new Date(Date.now() - 365 * DAY).toISOString()),
        Notification.deleteOlderStatement(env.DB, new Date(Date.now() - 365 * DAY).toISOString()),
        ...oldConversations(env.DB, new Date(Date.now() - KEEP_CONVERSATIONS).toISOString())
    ]);
}
