// Modelo ScheduledNotice (tabla scheduled_notices): avisos del equipo que esperan su fecha. Al salir se vuelven una notificación.
import { SCHEDULED_MAX } from '../../../site/js/schedule-rules.js';

const FIELDS = ['id', 'form_key', 'kind', 'audience', 'user_id', 'course_id', 'segment', 'idle_days', 'title_es', 'title_en', 'body_es', 'body_en', 'link', 'event_on', 'event_time', 'send_at', 'created_by', 'created_at', 'updated_at', 'sender_name'];
const WAITING = 'sent_at IS NULL AND canceled_at IS NULL';
const LISTED = `SELECT s.*, c.title_es AS course_title, c.title_en AS course_title_en, coalesce(a.full_name, s.sender_name) AS author, p.full_name AS person, p.email AS person_email
    FROM scheduled_notices s LEFT JOIN courses c ON c.id = s.course_id LEFT JOIN users a ON a.id = s.created_by LEFT JOIN users p ON p.id = s.user_id`;

export const ScheduledNotice = {
    // Falso si ya hay demasiados esperando o si ese formulario ya lo programó.
    async create(db, data) {
        const result = await db.prepare(`INSERT OR IGNORE INTO scheduled_notices (${FIELDS.join(', ')}) SELECT ${FIELDS.map(() => '?').join(', ')}
            WHERE (SELECT COUNT(*) FROM scheduled_notices WHERE ${WAITING}) < ${SCHEDULED_MAX}`).bind(...FIELDS.map((field) => data[field] ?? null)).run();
        return result.meta.changes > 0;
    },
    findByKey: (db, key) => db.prepare('SELECT * FROM scheduled_notices WHERE form_key = ?').bind(key).first(),
    find: (db, id) => db.prepare(`${LISTED} WHERE s.id = ?`).bind(id).first(),

    // Los que esperan y, desde `since`, los que salieron sin que hubiera a quién. `by`: las de una sola persona, solo si las programó ella.
    async list(db, { by = null, since }) {
        const { results } = await db.prepare(`${LISTED} WHERE s.canceled_at IS NULL AND (s.sent_at IS NULL OR (s.notification_id IS NULL AND s.sent_at >= ?1))
            AND (?2 IS NULL OR s.audience <> 'user' OR s.created_by = ?2) ORDER BY s.send_at, s.id LIMIT 60`).bind(since, by).all();
        return results;
    },

    async waitingForCourse(db, courseId) {
        return (await db.prepare(`SELECT COUNT(*) AS total FROM scheduled_notices WHERE course_id = ? AND ${WAITING}`).bind(courseId).first()).total;
    },

    async due(db, now) {
        return (await db.prepare(`SELECT * FROM scheduled_notices WHERE ${WAITING} AND send_at <= ? ORDER BY send_at LIMIT 10`).bind(now).all()).results;
    },
    // Va primero en el lote que lo envía: si alguien lo canceló o le cambió la fecha en ese instante, no sale nada.
    sentStatement: (db, id, now) => db.prepare(`UPDATE scheduled_notices SET sent_at = ?1 WHERE id = ?2 AND ${WAITING} AND send_at <= ?1`).bind(now, id),
    linkStatement: (db, id, eventKey) => db.prepare('UPDATE scheduled_notices SET notification_id = (SELECT id FROM notifications WHERE event_key = ?) WHERE id = ?').bind(eventKey, id),

    // Falso si ya salió o ya se había cancelado.
    async move(db, id, sendAt) {
        return (await db.prepare(`UPDATE scheduled_notices SET send_at = ?, updated_at = ? WHERE id = ? AND ${WAITING}`).bind(sendAt, new Date().toISOString(), id).run()).meta.changes > 0;
    },
    async cancel(db, id, userId) {
        const now = new Date().toISOString();
        return (await db.prepare(`UPDATE scheduled_notices SET canceled_at = ?, canceled_by = ?, updated_at = ? WHERE id = ? AND ${WAITING}`).bind(now, userId, now, id).run()).meta.changes > 0;
    },

    deleteOlderStatement: (db, before) => db.prepare('DELETE FROM scheduled_notices WHERE COALESCE(sent_at, canceled_at) < ?').bind(before)
};
