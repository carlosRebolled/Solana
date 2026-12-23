// Modelo ReplyTemplate (tabla reply_templates): respuestas guardadas del equipo para el chat y los mensajes.
export const ReplyTemplate = {
    async all(db) {
        const { results } = await db.prepare('SELECT id, title, language, body FROM reply_templates ORDER BY lower(title), id').all();
        return results;
    },
    find: (db, id) => db.prepare('SELECT * FROM reply_templates WHERE id = ?').bind(id).first(),
    create: (db, id, { title, language, body }, userId) => db.prepare('INSERT INTO reply_templates (id, title, language, body, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, title, language, body, userId, new Date().toISOString()).run(),
    async update(db, id, { title, language, body }, userId) {
        const result = await db.prepare('UPDATE reply_templates SET title = ?, language = ?, body = ?, updated_by = ?, updated_at = ? WHERE id = ?')
            .bind(title, language, body, userId, new Date().toISOString(), id).run();
        return result.meta.changes > 0;
    },
    async delete(db, id) {
        return (await db.prepare('DELETE FROM reply_templates WHERE id = ?').bind(id).run()).meta.changes > 0;
    }
};
