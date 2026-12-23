// Modelo SentMail (tabla sent_mails): correos que el equipo escribió desde el panel.
import { between, matchesWords, where, words } from './search.js';

export const SentMail = {
    create: (db, mail) => db.prepare('INSERT INTO sent_mails (id, user_id, feedback_id, to_email, to_name, subject, body) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(mail.id, mail.user_id, mail.feedback_id, mail.to_email, mail.to_name, mail.subject, mail.body).run(),

    // `type`: respuesta a un mensaje de «Escríbenos» o los demás. `sender`: quien lo envió.
    filter: (data) => where([
        [data.q, matchesWords(['m.to_email', 'm.to_name', 'm.subject', 'm.body']), words(data.q)],
        [data.type, `m.feedback_id IS ${data.type === 'reply' ? 'NOT ' : ''}NULL`], [data.sender, 'm.user_id = ?', data.sender], ...between('m.created_at', data)
    ]),

    async page(db, { limit, offset, ...data }) {
        const { where: filter, binds } = SentMail.filter(data);
        const [rows, total] = await db.batch([
            db.prepare(`SELECT m.*, u.full_name AS sender FROM sent_mails m LEFT JOIN users u ON u.id = m.user_id ${filter} ORDER BY m.created_at DESC, m.rowid DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM sent_mails m ${filter}`).bind(...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    // Quienes ya enviaron alguno (para el filtro).
    async senders(db) {
        return (await db.prepare('SELECT id, full_name AS name FROM users WHERE id IN (SELECT user_id FROM sent_mails) ORDER BY full_name').all()).results;
    },

    // Los últimos que recibió una persona, para su ficha.
    async forEmail(db, email) {
        const { results } = await db.prepare(`SELECT m.*, u.full_name AS sender FROM sent_mails m LEFT JOIN users u ON u.id = m.user_id WHERE lower(m.to_email) = lower(?)
            ORDER BY m.created_at DESC, m.rowid DESC LIMIT 20`).bind(email).all();
        return results;
    },

    async countForEmail(db, email) {
        return (await db.prepare('SELECT COUNT(*) AS total FROM sent_mails WHERE lower(to_email) = lower(?)').bind(email).first()).total;
    },

    async delete(db, id) {
        return (await db.prepare('DELETE FROM sent_mails WHERE id = ?').bind(id).run()).meta.changes;
    }
};
