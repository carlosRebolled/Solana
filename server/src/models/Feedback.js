// Modelo Feedback (tabla feedback): mensajes del formulario «Escríbenos».
export const FEEDBACK_KINDS = ['pregunta', 'comentario', 'queja', 'ayuda'];
export const FEEDBACK_STATUSES = ['new', 'read', 'resolved'];

export const Feedback = {
    create: (db, entry) => db.prepare('INSERT INTO feedback (id, kind, topic, reference, message, name, email, page, language, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(entry.id, entry.kind, entry.topic, entry.reference, entry.message, entry.name, entry.email, entry.page, entry.language, entry.user_id).run(),

    async page(db, { status, limit, offset }) {
        const where = status ? 'WHERE status = ?' : '';
        const binds = status ? [status] : [];
        const [rows, total] = await db.batch([
            db.prepare(`SELECT * FROM feedback ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM feedback ${where}`).bind(...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    async recentForUser(db, userId) {
        const { results } = await db.prepare('SELECT id, kind, status, created_at, substr(message, 1, 140) AS message FROM feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(userId).all();
        return results;
    },

    async countNew(db) {
        const row = await db.prepare("SELECT COUNT(*) AS total FROM feedback WHERE status = 'new'").first();
        return row.total;
    },

    async update(db, id, { status, admin_note }) {
        const result = await db.prepare('UPDATE feedback SET status = ?, admin_note = ? WHERE id = ?').bind(status, admin_note, id).run();
        return result.meta.changes;
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM feedback WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
