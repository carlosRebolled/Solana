// Modelo SentMail (tabla sent_mails): correos que el equipo escribió desde el panel.
const contains = (column) => `instr(lower(coalesce(${column}, '')), lower(?1)) > 0`;
const FILTER = `WHERE ?1 = '' OR ${['m.to_email', 'm.to_name', 'm.subject', 'm.body'].map(contains).join(' OR ')}`;

export const SentMail = {
    create: (db, mail) => db.prepare('INSERT INTO sent_mails (id, user_id, feedback_id, to_email, to_name, subject, body) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(mail.id, mail.user_id, mail.feedback_id, mail.to_email, mail.to_name, mail.subject, mail.body).run(),

    async page(db, { q = '', limit, offset }) {
        const [rows, total] = await db.batch([
            db.prepare(`SELECT m.*, u.full_name AS sender FROM sent_mails m LEFT JOIN users u ON u.id = m.user_id ${FILTER} ORDER BY m.created_at DESC, m.rowid DESC LIMIT ${limit} OFFSET ${offset}`).bind(q),
            db.prepare(`SELECT COUNT(*) AS total FROM sent_mails m ${FILTER}`).bind(q)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    async countForEmail(db, email) {
        return (await db.prepare('SELECT COUNT(*) AS total FROM sent_mails WHERE lower(to_email) = lower(?)').bind(email).first()).total;
    },

    async delete(db, id) {
        return (await db.prepare('DELETE FROM sent_mails WHERE id = ?').bind(id).run()).meta.changes;
    }
};
