// Modelo Course (tabla courses): acceso a datos y conversión de precios. Sin HTTP ni reglas del negocio.
import { Order } from './Order.js';

export const COURSE_STATUSES = ['draft', 'coming_soon', 'published', 'archived'];
export const COURSE_LEVELS = ['Inicial', 'Intermedio', 'Avanzado'];
export const COURSE_WAVES = ['A', 'B', 'C'];
// Estados que se muestran en el sitio público.
export const VISIBLE_STATUSES = ['published', 'coming_soon'];

const FIELDS = ['topic', 'status', 'level', 'price_cents', 'early_price_cents', 'launch_date', 'image', 'title_es', 'title_en', 'description_es', 'description_en', 'audience_es', 'audience_en', 'skills_es', 'skills_en', 'wave', 'position'];

export const Course = {
    find: (db, id) => db.prepare('SELECT * FROM courses WHERE id = ?').bind(id).first(),

    async exists(db, id) {
        return Boolean(await db.prepare('SELECT 1 FROM courses WHERE id = ?').bind(id).first());
    },

    async ids(db) {
        const { results } = await db.prepare('SELECT id FROM courses').all();
        return results.map((row) => row.id);
    },

    // Datos mínimos para vender o revisar el acceso.
    async findForSale(db, ids) {
        const { results } = await db.prepare('SELECT id, title_es, title_en, price_cents, early_price_cents, launch_date, currency, status, lessons_version FROM courses WHERE id IN (SELECT value FROM json_each(?))')
            .bind(JSON.stringify(ids)).all();
        return results;
    },

    // `lessons_no_english`: clases con la traducción por revisar. El título falta en un idioma o es igual en los dos, o el
    // resumen está solo en uno (needsTranslation en site/admin/core/course-missing.js).
    async allWithCounts(db) {
        const { results } = await db.prepare(`SELECT c.*,
                (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'published') AS lesson_count,
                (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'published' AND l.video_key IS NOT NULL) AS video_count,
                (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND (l.title_en = l.title_es OR l.title_es = '' OR l.title_en = '' OR (l.summary_es = '') <> (l.summary_en = ''))) AS lessons_no_english,
                (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enrollment_count
            FROM courses c ORDER BY c.position, c.title_es`).all();
        return results;
    },

    async archivedForUser(db, userId) {
        return (await Course.forUser(db, userId)).filter((course) => course.status === 'archived');
    },

    // Todos los cursos a los que la persona tiene acceso, en cualquier estado.
    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT c.* FROM courses c JOIN open_enrollments e ON e.course_id = c.id WHERE e.user_id = ? ORDER BY c.position, c.title_es').bind(userId).all();
        return results;
    },

    async visible(db) {
        const { results } = await db.prepare("SELECT * FROM courses WHERE status IN ('published', 'coming_soon') ORDER BY position, title_es").all();
        return results;
    },

    async countByStatus(db) {
        const { results } = await db.prepare('SELECT status, COUNT(*) AS total FROM courses GROUP BY status').all();
        return Object.fromEntries(results.map((row) => [row.status, row.total]));
    },

    async countByTopic(db, topic) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM courses WHERE topic = ?').bind(topic).first();
        return row.total;
    },

    // Ventas y matrículas: un curso con alguna de las dos no se borra, se archiva. Un pago sin terminar no es una venta.
    async salesCount(db, id) {
        const [orders, enrollments] = await db.batch([
            Order.countForCourseStatement(db, id),
            db.prepare('SELECT COUNT(*) AS total FROM enrollments WHERE course_id = ?').bind(id)
        ]);
        return orders.results[0].total + enrollments.results[0].total;
    },

    createStatement: (db, id, data) => db.prepare(`INSERT INTO courses (id, ${FIELDS.join(', ')}) VALUES (?, ${FIELDS.map(() => '?').join(', ')})`).bind(id, ...FIELDS.map((field) => data[field])),
    create: (db, id, data) => Course.createStatement(db, id, data).run(),

    // `version`: el updated_at que tenía el formulario. Si alguien guardó después, no cambia nada y devuelve null; si
    // no, la fecha nueva.
    async update(db, id, data, version = null) {
        const now = new Date().toISOString();
        const result = await db.prepare(`UPDATE courses SET ${FIELDS.map((field) => `${field} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)`)
            .bind(...FIELDS.map((field) => data[field]), now, id, version, version).run();
        return result.meta.changes ? now : null;
    },

    // Cursos cuya apertura todavía no se avisó (o solo ese), en cualquier estado.
    async openNotAnnounced(db, id = null) {
        const { results } = await db.prepare('SELECT * FROM courses WHERE open_notice_at IS NULL AND (?1 IS NULL OR id = ?1)').bind(id).all();
        return results;
    },
    // `at` marca la apertura como avisada; null la vuelve a dejar pendiente (el curso se cerró).
    setOpenNoticeStatement: (db, id, at) => db.prepare('UPDATE courses SET open_notice_at = ?1 WHERE id = ?2 AND (open_notice_at IS NULL) = (?1 IS NOT NULL)').bind(at, id),

    // Los de un pedido, con su título en los dos idiomas y lo necesario para saber si ya abrieron.
    async forOrder(db, orderId) {
        const { results } = await db.prepare('SELECT c.id, c.title_es, c.title_en, c.status, c.price_cents, c.early_price_cents, c.launch_date FROM order_items i JOIN courses c ON c.id = i.course_id WHERE i.order_id = ? ORDER BY c.position, c.title_es').bind(orderId).all();
        return results;
    },

    async delete(db, id) {
        const [, result] = await db.batch([Order.deleteUnfinishedForCourseStatement(db, id), db.prepare('DELETE FROM courses WHERE id = ?').bind(id)]);
        return result.meta.changes;
    },

    // Para lotes atómicos: al cambiar el tema de una escuela, sus cursos se mueven con ella.
    moveTopicStatement: (db, from, to) => db.prepare('UPDATE courses SET topic = ? WHERE topic = ?').bind(to, from),

    serialize: (row) => ({ ...row, price: row.price_cents === null ? null : row.price_cents / 100, early_price: row.early_price_cents === null || row.early_price_cents === undefined ? null : row.early_price_cents / 100 })
};
