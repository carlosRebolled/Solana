// Modelo Enrollment (tabla enrollments): qué persona tiene acceso a qué curso y por qué.
import { matchesWords, where, words } from './search.js';
import { progressColumns } from './Account.js';
import { ACCESS_MONTHS } from '../../../site/js/access-period.js';
// Un acceso propio (compra, beca o dado por Solara) toma el lugar del que daba una organización: ya no se pierde al salir del equipo.
export const OWN_ACCESS = `ON CONFLICT (user_id, course_id) DO UPDATE SET source = excluded.source, order_id = excluded.order_id, granted_by = excluded.granted_by, granted_at = excluded.granted_at, organization_id = NULL
    WHERE enrollments.organization_id IS NOT NULL`;

// Con el formato de las fechas que calcula la base de datos (sin milisegundos), para poder compararlas.
export const seconds = (at = Date.now()) => new Date(at).toISOString().replace(/\.\d+Z$/, 'Z');

export const ENROLLMENT_SOURCES = ['purchase', 'admin', 'scholarship', 'free'];

// Estudiantes de un curso (el «?» es el curso), con su avance y su certificado.
export const STUDENTS = `(SELECT u.id, u.full_name, u.email, u.status, u.language, e.source, e.granted_at, ${progressColumns('e.user_id', 'e.course_id')}, c.id AS folio, c.revoked_at
    FROM enrollments e JOIN users u ON u.id = e.user_id LEFT JOIN certificates c ON c.user_id = e.user_id AND c.course_id = e.course_id WHERE e.course_id = ?) s`;
// Cómo va cada uno. El «?» es desde cuándo cuenta como «avanzando»; quien no completa una clase desde antes está detenido.
// La usa también Notification para avisar solo a una parte del curso.
export const stateSql = (since) => `CASE WHEN s.done = 0 THEN 'not_started' WHEN s.done >= s.lessons THEN 'finished' WHEN s.last_at >= ${since} THEN 'active' ELSE 'stalled' END`;
const STATE = stateSql('?');
// La clase que le sigue a cada persona: la primera que no ha completado (vacío si ya las hizo todas). `user` y `course` son columnas.
const nextPosition = (user, course) => `(SELECT MIN(l.position) FROM lessons l WHERE l.course_id = ${course} AND l.status = 'published'
    AND NOT EXISTS (SELECT 1 FROM lesson_progress p WHERE p.user_id = ${user} AND p.course_id = l.course_id AND p.position = l.position))`;
const STUDENT_SORTS = { recent: 's.granted_at DESC', name: 's.full_name COLLATE NOCASE', progress: 's.done DESC', last: 's.last_at DESC' };

export const Enrollment = {
    async exists(db, userId, courseId) {
        if (!userId) return false;
        return Boolean(await db.prepare('SELECT 1 AS ok FROM open_enrollments WHERE user_id = ? AND course_id = ?').bind(userId, courseId).first());
    },

    // Cuándo obtuvo el curso, o null si no lo tiene.
    async grantedAt(db, userId, courseId) {
        return (await db.prepare('SELECT granted_at FROM open_enrollments WHERE user_id = ? AND course_id = ?').bind(userId, courseId).first())?.granted_at ?? null;
    },

    async courseIds(db, userId) {
        if (!userId) return new Set();
        const { results } = await db.prepare('SELECT course_id FROM open_enrollments WHERE user_id = ?').bind(userId).all();
        return new Set(results.map((row) => row.course_id));
    },

    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT course_id, source, order_id, granted_at, organization_id, expires_at FROM open_enrollments WHERE user_id = ? ORDER BY granted_at').bind(userId).all();
        return results;
    },

    // Compras cuyos 12 meses terminaron: el avance y los certificados siguen, las clases se abren otra vez con una extensión.
    async expired(db, userId) {
        if (!userId) return [];
        const { results } = await db.prepare('SELECT course_id, expires_at FROM enrollment_periods WHERE user_id = ? AND expires_at <= ? ORDER BY expires_at DESC').bind(userId, seconds()).all();
        return results;
    },

    // Quien dejó un curso a medias (o sin empezar) desde `idle`: ni una clase, ni una entrega, ni una visita al campus. No cuenta a quien
    // estudia con una organización (tiene los recordatorios de su equipo), a quien acaba de recibir otro aviso de ese curso ni a quien ya se le recordó: uno desde `recent` y `max` por curso.
    async idle(db, { idle, recent, max, limit = 300 }) {
        const { results } = await db.prepare(`SELECT s.* FROM (SELECT e.user_id, e.course_id, e.granted_at, c.title_es, c.title_en, ${progressColumns('e.user_id', 'e.course_id')},
                (SELECT COUNT(*) FROM notifications n WHERE n.event_key LIKE 'come_back:' || e.user_id || ':' || e.course_id || ':%') AS told
            FROM open_enrollments e JOIN users u ON u.id = e.user_id AND u.status = 'active' AND u.role = 'student' JOIN courses c ON c.id = e.course_id AND c.status = 'published'
            WHERE e.organization_id IS NULL AND e.granted_at < ?1
                AND NOT EXISTS (SELECT 1 FROM sessions x WHERE x.user_id = e.user_id AND x.last_seen_at >= ?1)
                AND NOT EXISTS (SELECT 1 FROM submissions w WHERE w.user_id = e.user_id AND w.updated_at >= ?1)
                AND NOT EXISTS (SELECT 1 FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id WHERE r.user_id = e.user_id AND n.course_id = e.course_id AND n.created_at >= ?1)
                AND NOT EXISTS (SELECT 1 FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id WHERE r.user_id = e.user_id AND n.created_at >= ?2
                    AND (n.event_key LIKE 'come_back:%' OR (n.course_id = e.course_id AND n.segment IN ('not_started', 'stalled'))))) s
            WHERE s.lessons > 0 AND s.done < s.lessons AND (s.last_at IS NULL OR s.last_at < ?1) AND s.told < ?3 ORDER BY s.last_at IS NULL, s.last_at DESC LIMIT ?4`).bind(idle, recent, max, limit).all();
        // Un solo aviso por persona, del curso que dejó más recientemente.
        return [...new Map(results.reverse().map((row) => [row.user_id, row])).values()];
    },

    // Accesos que vencen entre dos momentos, con los títulos para el aviso.
    async expiring(db, from, until) {
        const { results } = await db.prepare(`SELECT e.user_id, e.course_id, e.expires_at, c.title_es, c.title_en FROM enrollment_periods e JOIN courses c ON c.id = e.course_id
            JOIN users u ON u.id = e.user_id WHERE u.status = 'active' AND e.expires_at > ? AND e.expires_at <= ? ORDER BY e.expires_at LIMIT 500`).bind(from, until).all();
        return results;
    },

    // Con el título del curso y quién dio el acceso (panel).
    async forUserDetailed(db, userId) {
        const { results } = await db.prepare('SELECT e.*, c.title_es AS title, c.title_en, g.full_name AS granted_by_name, o.name AS organization_name FROM enrollment_periods e JOIN courses c ON c.id = e.course_id LEFT JOIN users g ON g.id = e.granted_by LEFT JOIN organizations o ON o.id = e.organization_id WHERE e.user_id = ? ORDER BY e.granted_at').bind(userId).all();
        return results;
    },

    async countForCourse(db, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM enrollments WHERE course_id = ?').bind(courseId).first();
        return row.total;
    },

    // Filtros de los estudiantes de un curso y de su descarga (studentListRequest en requests/lists.js).
    // `emails`: falso si quien busca no puede ver correos; entonces tampoco encuentra por ellos.
    studentFilter: (data) => where([[data.q, matchesWords(data.emails === false ? ['s.full_name'] : ['s.full_name', 's.email']), words(data.q)], [data.state, `${STATE} = ?`, data.since, data.state]]),

    async students(db, { course, sort = 'recent', limit, offset, ...data }) {
        const { where: filter, binds } = Enrollment.studentFilter(data);
        const [rows, total] = await db.batch([
            db.prepare(`SELECT s.*, ${STATE} AS state, ${nextPosition('s.id', '?')} AS next_position FROM ${STUDENTS} ${filter} ORDER BY ${STUDENT_SORTS[sort]}, s.id LIMIT ${limit} OFFSET ${offset}`).bind(data.since, course, course, ...binds),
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

    // Cada clase del curso, con cuántos de sus estudiantes la completaron y cuántos de los detenidos la tienen como siguiente. Sin nombres.
    async lessonReach(db, course, since) {
        const [lessons, waiting] = await db.batch([
            db.prepare(`SELECT l.id, l.position, l.title_es, l.title_en, (SELECT COUNT(*) FROM lesson_progress p JOIN enrollments e ON e.user_id = p.user_id AND e.course_id = p.course_id
                WHERE p.course_id = l.course_id AND p.position = l.position) AS done FROM lessons l WHERE l.course_id = ? AND l.status = 'published' ORDER BY l.position`).bind(course),
            db.prepare(`SELECT ${nextPosition('s.id', '?')} AS position, COUNT(*) AS total FROM ${STUDENTS} WHERE ${STATE} = 'stalled' GROUP BY 1`).bind(course, course, since)
        ]);
        const stopped = new Map(waiting.results.map((row) => [row.position, row.total]));
        return lessons.results.map((row) => ({ ...row, waiting: stopped.get(row.position) ?? 0 }));
    },

    // No cambia nada si la persona ya tenía acceso.
    grantStatement: (db, userId, courseId, source, grantedBy, at) => db.prepare(`INSERT INTO enrollments (user_id, course_id, source, granted_by, granted_at) VALUES (?, ?, ?, ?, ?) ${OWN_ACCESS}`).bind(userId, courseId, source, grantedBy, at),
    // El de una organización lo quita su equipo, no el panel.
    revokeStatement: (db, userId, courseId) => db.prepare('DELETE FROM enrollments WHERE user_id = ? AND course_id = ? AND organization_id IS NULL').bind(userId, courseId),

    // Cursos que la persona pierde si se reembolsa este pedido: los que tiene por él y no pagó también en otro.
    async lostWithRefund(db, orderId) {
        const { results } = await db.prepare(`SELECT e.course_id FROM enrollments e WHERE e.order_id = ?1 AND e.source = 'purchase' AND NOT EXISTS (
            SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.status = 'paid' AND o.id <> ?1 AND o.user_id = e.user_id AND i.course_id = e.course_id AND i.extension = 0)`).bind(orderId).all();
        return new Set(results.map((row) => row.course_id));
    },

    // `recent` y `previous`: accesos dados desde `since` y en el periodo anterior, desde `before` (los que siguen vigentes).
    countStatement: (db, since, before = since) => db.prepare('SELECT COUNT(*) AS total, COUNT(CASE WHEN granted_at > ?1 THEN 1 END) AS recent, COUNT(CASE WHEN granted_at > ?2 AND granted_at <= ?1 THEN 1 END) AS previous FROM enrollments').bind(since, before),
    topCoursesStatement: (db) => db.prepare('SELECT e.course_id AS id, c.title_es AS title, c.title_en, COUNT(*) AS total FROM enrollments e JOIN courses c ON c.id = e.course_id GROUP BY e.course_id ORDER BY total DESC LIMIT 5'),

    // El acceso de una compra: solo si el pedido quedó pagado (va en el mismo lote que lo marca).
    purchaseStatement: (db, userId, courseId, orderId) => db.prepare(`INSERT INTO enrollments (user_id, course_id, source, order_id)
        SELECT ?1, ?2, 'purchase', ?3 WHERE EXISTS (SELECT 1 FROM orders WHERE id = ?3 AND status = 'paid') ${OWN_ACCESS}`).bind(userId, courseId, orderId),
    // Si la persona pagó ese mismo curso en otro pedido que sigue pagado, conserva el acceso por ese otro.
    keepFromOtherOrdersStatement: (db, orderId) => db.prepare(`INSERT OR IGNORE INTO enrollments (user_id, course_id, source, order_id)
        SELECT o.user_id, i.course_id, 'purchase', o.id FROM orders o JOIN order_items i ON i.order_id = o.id
        WHERE o.status = 'paid' AND o.id <> ?1 AND o.user_id = (SELECT user_id FROM orders WHERE id = ?1)
            AND i.extension = 0 AND i.course_id IN (SELECT course_id FROM order_items WHERE order_id = ?1)`).bind(orderId),
    // Una extensión pagada: otros 12 meses desde hoy. Va en el mismo lote que marca el pedido.
    extendStatement: (db, userId, courseId, orderId) => db.prepare(`UPDATE enrollments SET extended_until = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+${ACCESS_MONTHS} months')
        WHERE user_id = ?1 AND course_id = ?2 AND source = 'purchase' AND EXISTS (SELECT 1 FROM orders WHERE id = ?3 AND status = 'paid')`).bind(userId, courseId, orderId),
    // Al reembolsar una extensión vuelve a valer la fecha de antes; la compra original no se toca.
    undoExtensionStatement: (db, orderId) => db.prepare(`UPDATE enrollments SET extended_until = NULL WHERE user_id = (SELECT user_id FROM orders WHERE id = ?1)
        AND course_id IN (SELECT course_id FROM order_items WHERE order_id = ?1 AND extension = 1)`).bind(orderId),
    revokeOrderStatement: (db, orderId) => db.prepare("DELETE FROM enrollments WHERE order_id = ? AND source = 'purchase'").bind(orderId)
};
