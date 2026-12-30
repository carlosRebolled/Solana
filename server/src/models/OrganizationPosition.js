// Modelo OrganizationPosition (tablas organization_positions, organization_position_courses y organization_sites): los puestos con sus
// cursos, las sedes y a quién le toca cada uno.
const HERE = 'm.left_at IS NULL AND m.seat = 1 AND m.waiting = 0';
const FITS = "(pc.who = 'all' OR (pc.who = 'returning') = m.returned)";

export const OrganizationPosition = {
    async all(db, id) {
        return (await db.prepare(`SELECT p.*, (SELECT json_group_array(json_object('course', pc.course_id, 'who', pc.who)) FROM organization_position_courses pc WHERE pc.position_id = p.id) AS courses
            FROM organization_positions p WHERE p.organization_id = ? ORDER BY p.name`).bind(id).all()).results.map((row) => ({ ...row, courses: JSON.parse(row.courses) }));
    },
    // Guardar deja los cursos del puesto igual que la lista. Lo que ya se asignó antes no se quita.
    saveStatements: (db, { id, organizationId, name, months, courses, at }) => [
        db.prepare(`INSERT INTO organization_positions (id, organization_id, name, refresh_months, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
            ON CONFLICT (id) DO UPDATE SET name = excluded.name, refresh_months = excluded.refresh_months WHERE organization_id = ?2`).bind(id, organizationId, name, months, at),
        db.prepare('DELETE FROM organization_position_courses WHERE position_id = ?').bind(id),
        db.prepare(`INSERT INTO organization_position_courses (position_id, course_id, who) SELECT ?1, json_extract(value, '$.course'), json_extract(value, '$.who') FROM json_each(?2)`).bind(id, JSON.stringify(courses))
    ],
    delete: async (db, organizationId, id) => (await db.prepare('DELETE FROM organization_positions WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0,

    setStatement: (db, id, column, value, people) => db.prepare(`UPDATE organization_members SET ${{ position: 'position_id', site: 'site_id', ends: 'ends_on' }[column]} = ? WHERE organization_id = ? AND left_at IS NULL AND user_id IN (SELECT value FROM json_each(?))`).bind(value, id, JSON.stringify(people)),

    // Los cursos obligatorios de cada puesto que todavía no tiene su gente. `list`: qué se asignaría; sin él, se asigna.
    missing: async (db, id) => (await db.prepare(`SELECT m.user_id, pc.course_id FROM organization_members m JOIN organization_position_courses pc ON pc.position_id = m.position_id
        JOIN organization_courses t ON t.organization_id = m.organization_id AND t.course_id = pc.course_id
        WHERE m.organization_id = ?1 AND ${HERE} AND ${FITS} AND NOT EXISTS (SELECT 1 FROM organization_assignments a WHERE a.organization_id = ?1 AND a.user_id = m.user_id AND a.course_id = pc.course_id)`).bind(id).all()).results,
    assignStatement: (db, id, rows, by, at) => db.prepare(`INSERT OR IGNORE INTO organization_assignments (organization_id, user_id, course_id, assigned_by, assigned_at)
        SELECT ?1, json_extract(value, '$.user_id'), json_extract(value, '$.course_id'), ?3, ?4 FROM json_each(?2)`).bind(id, JSON.stringify(rows), by, at),
    // Cuántos cursos recibió cada persona desde un día.
    assignedSince: async (db, id, since) => new Map((await db.prepare('SELECT user_id, COUNT(*) AS n FROM organization_assignments WHERE organization_id = ? AND assigned_at >= ? GROUP BY user_id').bind(id, since).all()).results.map((row) => [row.user_id, row.n])),

    // ---------- Sedes ----------
    sites: async (db, id) => (await db.prepare('SELECT id, name FROM organization_sites WHERE organization_id = ? ORDER BY name').bind(id).all()).results,
    addSite: (db, id, organizationId, name, at) => db.prepare('INSERT INTO organization_sites (id, organization_id, name, created_at) VALUES (?, ?, ?, ?)').bind(id, organizationId, name, at).run(),
    deleteSite: async (db, organizationId, id) => (await db.prepare('DELETE FROM organization_sites WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0,

    // Quienes terminaron su último día y siguen dentro.
    finishedStay: async (db, today) => (await db.prepare("SELECT organization_id, user_id FROM organization_members WHERE left_at IS NULL AND role = 'staff' AND ends_on < ?").bind(today).all()).results,
    // Quienes estuvieron en el equipo y ya no: para invitarlos a la temporada siguiente. Quien fue sacado no sale.
    former: async (db, id) => (await db.prepare(`SELECT u.email, u.full_name AS name, m.left_at FROM organization_members m JOIN users u ON u.id = m.user_id WHERE m.organization_id = ? AND m.left_at IS NOT NULL AND m.removed_by IS NULL ORDER BY m.left_at DESC LIMIT 200`).bind(id).all()).results
};
