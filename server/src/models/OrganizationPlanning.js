// Modelo OrganizationPlanning (tablas organization_goals, organization_manuals y sus lecturas): el plan del año y los manuales del campamento.
export const OrganizationPlanning = {
    goals: async (db, id) => (await db.prepare('SELECT id, quarter, title, done_at FROM organization_goals WHERE organization_id = ? ORDER BY quarter, created_at').bind(id).all()).results,
    addGoal: (db, { id, organizationId, quarter, title, at }) => db.prepare('INSERT INTO organization_goals (id, organization_id, quarter, title, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, organizationId, quarter, title, at).run(),
    markGoal: async (db, organizationId, id, at) => (await db.prepare('UPDATE organization_goals SET done_at = ? WHERE id = ? AND organization_id = ?').bind(at, id, organizationId).run()).meta.changes > 0,
    deleteGoal: async (db, organizationId, id) => (await db.prepare('DELETE FROM organization_goals WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0,

    manuals: async (db, id) => (await db.prepare(`SELECT h.id, h.title, h.url, h.course_id, (SELECT json_group_array(r.user_id) FROM organization_manual_reads r WHERE r.manual_id = h.id) AS readers
        FROM organization_manuals h WHERE h.organization_id = ? ORDER BY h.created_at`).bind(id).all()).results.map((row) => ({ ...row, readers: JSON.parse(row.readers) })),
    addManual: (db, { id, organizationId, title, url, course, at }) => db.prepare('INSERT INTO organization_manuals (id, organization_id, title, url, course_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, organizationId, title, url, course, at).run(),
    deleteManual: async (db, organizationId, id) => (await db.prepare('DELETE FROM organization_manuals WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0,
    readManual: async (db, organizationId, id, user, at) => (await db.prepare('INSERT INTO organization_manual_reads (manual_id, user_id, read_at) SELECT id, ?3, ?4 FROM organization_manuals WHERE id = ?1 AND organization_id = ?2 ON CONFLICT DO UPDATE SET read_at = read_at').bind(id, organizationId, user, at).run()).meta.changes > 0,

    // La temporada siguiente: corre las fechas de los cursos, de sus clases y de la lista de preparación los mismos días, y deja la lista sin marcar.
    nextSeasonStatements: (db, id, day, shift) => [
        db.prepare('UPDATE organizations SET season_on = ? WHERE id = ?').bind(day, id),
        db.prepare("UPDATE organization_courses SET due_on = date(due_on, ?2 || ' days') WHERE organization_id = ?1 AND due_on IS NOT NULL").bind(id, shift),
        db.prepare("UPDATE organization_lesson_dates SET due_on = date(due_on, ?2 || ' days') WHERE organization_id = ?1").bind(id, shift),
        db.prepare('UPDATE organization_members SET returned = 1 WHERE organization_id = ? AND left_at IS NULL').bind(id),
        db.prepare('UPDATE organization_assignments SET due_on = NULL WHERE organization_id = ?').bind(id),
        db.prepare("UPDATE organization_tasks SET due_on = date(due_on, ?2 || ' days') WHERE organization_id = ?1 AND due_on IS NOT NULL").bind(id, shift),
        db.prepare('DELETE FROM organization_task_marks WHERE task_id IN (SELECT id FROM organization_tasks WHERE organization_id = ?)').bind(id)
    ]
};
