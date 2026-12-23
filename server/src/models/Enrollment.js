// Modelo Enrollment (tabla enrollments): qué persona tiene acceso a qué curso y por qué.
import { matchesWords, where, words } from './search.js';
import { progressColumns } from './Account.js';
export const ENROLLMENT_SOURCES = ['purchase', 'admin', 'scholarship', 'free'];

// Estudiantes de un curso (el «?» es el curso), con su avance y su certificado.
export const STUDENTS = `(SELECT u.id, u.full_name, u.email, u.status, u.language, e.source, e.granted_at, ${progressColumns('e.user_id', 'e.course_id')}, c.id AS folio, c.revoked_at
    FROM enrollments e JOIN users u ON u.id = e.user_id LEFT JOIN certificates c ON c.user_id = e.user_id AND c.course_id = e.course_id WHERE e.course_id = ?) s`;
// Cómo va cada uno. El «?» es desde cuándo cuenta como «avanzando»; quien no completa una clase desde antes está detenido.
const STATE = "CASE WHEN s.done = 0 THEN 'not_started' WHEN s.done >= s.lessons THEN 'finished' WHEN s.last_at >= ? THEN 'active' ELSE 'stalled' END";
const STUDENT_SORTS = { recent: 's.granted_at DESC', name: 's.full_name COLLATE NOCASE', progress: 's.done DESC', last: 's.last_at DESC' };

export const Enrollment = {
    async exists(db, userId, courseId) {
        if (!userId) return false;
        return Boolean(await db.prepare('SELECT 1 AS ok FROM enrollments WHERE user_id = ? AND course_id = ?').bind(userId, courseId).first());
    },

    async courseIds(db, userId) {
        if (!userId) return new Set();
        const { results } = await db.prepare('SELECT course_id FROM enrollments WHERE user_id = ?').bind(userId).all();
        return new Set(results.map((row) => row.course_id));
    },

    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT course_id, source, order_id, granted_at FROM enrollments WHERE user_id = ? ORDER BY granted_at').bind(userId).all();
        return results;
    },

    // Con el título del curso y quién dio el acceso (panel).
    async forUserDetailed(db, userId) {
        const { results } = await db.prepare('SELECT e.*, c.title_es AS title, c.title_en, g.full_name AS granted_by_name FROM enrollments e JOIN courses c ON c.id = e.course_id LEFT JOIN users g ON g.id = e.granted_by WHERE e.user_id = ? ORDER BY e.granted_at').bind(userId).all();
        return results;
    },

    async countForCourse(db, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM enrollments WHERE course_id = ?').bind(courseId).first();
        return row.total;
    },

    // Filtros de los estudiantes de un curso y de su descarga (studentListRequest en requests/lists.js).
    studentFilter: (data) => where([[data.q, matchesWords(['s.full_name', 's.email']), words(data.q)], [data.state, `${STATE} = ?`, data.since, data.state]]),

    async students(db, { course, sort = 'recent', limit, offset, ...data }) {
        const { where: filter, binds } = Enrollment.studentFilter(data);
        const [rows, total] = await db.batch([
            db.prepare(`SELECT s.*, ${STATE} AS state FROM ${STUDENTS} ${filter} ORDER BY ${STUDENT_SORTS[sort]}, s.id LIMIT ${limit} OFFSET ${offset}`).bind(data.since, course, ...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM ${STUDENTS} ${filter}`).bind(course, ...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    // Cuántos hay de cada uno, sin nombres.
    async studentTotals(db, course, since) {
        const { results } = await db.prepare(`SELECT ${STATE} AS state, COUNT(*) AS total FROM ${STUDENTS} GROUP BY 1`).bind(since, course).all();
        const totals = { total: 0, not_started: 0, active: 0, stalled: 0, finished: 0 };
        for (const row of results) { totals[row.state] = row.total; totals.total += row.total; }
        return totals;
    },

    // No cambia nada si la persona ya tenía acceso.
    grantStatement: (db, userId, courseId, source, grantedBy, at) => db.prepare('INSERT OR IGNORE INTO enrollments (user_id, course_id, source, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)').bind(userId, courseId, source, grantedBy, at),
    revokeStatement: (db, userId, courseId) => db.prepare('DELETE FROM enrollments WHERE user_id = ? AND course_id = ?').bind(userId, courseId),

    // Cursos que la persona pierde si se reembolsa este pedido: los que tiene por él y no pagó también en otro.
    async lostWithRefund(db, orderId) {
        const { results } = await db.prepare(`SELECT e.course_id FROM enrollments e WHERE e.order_id = ?1 AND e.source = 'purchase' AND NOT EXISTS (
            SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.status = 'paid' AND o.id <> ?1 AND o.user_id = e.user_id AND i.course_id = e.course_id)`).bind(orderId).all();
        return new Set(results.map((row) => row.course_id));
    },

    countStatement: (db) => db.prepare('SELECT COUNT(*) AS total FROM enrollments'),
    topCoursesStatement: (db) => db.prepare('SELECT e.course_id AS id, c.title_es AS title, c.title_en, COUNT(*) AS total FROM enrollments e JOIN courses c ON c.id = e.course_id GROUP BY e.course_id ORDER BY total DESC LIMIT 5'),

    // El acceso de una compra: solo si el pedido quedó pagado (va en el mismo lote que lo marca).
    purchaseStatement: (db, userId, courseId, orderId) => db.prepare(`INSERT OR IGNORE INTO enrollments (user_id, course_id, source, order_id)
        SELECT ?1, ?2, 'purchase', ?3 WHERE EXISTS (SELECT 1 FROM orders WHERE id = ?3 AND status = 'paid')`).bind(userId, courseId, orderId),
    // Si la persona pagó ese mismo curso en otro pedido que sigue pagado, conserva el acceso por ese otro.
    keepFromOtherOrdersStatement: (db, orderId) => db.prepare(`INSERT OR IGNORE INTO enrollments (user_id, course_id, source, order_id)
        SELECT o.user_id, i.course_id, 'purchase', o.id FROM orders o JOIN order_items i ON i.order_id = o.id
        WHERE o.status = 'paid' AND o.id <> ?1 AND o.user_id = (SELECT user_id FROM orders WHERE id = ?1)
            AND i.course_id IN (SELECT course_id FROM order_items WHERE order_id = ?1)`).bind(orderId),
    revokeOrderStatement: (db, orderId) => db.prepare("DELETE FROM enrollments WHERE order_id = ? AND source = 'purchase'").bind(orderId)
};
