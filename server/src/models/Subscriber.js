// Modelo Subscriber (tablas subscribers y syllabus_requests): el boletín del blog y quien pidió el programa de un curso en PDF.
import { matchesWords, where, words } from './search.js';

export const Subscriber = {
    // Un correo, una fila. Quien se había dado de baja y vuelve a suscribirse queda activo otra vez. Un dato vacío no borra el que había.
    saveStatement: (db, row) => db.prepare(`INSERT INTO subscribers (id, email, name, country, profession, interest, language, source, consent_at, created_at, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?9)
            ON CONFLICT (email) DO UPDATE SET name = excluded.name, country = coalesce(nullif(excluded.country, ''), subscribers.country),
                profession = coalesce(nullif(excluded.profession, ''), subscribers.profession), interest = coalesce(nullif(excluded.interest, ''), subscribers.interest),
                language = excluded.language, status = 'active', consent_at = excluded.consent_at, updated_at = excluded.updated_at`)
        .bind(row.id, row.email, row.name, row.country ?? '', row.profession ?? '', row.interest ?? '', row.language, row.source, row.at),

    // `user_id`: su cuenta, si tiene una con ese correo.
    async all(db) {
        return (await db.prepare(`SELECT s.id, s.email, s.name, s.country, s.profession, s.interest, s.language, s.source, s.status, s.consent_at, s.created_at,
                (SELECT u.id FROM users u WHERE u.email = s.email) AS user_id FROM subscribers s ORDER BY s.created_at DESC, s.id LIMIT 5000`).all()).results;
    },

    filter: (data) => where([[data.q, matchesWords(['s.name', 's.email', 's.profession']), words(data.q)], [data.status, 's.status = ?', data.status], [data.interest, 's.interest = ?', data.interest]]),

    findByEmail: (db, email) => db.prepare('SELECT id, email, name, language, status FROM subscribers WHERE email = ?').bind(email).first(),

    async setStatus(db, id, status, at) {
        return (await db.prepare('UPDATE subscribers SET status = ?, updated_at = ? WHERE id = ?').bind(status, at, id).run()).meta.changes;
    },

    async delete(db, id) {
        return (await db.prepare('DELETE FROM subscribers WHERE id = ?').bind(id).run()).meta.changes;
    },

    async countForEmail(db, email) {
        return (await db.prepare('SELECT (SELECT COUNT(*) FROM subscribers WHERE email = ?1) + (SELECT COUNT(*) FROM syllabus_requests WHERE email = ?1) AS total').bind(email).first()).total;
    }
};

export const SyllabusRequest = {
    saveStatement: (db, row) => db.prepare(`INSERT INTO syllabus_requests (id, course_id, name, email, language, marketing, created_at, phone, profession, interest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (course_id, email) DO UPDATE SET name = excluded.name, language = excluded.language, marketing = max(syllabus_requests.marketing, excluded.marketing),
                phone = coalesce(nullif(excluded.phone, ''), syllabus_requests.phone), profession = coalesce(nullif(excluded.profession, ''), syllabus_requests.profession),
                interest = coalesce(nullif(excluded.interest, ''), syllabus_requests.interest)`)
        .bind(row.id, row.course_id, row.name, row.email, row.language, row.marketing ? 1 : 0, row.at, row.phone ?? '', row.profession ?? '', row.level ?? ''),

    async all(db) {
        const { results } = await db.prepare(`SELECT r.id, r.course_id, c.title_es AS course_title, c.title_en AS course_title_en, r.name, r.email, r.phone, r.profession, r.interest, r.language, r.marketing, r.created_at
            FROM syllabus_requests r JOIN courses c ON c.id = r.course_id ORDER BY r.created_at DESC, r.id LIMIT 5000`).all();
        return results.map((row) => ({ ...row, marketing: row.marketing === 1 }));
    },

    filter: (data) => where([[data.q, matchesWords(['r.name', 'r.email', 'r.profession', 'c.title_es', 'c.title_en']), words(data.q)], [data.course, 'r.course_id = ?', data.course]]),

    async delete(db, id) {
        return (await db.prepare('DELETE FROM syllabus_requests WHERE id = ?').bind(id).run()).meta.changes;
    }
};
