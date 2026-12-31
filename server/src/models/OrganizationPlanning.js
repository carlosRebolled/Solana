// Modelo OrganizationPlanning (tablas organization_goals, organization_manuals y sus lecturas): el plan del año y los manuales del campamento.
export const OrganizationPlanning = {
    goals: async (db, id) => (await db.prepare('SELECT id, quarter, title, done_at FROM organization_goals WHERE organization_id = ? ORDER BY quarter, created_at').bind(id).all()).results,
    addGoal: (db, { id, organizationId, quarter, title, at }) => db.prepare('INSERT INTO organization_goals (id, organization_id, quarter, title, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, organizationId, quarter, title, at).run(),
    markGoal: async (db, organizationId, id, at) => (await db.prepare('UPDATE organization_goals SET done_at = ? WHERE id = ? AND organization_id = ?').bind(at, id, organizationId).run()).meta.changes > 0,
    deleteGoal: async (db, organizationId, id) => (await db.prepare('DELETE FROM organization_goals WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0,

    manuals: async (db, id) => (await db.prepare(`SELECT h.id, h.title, h.url, h.file_name, h.file_size, h.publish_on, h.created_at, (SELECT json_group_array(r.user_id) FROM organization_manual_reads r WHERE r.manual_id = h.id) AS readers
        FROM organization_manuals h WHERE h.organization_id = ? ORDER BY COALESCE(h.publish_on, substr(h.created_at, 1, 10)) DESC, h.created_at DESC`).bind(id).all()).results.map((row) => ({ ...row, readers: JSON.parse(row.readers) })),
    addManual: (db, { id, organizationId, title, file, publishOn, at }) => db.prepare("INSERT INTO organization_manuals (id, organization_id, title, url, file_key, file_name, file_type, file_size, publish_on, created_at) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?)").bind(id, organizationId, title, file.key, file.name, file.type, file.size, publishOn, at).run(),
    // Su archivo ya tiene dueño: sale de la lista de los que se borran.
    keepManualFile: (db, key) => db.prepare('DELETE FROM file_trash WHERE key = ?1 AND EXISTS (SELECT 1 FROM organization_manuals WHERE file_key = ?1)').bind(key).run(),
    manualFile: (db, id) => db.prepare('SELECT organization_id, publish_on, file_key AS key, file_name AS name, file_type AS content_type, file_size AS size FROM organization_manuals WHERE id = ? AND file_key IS NOT NULL').bind(id).first(),
    publishManual: async (db, organizationId, id, day) => (await db.prepare('UPDATE organization_manuals SET publish_on = ? WHERE id = ? AND organization_id = ?').bind(day, id, organizationId).run()).meta.changes > 0,
    // Los que se publicaron entre esos días, en organizaciones abiertas, con a quién avisarle. `id`: solo ese.
    manualsToAnnounce: async (db, { from, to, id = null, at }) => (await db.prepare(`SELECT h.id, h.title, h.organization_id, o.name, m.user_id FROM organization_manuals h JOIN organizations o ON o.id = h.organization_id
        JOIN organization_members m ON m.organization_id = o.id AND m.role = 'staff' AND m.left_at IS NULL AND m.waiting = 0
        WHERE h.publish_on BETWEEN ?1 AND ?2 AND (?3 IS NULL OR h.id = ?3) AND o.active = 1 AND (o.ends_at IS NULL OR o.ends_at >= ?4)`).bind(from, to, id, at).all()).results,
    deleteManual: async (db, organizationId, id) => (await db.prepare('DELETE FROM organization_manuals WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0,
    readManual: async (db, organizationId, id, user, at, today) => (await db.prepare('INSERT INTO organization_manual_reads (manual_id, user_id, read_at) SELECT id, ?3, ?4 FROM organization_manuals WHERE id = ?1 AND organization_id = ?2 AND (publish_on IS NULL OR publish_on <= ?5) ON CONFLICT DO UPDATE SET read_at = read_at').bind(id, organizationId, user, at, today).run()).meta.changes > 0,

    // La temporada siguiente: corre las fechas de los cursos, de sus clases y del calendario del equipo los mismos días, y deja las tareas sin marcar.
    nextSeasonStatements: (db, id, day, shift) => [
        db.prepare('UPDATE organizations SET season_on = ? WHERE id = ?').bind(day, id),
        db.prepare("UPDATE organization_courses SET due_on = date(due_on, ?2 || ' days'), opens_on = date(opens_on, ?2 || ' days') WHERE organization_id = ?1").bind(id, shift),
        db.prepare("UPDATE organization_lesson_dates SET due_on = date(due_on, ?2 || ' days') WHERE organization_id = ?1").bind(id, shift),
        db.prepare('UPDATE organization_members SET returned = 1 WHERE organization_id = ? AND left_at IS NULL').bind(id),
        db.prepare('UPDATE organization_assignments SET due_on = NULL WHERE organization_id = ?').bind(id),
        db.prepare("UPDATE organization_tasks SET due_on = date(due_on, ?2 || ' days') WHERE organization_id = ?1 AND due_on IS NOT NULL").bind(id, shift),
        db.prepare('DELETE FROM organization_task_marks WHERE task_id IN (SELECT id FROM organization_tasks WHERE organization_id = ?)').bind(id)
    ]
};
