// Modelo Enrollment (tabla enrollments): qué persona tiene acceso a qué curso y por qué.
export const ENROLLMENT_SOURCES = ['purchase', 'admin', 'scholarship', 'free'];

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
        const { results } = await db.prepare('SELECT e.*, c.title_es AS title, g.full_name AS granted_by_name FROM enrollments e JOIN courses c ON c.id = e.course_id LEFT JOIN users g ON g.id = e.granted_by WHERE e.user_id = ? ORDER BY e.granted_at').bind(userId).all();
        return results;
    },

    async countForCourse(db, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM enrollments WHERE course_id = ?').bind(courseId).first();
        return row.total;
    },

    // Devuelve false si la persona ya tenía acceso.
    async grant(db, userId, courseId, source, grantedBy) {
        const result = await db.prepare('INSERT OR IGNORE INTO enrollments (user_id, course_id, source, granted_by) VALUES (?, ?, ?, ?)').bind(userId, courseId, source, grantedBy).run();
        return result.meta.changes > 0;
    },

    async revoke(db, userId, courseId) {
        const result = await db.prepare('DELETE FROM enrollments WHERE user_id = ? AND course_id = ?').bind(userId, courseId).run();
        return result.meta.changes > 0;
    },

    countStatement: (db) => db.prepare('SELECT COUNT(*) AS total FROM enrollments'),
    topCoursesStatement: (db) => db.prepare('SELECT e.course_id AS id, c.title_es AS title, COUNT(*) AS total FROM enrollments e JOIN courses c ON c.id = e.course_id GROUP BY e.course_id ORDER BY total DESC LIMIT 5'),

    purchaseStatement:(db, userId, courseId, orderId) => db.prepare("INSERT OR IGNORE INTO enrollments (user_id, course_id, source, order_id) VALUES (?, ?, 'purchase', ?)").bind(userId, courseId, orderId),
    revokeOrderStatement: (db, orderId) => db.prepare("DELETE FROM enrollments WHERE order_id = ? AND source = 'purchase'").bind(orderId)
};
