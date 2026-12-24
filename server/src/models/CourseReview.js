// Modelo CourseReview (tabla course_reviews): la opinión de cada persona sobre un curso que terminó, y si se puede publicar.
import { matchesWords, where, words } from './search.js';

export const SIGNATURES = ['full', 'short', 'none'];
// Lo que caben en la portada: las publicadas más recientes.
export const SHOWN = 12;

// Vistas de «Mensajes → Opiniones». Sin permiso, la opinión es solo para el equipo.
const VIEWS = { pending: "r.publish_ok = 1 AND r.status = 'new'", published: "r.status = 'published'", hidden: "r.publish_ok = 1 AND r.status = 'hidden'", private: 'r.publish_ok = 0' };
export const REVIEW_VIEWS = Object.keys(VIEWS);

// Si se le dieron créditos por opinar.
const REWARDED = "EXISTS (SELECT 1 FROM credit_ledger c WHERE c.user_id = r.user_id AND c.reason = 'review' AND c.reference = r.course_id AND c.amount > 0)";
// Mismo texto y misma nota, con la firma que ya se revisó o sin ella. Una firma distinta se revisa otra vez: sale en la portada y cada
// quien puede cambiar su nombre cuando quiera. Sin permiso nunca queda publicada.
const SAME = "course_reviews.body = excluded.body AND course_reviews.rating = excluded.rating AND excluded.publish_ok = 1 AND course_reviews.publish_ok = 1 AND excluded.signed_as IN (course_reviews.signed_as, '')";

export const CourseReview = {
    saveStatement: (db, review) => db.prepare(`INSERT INTO course_reviews (id, user_id, course_id, rating, body, language, publish_ok, signature, signed_as, created_at, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
            ON CONFLICT (user_id, course_id) DO UPDATE SET
                status = CASE WHEN ${SAME} THEN course_reviews.status ELSE 'new' END, decided_by = CASE WHEN ${SAME} THEN course_reviews.decided_by END, decided_at = CASE WHEN ${SAME} THEN course_reviews.decided_at END,
                rating = excluded.rating, body = excluded.body, language = excluded.language, publish_ok = excluded.publish_ok, signature = excluded.signature, signed_as = excluded.signed_as, updated_at = excluded.updated_at`)
        .bind(review.id, review.user_id, review.course_id, review.rating, review.body, review.language, review.publish ? 1 : 0, review.signature, review.signed_as, review.at),

    find: (db, userId, courseId) => db.prepare('SELECT * FROM course_reviews WHERE user_id = ? AND course_id = ?').bind(userId, courseId).first(),

    // Las suyas, para verlas y cambiarlas en el campus.
    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT course_id AS course, rating, body AS text, publish_ok, signature, status FROM course_reviews WHERE user_id = ?').bind(userId).all();
        return results.map(({ publish_ok, ...row }) => ({ ...row, publish: publish_ok === 1 }));
    },

    // Panel. De la más antigua a la más nueva si falta revisarlas; las demás, al revés.
    async page(db, { view = null, course = null, q = '', limit, offset }) {
        const { where: filter, binds } = where([[VIEWS[view], VIEWS[view]], [course, 'r.course_id = ?', course], [q, matchesWords(['u.full_name', 'r.body', 'c.title_es', 'c.title_en']), words(q)]]);
        const from = 'course_reviews r JOIN users u ON u.id = r.user_id JOIN courses c ON c.id = r.course_id';
        const [rows, total, counts, courses] = await db.batch([
            db.prepare(`SELECT r.*, u.full_name AS name, c.title_es AS course_title, c.title_en AS course_title_en, d.full_name AS decider, ${REWARDED} AS rewarded
                FROM ${from} LEFT JOIN users d ON d.id = r.decided_by ${filter} ORDER BY r.updated_at ${view === 'pending' ? '' : 'DESC'}, r.id LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM ${from} ${filter}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total, ${Object.entries(VIEWS).map(([name, sql]) => `COUNT(CASE WHEN ${sql} THEN 1 END) AS ${name}`).join(', ')} FROM course_reviews r`),
            db.prepare(`SELECT r.course_id AS id, c.title_es, c.title_en, COUNT(*) AS total, ROUND(AVG(r.rating), 1) AS average FROM course_reviews r JOIN courses c ON c.id = r.course_id GROUP BY r.course_id ORDER BY total DESC, c.title_es`)
        ]);
        return { rows: rows.results.map((row) => ({ ...row, publish_ok: row.publish_ok === 1, rewarded: row.rewarded === 1 })), total: total.results[0].total, counts: counts.results[0], courses: courses.results };
    },

    byId: (db, id) => db.prepare('SELECT * FROM course_reviews WHERE id = ?').bind(id).first(),

    // Publicar pide que el permiso siga en pie y que la persona no la haya cambiado desde que se leyó (`updatedAt`).
    async decide(db, id, { status, updatedAt, userId, at }) {
        const result = await db.prepare("UPDATE course_reviews SET status = ?1, decided_by = ?2, decided_at = ?3 WHERE id = ?4 AND updated_at = ?5 AND (?1 <> 'published' OR publish_ok = 1)")
            .bind(status, userId, at, id, updatedAt).run();
        return result.meta.changes > 0;
    },

    // Las de la portada: solo la firma que cada persona eligió, sin nada más de su cuenta. Una cuenta desactivada no sale.
    async published(db) {
        const { results } = await db.prepare(`SELECT r.rating, r.body, r.language, r.signed_as, c.title_es, c.title_en, ${REWARDED} AS rewarded FROM course_reviews r JOIN courses c ON c.id = r.course_id AND c.status <> 'draft'
            JOIN users u ON u.id = r.user_id AND u.status = 'active' WHERE r.status = 'published' AND r.publish_ok = 1 ORDER BY r.decided_at DESC, r.id LIMIT ${SHOWN}`).all();
        return results.map((row) => ({ rating: row.rating, text: row.body, language: row.language, name: row.signed_as, course: [row.title_es, row.title_en], rewarded: row.rewarded === 1 }));
    }
};
