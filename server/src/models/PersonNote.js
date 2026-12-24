// Modelo PersonNote (tabla person_notes): notas internas del equipo sobre una persona. Nunca salen hacia el campus.
export const PersonNote = {
    async forUser(db, userId) {
        return (await db.prepare(`SELECT n.id, n.body, n.author_id, n.created_at, u.full_name AS author FROM person_notes n LEFT JOIN users u ON u.id = n.author_id
            WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 100`).bind(userId).all()).results;
    },
    find: (db, id) => db.prepare('SELECT * FROM person_notes WHERE id = ?').bind(id).first(),
    create: (db, { userId, authorId, body }) => db.prepare('INSERT INTO person_notes (user_id, body, author_id, created_at) VALUES (?, ?, ?, ?)').bind(userId, body, authorId, new Date().toISOString()).run(),
    delete: async (db, id) => (await db.prepare('DELETE FROM person_notes WHERE id = ?').bind(id).run()).meta.changes > 0
};
