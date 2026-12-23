// Modelo Feedback (tabla feedback): mensajes del formulario «Escríbenos».
export const FEEDBACK_KINDS = ['pregunta', 'comentario', 'queja', 'ayuda'];
export const FEEDBACK_STATUSES = ['new', 'read', 'resolved'];
// Tema de las solicitudes para ver, corregir o borrar datos personales (site/js/feedback.js).
export const PRIVACY_TOPIC = 'datos personales';

export const Feedback = {
    create: (db, entry) => db.prepare('INSERT INTO feedback (id, kind, topic, reference, message, name, email, page, language, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(entry.id, entry.kind, entry.topic, entry.reference, entry.message, entry.name, entry.email, entry.page, entry.language, entry.user_id).run(),

    async page(db, { status, topic, limit, offset }) {
        const filters = Object.entries({ status, topic }).filter(([, value]) => value);
        const where = filters.length ? `WHERE ${filters.map(([column]) => `${column} = ?`).join(' AND ')}` : '';
        const binds = filters.map(([, value]) => value);
        const [rows, total] = await db.batch([
            db.prepare(`SELECT *, (SELECT MAX(created_at) FROM sent_mails WHERE feedback_id = feedback.id) AS replied_at FROM feedback ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM feedback ${where}`).bind(...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    async recentForUser(db, userId) {
        const { results } = await db.prepare('SELECT id, kind, status, created_at, substr(message, 1, 140) AS message FROM feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(userId).all();
        return results;
    },

    // Mensajes de una persona: los que envió con su cuenta o con ese correo.
    async countFor(db, userId, email) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM feedback WHERE user_id = ? OR lower(email) = lower(?)').bind(userId, email).first();
        return row.total;
    },

    async countNew(db) {
        const row = await db.prepare("SELECT COUNT(*) AS total FROM feedback WHERE status = 'new'").first();
        return row.total;
    },

    find: (db, id) => db.prepare('SELECT * FROM feedback WHERE id = ?').bind(id).first(),

    setStatus: (db, id, status) => db.prepare('UPDATE feedback SET status = ? WHERE id = ?').bind(status, id).run(),

    async update(db, id, { status, admin_note }) {
        const result = await db.prepare('UPDATE feedback SET status = ?, admin_note = ? WHERE id = ?').bind(status, admin_note, id).run();
        return result.meta.changes;
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM feedback WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
