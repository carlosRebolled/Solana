// Modelo Newsletter (tablas newsletter_issues y newsletter_sends): cada envío del boletín y a quién ya le salió.
const MAX_TRIES = 3;
// A quién le toca un envío: suscrito desde antes de crearlo y, si es de un tema, a quien le interesa ese tema.
const AUDIENCE = "s.status = 'active' AND s.consent_at <= i.created_at AND (i.topic = '' OR s.interest = i.topic)";
const WAITING = `(n.issue_id IS NULL OR (n.ok = 0 AND n.tries < ${MAX_TRIES}))`;

export const Newsletter = {
    // Falso si ese formulario ya se había enviado o ese artículo ya se avisó.
    async create(db, row) {
        return (await db.prepare(`INSERT OR IGNORE INTO newsletter_issues (id, form_key, kind, post_id, topic, subject_es, subject_en, body_es, body_en, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(row.id, row.form_key, row.kind, row.post_id ?? null, row.topic ?? '', row.subject_es, row.subject_en, row.body_es, row.body_en, row.created_by ?? null, row.created_at).run()).meta.changes > 0;
    },
    findByKey: (db, key) => db.prepare('SELECT id FROM newsletter_issues WHERE form_key = ?').bind(key).first(),

    async countAudience(db, topic) {
        return (await db.prepare("SELECT COUNT(*) AS total FROM subscribers WHERE status = 'active' AND (?1 = '' OR interest = ?1)").bind(topic).first()).total;
    },

    // Los más recientes, con cuántos salieron, cuántos faltan y cuántos no se pudieron. Pasado `since` ya no se intenta más.
    async list(db, { since, limit = 30 }) {
        return (await db.prepare(`SELECT i.id, i.kind, i.post_id, i.topic, i.subject_es, i.subject_en, i.body_es, i.body_en, i.created_at, i.canceled_at, u.full_name AS author_name,
                (SELECT COUNT(*) FROM newsletter_sends n WHERE n.issue_id = i.id AND n.ok = 1) AS sent,
                (SELECT COUNT(*) FROM newsletter_sends n WHERE n.issue_id = i.id AND n.ok = 0 AND (n.tries >= ${MAX_TRIES} OR i.created_at < ?1)) AS failed,
                CASE WHEN i.canceled_at IS NOT NULL OR i.created_at < ?1 THEN 0 ELSE (SELECT COUNT(*) FROM subscribers s LEFT JOIN newsletter_sends n ON n.issue_id = i.id AND n.subscriber_id = s.id WHERE ${AUDIENCE} AND ${WAITING}) END AS waiting
            FROM newsletter_issues i LEFT JOIN users u ON u.id = i.created_by ORDER BY i.created_at DESC, i.id LIMIT ?2`).bind(since, limit).all()).results;
    },

    async pending(db, { since, limit }) {
        return (await db.prepare(`SELECT i.id, i.kind, i.post_id, i.subject_es, i.subject_en, i.body_es, i.body_en, s.id AS subscriber_id, s.email, s.name, s.language
            FROM newsletter_issues i JOIN subscribers s ON ${AUDIENCE} LEFT JOIN newsletter_sends n ON n.issue_id = i.id AND n.subscriber_id = s.id
            WHERE i.canceled_at IS NULL AND i.created_at >= ? AND ${WAITING} ORDER BY i.created_at, coalesce(n.tries, 0), s.id LIMIT ?`).bind(since, limit).all()).results;
    },
    // Se aparta antes de enviar: si dos peticiones llegan a la vez, solo una lo manda. También falso si en ese momento se canceló o se dio de baja.
    async claim(db, issueId, subscriberId, at) {
        return (await db.prepare(`INSERT INTO newsletter_sends (issue_id, subscriber_id, created_at)
                SELECT i.id, s.id, ?3 FROM newsletter_issues i JOIN subscribers s ON s.id = ?2 AND s.status = 'active' WHERE i.id = ?1 AND i.canceled_at IS NULL
            ON CONFLICT (issue_id, subscriber_id) DO UPDATE SET ok = 1, tries = tries + 1, created_at = excluded.created_at WHERE newsletter_sends.ok = 0 AND newsletter_sends.tries < ${MAX_TRIES}`)
            .bind(issueId, subscriberId, at).run()).meta.changes > 0;
    },
    markFailed: (db, issueId, subscriberId) => db.prepare('UPDATE newsletter_sends SET ok = 0 WHERE issue_id = ? AND subscriber_id = ?').bind(issueId, subscriberId).run(),

    async cancel(db, id, at) {
        return (await db.prepare('UPDATE newsletter_issues SET canceled_at = ? WHERE id = ? AND canceled_at IS NULL').bind(at, id).run()).meta.changes;
    },

    // Artículos que ya se leen en el blog, publicados entre `from` y `to`, y que todavía no se han avisado.
    async newPosts(db, { from, to }) {
        return (await db.prepare(`SELECT p.id, p.title_es, p.title_en, p.excerpt_es, p.excerpt_en FROM posts p
            WHERE p.status = 'published' AND p.published_at >= ? AND p.published_at <= ? AND NOT EXISTS (SELECT 1 FROM newsletter_issues i WHERE i.form_key = 'post:' || p.id)
            ORDER BY p.published_at LIMIT 10`).bind(from, to).all()).results;
    }
};
