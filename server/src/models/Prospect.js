// Modelo Prospect (tabla prospects): instituciones interesadas, con su etapa, su responsable y el próximo paso.
import { ORGANIZATIONS_TOPIC } from './Feedback.js';

const FIELDS = ['name', 'contact', 'email', 'people', 'stage', 'owner_id', 'next_step', 'next_on', 'note'];
export const Prospect = {
    async all(db) {
        return (await db.prepare(`SELECT p.*, u.full_name AS owner_name FROM prospects p LEFT JOIN users u ON u.id = p.owner_id ORDER BY p.stage IN ('won', 'lost'), p.next_on IS NULL, p.next_on, p.created_at DESC LIMIT 1000`).all()).results;
    },
    find: (db, id) => db.prepare('SELECT * FROM prospects WHERE id = ?').bind(id).first(),
    // Mensajes de instituciones que todavía no se están siguiendo.
    async waiting(db) {
        return (await db.prepare(`SELECT id, name, email, message, created_at FROM feedback f WHERE topic = ? AND status <> 'resolved' AND NOT EXISTS (SELECT 1 FROM prospects p WHERE p.feedback_id = f.id) ORDER BY created_at DESC LIMIT 50`).bind(ORGANIZATIONS_TOPIC).all()).results;
    },
    fromFeedback: (db, id) => db.prepare('SELECT id FROM prospects WHERE feedback_id = ?').bind(id).first(),
    isMessage: async (db, id) => Boolean(await db.prepare('SELECT 1 FROM feedback WHERE id = ? AND topic = ?').bind(id, ORGANIZATIONS_TOPIC).first()),
    create: (db, id, data, feedbackId, at) => db.prepare(`INSERT INTO prospects (id, ${FIELDS.join(', ')}, feedback_id, created_at, updated_at) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?, ?)`)
        .bind(id, ...FIELDS.map((name) => data[name]), feedbackId, at, at).run(),
    // `version`: igual que en Course.update.
    async update(db, id, data, at, version = null) {
        return (await db.prepare(`UPDATE prospects SET ${FIELDS.map((name) => `${name} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)`).bind(...FIELDS.map((name) => data[name]), at, id, version, version).run()).meta.changes;
    },
    delete: (db, id) => db.prepare('DELETE FROM prospects WHERE id = ?').bind(id).run()
};
