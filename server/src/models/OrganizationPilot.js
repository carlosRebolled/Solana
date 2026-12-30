// Modelo OrganizationPilot (tablas organization_steps, organization_surveys y organization_events): los pasos de un piloto, sus encuestas y
// lo que pasó con cada cliente.
export const OrganizationPilot = {
    steps: async (db, id) => (await db.prepare('SELECT step, done_at FROM organization_steps WHERE organization_id = ?').bind(id).all()).results,
    setStep: (db, id, step, done, by, at) => (done ? db.prepare('INSERT OR IGNORE INTO organization_steps (organization_id, step, done_at, done_by) VALUES (?, ?, ?, ?)').bind(id, step, at, by)
        : db.prepare('DELETE FROM organization_steps WHERE organization_id = ? AND step = ?').bind(id, step)).run(),
    surveys: async (db, id) => (await db.prepare('SELECT moment, hours, reports, satisfaction, renew, comment, answered_at FROM organization_surveys WHERE organization_id = ?').bind(id).all()).results,
    // Cada encuesta se responde una vez.
    answer: async (db, id, row, by, at) => (await db.prepare('INSERT OR IGNORE INTO organization_surveys (organization_id, moment, hours, reports, satisfaction, renew, comment, answered_by, answered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, row.moment, row.hours, row.reports, row.satisfaction, row.renew, row.comment, by, at).run()).meta.changes > 0,
    eventStatement: (db, id, kind, plan, at) => db.prepare('INSERT INTO organization_events (organization_id, kind, plan, at) VALUES (?, ?, ?, ?)').bind(id, kind, plan, at),
    events: async (db) => (await db.prepare('SELECT e.organization_id, e.kind, e.plan, e.at FROM organization_events e ORDER BY e.at').all()).results,
    payments: async (db, id) => (await db.prepare('SELECT * FROM organization_payments WHERE organization_id = ? ORDER BY paid_on DESC, created_at DESC').bind(id).all()).results,
    addPayment: (db, row) => db.prepare('INSERT INTO organization_payments (id, organization_id, plan, seats, amount_cents, method, reference, paid_on, period_from, period_to, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.id, row.organizationId, row.plan, row.seats, row.cents, row.method, row.reference, row.paidOn, row.from, row.to, row.by, row.at).run(),
    voidPayment: async (db, id, payment, at) => (await db.prepare('UPDATE organization_payments SET voided_at = ? WHERE id = ? AND organization_id = ? AND voided_at IS NULL').bind(at, payment, id).run()).meta.changes > 0,
    // El uso de cada organización: cuánta gente entró, empezó y terminó lo asignado, cuándo fue lo último y cuántos minutos de asesoría llevó.
    usage: async (db, since) => (await db.prepare(`SELECT o.id, o.name, o.plan, o.seats, o.active, o.ends_at, o.created_at, o.monthly_cents,
            (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id AND m.left_at IS NULL AND m.seat = 1) AS people,
            (SELECT COUNT(*) FROM organization_invitations i WHERE i.organization_id = o.id AND i.role = 'staff' AND i.accepted_at IS NULL) AS invited,
            (SELECT COUNT(*) FROM organization_assignments a JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.user_id AND m.left_at IS NULL WHERE a.organization_id = o.id) AS assigned,
            (SELECT COUNT(*) FROM organization_assignments a JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.user_id AND m.left_at IS NULL WHERE a.organization_id = o.id AND EXISTS (SELECT 1 FROM lesson_progress p WHERE p.user_id = a.user_id AND p.course_id = a.course_id)) AS started,
            (SELECT COUNT(*) FROM organization_assignments a JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.user_id AND m.left_at IS NULL WHERE a.organization_id = o.id AND EXISTS (SELECT 1 FROM certificates x WHERE x.user_id = a.user_id AND x.course_id = a.course_id AND x.revoked_at IS NULL)) AS finished,
            -- Días, en promedio, entre recibir un curso y ver su primera clase.
            (SELECT AVG(MAX(0, julianday(s.first) - julianday(a.assigned_at))) FROM organization_assignments a JOIN (SELECT user_id, course_id, MIN(completed_at) AS first FROM lesson_progress GROUP BY user_id, course_id) s ON s.user_id = a.user_id AND s.course_id = a.course_id WHERE a.organization_id = o.id) AS start_days,
            (SELECT MIN(a.assigned_at) FROM organization_assignments a WHERE a.organization_id = o.id) AS first_assigned,
            (SELECT COALESCE(SUM(c.minutes), 0) FROM organization_case_messages c JOIN organization_cases k ON k.id = c.case_id WHERE k.organization_id = o.id AND c.created_at >= ?1) AS minutes
        FROM organizations o ORDER BY o.created_at DESC`).bind(since).all()).results
};
