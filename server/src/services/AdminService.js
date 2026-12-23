// Lecturas y operaciones del panel que combinan varias tablas: cifras del inicio, ficha de un curso o
// de una persona, ajustes, exportaciones y limpieza diaria.
import { Notification } from '../models/Notification.js';
import { badRequest, notFound } from '../lib/http.js';
import { abilities } from '../policies/StaffPolicy.js';
import { Course } from '../models/Course.js';
import { Lesson } from '../models/Lesson.js';
import { LessonFile } from '../models/LessonFile.js';
import { LearningPath } from '../models/LearningPath.js';
import { Feedback } from '../models/Feedback.js';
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
import { Agreement } from '../models/Agreement.js';
import { SentMail } from '../models/SentMail.js';
import { usedFilters } from '../requests/lists.js';
import { mailStatus } from '../lib/mail.js';
import { paypalEnabled } from '../lib/paypal.js';
import { adminSummary } from './RewardService.js';
import { settleCharge } from './CheckoutService.js';
import { CourseLead } from '../models/CourseLead.js';
import { saleOf } from '../lib/courseSale.js';

const DAY = 864e5;

const RECENT = 6;
async function recentWork(db, user) {
    if (!abilities.audit(user)) return AuditLog.recentFor(db, user.id, RECENT);
    const rows = await AuditLog.page(db, { limit: RECENT, offset: 0 });
    return rows.map(({ id, at, action, target, target_name, target_name_en, detail, full_name, user_label }) => ({ id, at, action, target, target_name, target_name_en, detail, author: full_name ?? user_label }));
}

// Cifras del inicio del panel. Las de ventas solo se calculan para quien puede verlas.
export async function dashboard(env, user) {
    const db = env.DB;
    const since30 = new Date(Date.now() - 30 * DAY).toISOString();
    const [courses, lessons, messages, completedLessons, recent] = await Promise.all([
        Course.countByStatus(db), Lesson.publishedVideoStats(db), Feedback.counts(db), LessonProgress.count(db), recentWork(db, user)
    ]);
    // `messages`: cuántos esperan respuesta y desde cuándo. `recent`: lo último que hizo esta persona o, con el permiso del
    // registro, todo el equipo.
    const base = { courses, lessons, newFeedback: messages.new, messages, completedLessons, recent };
    if (!abilities.sales(user)) return base;
    // Correos de las últimas 24 horas frente al límite diario (solo administración).
    base.mail = await mailStatus(env);

    const [students, revenue, demoRevenue, enrollments, daily, topCourses, recentOrders] = await db.batch([
        User.studentStatement(db, since30),
        ...Order.salesStatements(db, since30),
        Enrollment.countStatement(db),
        Order.dailyStatement(db, since30),
        Enrollment.topCoursesStatement(db),
        Order.recentStatement(db)
    ]);
    const paid = revenue.results[0];
    // Cursos que ya se pueden comprar y tienen interesados a los que todavía no se les avisó.
    const waiting = (await CourseLead.pending(db)).filter((course) => ['available', 'presale'].includes(saleOf(course).state) && saleOf(course).price_cents !== null);
    return {
        ...base,
        pendingNotices: waiting.map((course) => ({ course: course.id, title: course.title_es, title_en: course.title_en, total: course.total })),
        students: students.results[0],
        // Los pagos de demostración se cuentan aparte para no inflar las ventas reales.
        revenue: { orders: paid.orders, total: paid.total / 100, recent: paid.recent / 100 },
        demoRevenue: { orders: demoRevenue.results[0].orders, total: demoRevenue.results[0].total / 100 },
        enrollments: enrollments.results[0].total,
        daily: daily.results.map((row) => ({ day: row.day, orders: row.orders, total: row.total / 100 })),
        topCourses: topCourses.results,
        recentOrders: recentOrders.results.map((row) => ({ ...row, total: row.total_cents / 100 }))
    };
}

export async function courseDetail(env, id) {
    const course = await Course.find(env.DB, id);
    if (!course) throw notFound('Curso no encontrado.');
    const [lessons, enrollments, completions] = await Promise.all([
        Lesson.forCourse(env.DB, id), Enrollment.countForCourse(env.DB, id), LessonProgress.completionsForCourse(env.DB, id)
    ]);
    const files = await LessonFile.forLessons(env.DB, lessons.map((lesson) => lesson.id));
    return { course: Course.serialize(course), lessons: lessons.map((lesson) => ({ ...lesson, files: files.get(lesson.id) ?? [] })), enrollments, completions };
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
    const [enrollments, orders, sessions, progress, feedback, credits, identities, certificates, scholarships, mails, leads, work] = await Promise.all([
        Enrollment.forUserDetailed(env.DB, id), Order.forUser(env.DB, id), Session.forUser(env.DB, id),
        LessonProgress.forUser(env.DB, id), Feedback.recentForUser(env.DB, id), adminSummary(env, id), Identity.forUser(env.DB, id),
        Certificate.forUser(env.DB, id), Agreement.forUser(env.DB, id), SentMail.forEmail(env.DB, user.email), CourseLead.forPerson(env.DB, id, user.email),
        user.role === 'student' ? null : teamWork(env.DB, id)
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
        certificates: certificates.map(Certificate.toPublic),
        // Becas de convenios que usó.
        scholarships,
        // Correos que le envió el equipo y cursos de los que pidió aviso.
        mails,
        leads,
        ...(work ? { work } : {})
    };
}

// La ruta de la portada debe existir (regla que depende del estado; la forma la revisa el request).
export async function saveSetting(env, user, key, value) {
    if (key === 'salesPage' && !(await LearningPath.exists(env.DB, value.path))) throw badRequest('La ruta de la portada no existe.', { field: 'path' });
    await Setting.save(env.DB, key, value, user.id);
}

// ---------- Exportaciones CSV (site/js/csv.js) ----------

// Con los mismos filtros que la lista. Los mensajes los filtra su propio modelo. `language`: el de los encabezados y valores.
export async function exportRows(env, kind, filters = {}, language = 'es') {
    if (kind === 'feedback' && Object.keys(usedFilters(filters)).length) return (await Feedback.page(env.DB, { ...filters, limit: -1, offset: 0 })).rows;
    return Report.rows(env.DB, kind, filters, language);
}

// ---------- Limpieza diaria (cron) ----------

// Sesiones vencidas, intentos viejos, enlaces vencidos y pedidos pendientes de más de un día.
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
        Notification.deleteOlderStatement(env.DB, new Date(Date.now() - 365 * DAY).toISOString())
    ]);
}
