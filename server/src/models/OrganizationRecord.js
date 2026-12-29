// Modelo OrganizationRecord (tabla organization_records): cómo iba cada persona en un curso cuando dejó de tenerlo por su organización.
export const OrganizationRecord = {
    saveStatement: (db, { id, userId, course, row, at }) => db.prepare(`INSERT INTO organization_records (organization_id, user_id, course_id, title_es, title_en, done, lessons, state, grade, folio, finished_at, closed_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12 WHERE NOT EXISTS (SELECT 1 FROM organization_assignments a JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.user_id AND m.left_at IS NULL AND m.seat = 1 AND m.waiting = 0
            WHERE a.organization_id = ?1 AND a.user_id = ?2 AND a.course_id = ?3)
        ON CONFLICT (organization_id, user_id, course_id) DO UPDATE SET title_es = excluded.title_es, title_en = excluded.title_en, done = excluded.done, lessons = excluded.lessons, state = excluded.state,
            grade = excluded.grade, folio = excluded.folio, finished_at = excluded.finished_at, closed_at = excluded.closed_at`)
        .bind(id, userId, course.id, course.titleEs, course.titleEn, row.done, row.lessons, row.state, row.grade, row.folio, row.finishedAt, at),

    // Lo que ya no está asignado hoy: lo que alguien volvió a tomar se ve con su avance de ahora.
    async all(db, id) {
        return (await db.prepare(`SELECT r.*, u.full_name, u.email, EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = r.organization_id AND m.user_id = r.user_id AND m.left_at IS NULL) AS here
            FROM organization_records r JOIN users u ON u.id = r.user_id WHERE r.organization_id = ?1 AND NOT EXISTS (SELECT 1 FROM organization_assignments a JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.user_id AND m.left_at IS NULL AND m.seat = 1 AND m.waiting = 0
                WHERE a.organization_id = ?1 AND a.user_id = r.user_id AND a.course_id = r.course_id) ORDER BY r.closed_at DESC, u.full_name COLLATE NOCASE`).bind(id).all()).results;
    }
};
