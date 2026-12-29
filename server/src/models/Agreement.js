// Modelo Agreement (tablas agreements y agreement_redemptions): convenios de becas con colegios.
import { progressColumns } from './Account.js';
import { OWN_ACCESS } from './Enrollment.js';
import { where } from './search.js';

// Becas usadas, con el avance de cada persona en su curso.
export const REDEMPTIONS = `(SELECT r.*, a.institution, a.code, u.full_name, u.email, c.title_es AS course_title, c.title_en AS course_title_en, ${progressColumns('r.user_id', 'r.course_id')}, d.id AS folio, d.revoked_at
    FROM agreement_redemptions r JOIN agreements a ON a.id = r.agreement_id JOIN users u ON u.id = r.user_id LEFT JOIN courses c ON c.id = r.course_id
        LEFT JOIN certificates d ON d.user_id = r.user_id AND d.course_id = r.course_id) s`;
const FIELDS = ['institution', 'contact', 'courses', 'seats', 'active', 'expires_at', 'notes'];
const WITH_USED = 'SELECT a.*, (SELECT COUNT(*) FROM agreement_redemptions r WHERE r.agreement_id = a.id) AS used FROM agreements a';

export const Agreement = {
    find: (db, id) => db.prepare(`${WITH_USED} WHERE a.id = ?`).bind(id).first(),
    findByCode: (db, code) => db.prepare(`${WITH_USED} WHERE a.code = ?`).bind(code).first(),

    async codeExists(db, code) {
        return Boolean(await db.prepare('SELECT 1 FROM agreements WHERE code = ?').bind(code).first());
    },

    async all(db) {
        const { results } = await db.prepare(`${WITH_USED} ORDER BY a.created_at DESC`).all();
        return results;
    },

    create: (db, id, code, data, createdBy) => db.prepare(`INSERT INTO agreements (id, code, created_by, ${FIELDS.join(', ')}) VALUES (?, ?, ?, ${FIELDS.map(() => '?').join(', ')})`)
        .bind(id, code, createdBy, ...FIELDS.map((field) => data[field])).run(),

    async update(db, id, data) {
        const result = await db.prepare(`UPDATE agreements SET ${FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`).bind(...FIELDS.map((field) => data[field]), id).run();
        return result.meta.changes > 0;
    },

    disable: (db, id) => db.prepare('UPDATE agreements SET active = 0 WHERE id = ?').bind(id).run(),
    delete: (db, id) => db.prepare('DELETE FROM agreements WHERE id = ?').bind(id).run(),

    // Quién usó las becas del convenio, con el curso elegido y su avance.
    async redemptions(db, id) {
        const { results } = await db.prepare(`SELECT s.* FROM ${REDEMPTIONS} WHERE s.agreement_id = ? ORDER BY s.redeemed_at DESC`).bind(id).all();
        return results;
    },

    redemptionFilter: (data) => where([[data.agreement, 's.agreement_id = ?', data.agreement]]),

    async forUser(db, userId) {
        const { results } = await db.prepare(`SELECT r.*, a.institution, a.code, c.title_es AS course_title, c.title_en AS course_title_en FROM agreement_redemptions r JOIN agreements a ON a.id = r.agreement_id LEFT JOIN courses c ON c.id = r.course_id
            WHERE r.user_id = ? ORDER BY r.redeemed_at`).bind(userId).all();
        return results;
    },

    // Usar una beca en un solo lote: la beca se guarda solo si quedan cupos y la persona no usó otra
    // del mismo convenio; el acceso al curso se da solo si la beca quedó guardada.
    redeemStatements: (db, { agreementId, userId, courseId, now }) => [
        db.prepare(`INSERT INTO agreement_redemptions (agreement_id, user_id, course_id, redeemed_at)
            SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM agreement_redemptions WHERE agreement_id = ?) < (SELECT seats FROM agreements WHERE id = ?)
            AND NOT EXISTS (SELECT 1 FROM agreement_redemptions WHERE agreement_id = ? AND user_id = ?)`)
            .bind(agreementId, userId, courseId, now, agreementId, agreementId, agreementId, userId),
        db.prepare(`INSERT INTO enrollments (user_id, course_id, source, granted_at)
            SELECT ?, ?, 'scholarship', ? WHERE EXISTS (SELECT 1 FROM agreement_redemptions WHERE agreement_id = ? AND user_id = ? AND course_id = ? AND redeemed_at = ?) ${OWN_ACCESS}`)
            .bind(userId, courseId, now, agreementId, userId, courseId, now)
    ],

    serialize: (row) => ({ ...row, courses: JSON.parse(row.courses || '[]'), active: Boolean(row.active) })
};
