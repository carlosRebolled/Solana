// Modelo CourseLead (tabla course_leads): interesados en un curso Próximamente («Avísame»).
export const CourseLead = {
    // Un correo por curso: si ya estaba, se actualizan sus datos (y el permiso) sin duplicarlo. Un teléfono
    // vacío no borra el que ya había.
    save: (db, lead) => db.prepare(`INSERT INTO course_leads (course_id, name, email, phone, language, user_id, consent_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (course_id, email) DO UPDATE SET name = excluded.name, phone = COALESCE(NULLIF(excluded.phone, ''), course_leads.phone), language = excluded.language,
                user_id = COALESCE(excluded.user_id, course_leads.user_id), consent_at = excluded.consent_at, updated_at = excluded.consent_at`)
        .bind(lead.course_id, lead.name, lead.email, lead.phone, lead.language, lead.user_id, lead.consent_at).run(),

    // Panel: todos, con el título del curso y si la persona ya compró ese curso (por cuenta o por correo).
    async all(db) {
        const { results } = await db.prepare(`SELECT l.id, l.course_id, c.title_es AS course_title, l.name, l.email, l.phone, l.language, l.user_id,
                l.consent_at, l.created_at, l.updated_at,
                EXISTS (SELECT 1 FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = l.course_id AND (u.id = l.user_id OR lower(u.email) = l.email)) AS enrolled
            FROM course_leads l JOIN courses c ON c.id = l.course_id ORDER BY l.created_at DESC, l.id DESC LIMIT 5000`).all();
        return results.map((row) => ({ ...row, enrolled: Boolean(row.enrolled) }));
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM course_leads WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
