// Modelo Organization (tablas organizations, organization_members y organization_invitations): campamentos y su equipo.
const FIELDS = ['name', 'contact', 'plan', 'seats', 'active', 'ends_at', 'notes', 'minors', 'course_quota', 'monthly_cents'];
const USED = '(SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id AND m.left_at IS NULL AND m.seat = 1)';
const WITH_USED = `SELECT o.*, ${USED} AS used, (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id AND m.left_at IS NULL AND m.role = 'director') AS directors,
    (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id AND m.left_at IS NULL) AS people,
    (SELECT COUNT(*) FROM organization_cases c WHERE c.organization_id = o.id AND c.waiting = 1) AS cases_waiting,
    (SELECT COUNT(*) FROM organization_consents c JOIN organization_members m ON m.organization_id = c.organization_id AND m.user_id = c.user_id AND m.left_at IS NULL WHERE c.organization_id = o.id AND c.state = 'signed') AS consents_waiting,
    (SELECT json_group_array(t.course_id) FROM (SELECT course_id FROM organization_courses WHERE organization_id = o.id ORDER BY position) t) AS courses,
    (SELECT i.token FROM organization_invitations i WHERE i.organization_id = o.id AND i.role = 'director' AND i.accepted_at IS NULL AND i.token IS NOT NULL AND i.expires_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now') ORDER BY i.created_at DESC LIMIT 1) AS director_token FROM organizations o`;
const OPEN = 'o.active = 1 AND (o.ends_at IS NULL OR o.ends_at >= ?)';
// Queda otro director además de la persona: sin director nadie podría administrar el equipo.
const ANOTHER_DIRECTOR = "EXISTS (SELECT 1 FROM organization_members d WHERE d.organization_id = ? AND d.user_id <> ? AND d.role = 'director' AND d.left_at IS NULL)";

export const Organization = {
    find: (db, id) => db.prepare(`${WITH_USED} WHERE o.id = ?`).bind(id).first(),
    findByCode: (db, code) => db.prepare(`${WITH_USED} WHERE o.join_code = ?`).bind(code).first(),

    async all(db) {
        return (await db.prepare(`${WITH_USED} ORDER BY o.created_at DESC`).all()).results;
    },

    create: (db, { id, joinCode, createdBy, now }, data) => db.prepare(`INSERT INTO organizations (id, join_code, created_by, created_at, ${FIELDS.join(', ')}) VALUES (?, ?, ?, ?, ${FIELDS.map(() => '?').join(', ')})`)
        .bind(id, joinCode, createdBy, now, ...FIELDS.map((field) => data[field])).run(),

    // No baja los asientos por debajo de los que ya están en uso.
    async update(db, id, data) {
        const result = await db.prepare(`UPDATE organizations AS o SET ${FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE o.id = ? AND ${USED} <= ?`).bind(...FIELDS.map((field) => data[field]), id, data.seats).run();
        return result.meta.changes > 0;
    },

    disable: (db, id) => db.prepare('UPDATE organizations SET active = 0 WHERE id = ?').bind(id).run(),
    // Solo si nadie ha entrado nunca: con equipo se conserva su historial.
    async delete(db, id) {
        return (await db.prepare('DELETE FROM organizations WHERE id = ? AND NOT EXISTS (SELECT 1 FROM organization_members WHERE organization_id = ?)').bind(id, id).run()).meta.changes > 0;
    },
    setJoinCode: (db, id, code) => db.prepare('UPDATE organizations SET join_code = ? WHERE id = ?').bind(code, id).run(),

    // ---------- Equipo ----------

    member: (db, id, userId) => db.prepare('SELECT * FROM organization_members WHERE organization_id = ? AND user_id = ?').bind(id, userId).first(),

    // Las organizaciones en las que está la persona, para el menú del campus.
    // `courses`: los que esa organización le asignó; con ellos se arma «Mis cursos» de su campus del equipo.
    async forUser(db, userId) {
        const rows = (await db.prepare(`SELECT o.id, o.name, m.role, (SELECT json_group_array(a.course_id) FROM organization_assignments a WHERE a.organization_id = o.id AND a.user_id = m.user_id AND m.seat = 1 AND m.waiting = 0) AS courses,
                (SELECT json_group_array(json_object('course', t.course_id, 'opensOn', t.opens_on, 'dueOn', max(t.due_on, coalesce(a.due_on, t.due_on))))
                    FROM organization_assignments a JOIN organization_courses t ON t.organization_id = a.organization_id AND t.course_id = a.course_id
                    WHERE a.organization_id = o.id AND a.user_id = m.user_id AND (t.opens_on IS NOT NULL OR t.due_on IS NOT NULL)) AS windows
            FROM organization_members m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = ? AND m.left_at IS NULL ORDER BY m.joined_at`).bind(userId).all()).results;
        return rows.map((row) => ({ ...row, courses: JSON.parse(row.courses), windows: JSON.parse(row.windows) }));
    },

    async members(db, id) {
        return (await db.prepare(`SELECT m.user_id, m.role, m.seat, m.joined_at, m.team_group, m.waiting, m.position_id, m.site_id, m.ends_on, m.returned, u.adult_on, u.full_name, u.email FROM organization_members m JOIN users u ON u.id = m.user_id
            WHERE m.organization_id = ? AND m.left_at IS NULL ORDER BY m.role, u.full_name COLLATE NOCASE`).bind(id).all()).results;
    },

    // Entrar, en un solo lote: solo si la organización está activa, queda asiento y la invitación (si la hay) sigue sin usar.
    joinStatements(db, { id, userId, role, invitation = null, waiting = 0, now }) {
        const seat = role === 'staff' ? 1 : 0;
        return [
            db.prepare(`INSERT INTO organization_members (organization_id, user_id, role, seat, joined_at, waiting)
                SELECT o.id, ?, ?, ?, ?, ? FROM organizations o WHERE o.id = ? AND ${OPEN} AND (? = 0 OR ${USED} < o.seats)
                AND (? IS NULL OR EXISTS (SELECT 1 FROM organization_invitations i WHERE i.id = ? AND i.accepted_at IS NULL AND i.expires_at >= ?))
                ON CONFLICT (organization_id, user_id) DO UPDATE SET role = excluded.role, seat = CASE WHEN left_at IS NULL THEN seat ELSE excluded.seat END, joined_at = excluded.joined_at, left_at = NULL, removed_by = NULL, waiting = excluded.waiting, team_group = CASE WHEN left_at IS NULL THEN team_group END, ends_on = CASE WHEN left_at IS NULL THEN ends_on END, returned = CASE WHEN left_at IS NULL THEN returned ELSE 1 END`)
                .bind(userId, role, seat, now, waiting, id, now, seat, invitation, invitation, now),
            ...(invitation ? [db.prepare('UPDATE organization_invitations SET accepted_at = ?, accepted_by = ?, token = NULL WHERE id = ? AND accepted_at IS NULL AND EXISTS (SELECT 1 FROM organization_members WHERE organization_id = ? AND user_id = ? AND joined_at = ?)')
                .bind(now, userId, invitation, id, userId, now)] : [])
        ];
    },

    // Cambia el permiso y si toma cursos. No deja a la organización sin director ni pasa del límite de asientos.
    updateMemberStatement: (db, id, userId, { role, seat }) => db.prepare(`UPDATE organization_members SET role = ?, seat = ? WHERE organization_id = ? AND user_id = ? AND left_at IS NULL
            AND (? = 'director' OR role = 'staff' OR ${ANOTHER_DIRECTOR}) AND (? = 0 OR seat = 1 OR (SELECT ${USED} < o.seats FROM organizations o WHERE o.id = ?))`)
            .bind(role, seat, id, userId, role, id, userId, seat, id),

    async setGroup(db, id, group, people) {
        return (await db.prepare('UPDATE organization_members SET team_group = ? WHERE organization_id = ? AND left_at IS NULL AND user_id IN (SELECT value FROM json_each(?))').bind(group, id, JSON.stringify(people)).run()).meta.changes > 0;
    },
    setAutoRemind: (db, id, on) => db.prepare('UPDATE organizations SET auto_remind = ? WHERE id = ?').bind(on ? 1 : 0, id).run(),
    setSeason: (db, id, day) => db.prepare('UPDATE organizations SET season_on = ? WHERE id = ?').bind(day, id).run(),

    // `removedBy`: quién lo sacó; null si se fue por su cuenta.
    leaveStatement: (db, id, userId, removedBy, now) => db.prepare(`UPDATE organization_members SET left_at = ?, removed_by = ? WHERE organization_id = ? AND user_id = ? AND left_at IS NULL AND (role = 'staff' OR ${ANOTHER_DIRECTOR})`)
            .bind(now, removedBy, id, userId, id, userId),

    // ---------- Invitaciones por correo ----------

    findInvitation: (db, tokenHash) => db.prepare('SELECT * FROM organization_invitations WHERE token_hash = ?').bind(tokenHash).first(),

    // Las que faltan por usar.
    async invitations(db, id) {
        return (await db.prepare('SELECT id, email, role, token, created_at, expires_at FROM organization_invitations WHERE organization_id = ? AND accepted_at IS NULL ORDER BY created_at DESC, email').bind(id).all()).results;
    },

    // Invitar otra vez al mismo correo cambia el enlace: el anterior deja de servir.
    inviteStatement: (db, { id, organizationId, email, role, token, tokenHash, invitedBy, now, expiresAt }) => db.prepare(`INSERT INTO organization_invitations (id, organization_id, email, role, token, token_hash, invited_by, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (organization_id, email) DO UPDATE SET id = excluded.id, role = excluded.role, token = excluded.token, token_hash = excluded.token_hash, invited_by = excluded.invited_by,
        created_at = excluded.created_at, expires_at = excluded.expires_at, accepted_at = NULL, accepted_by = NULL`).bind(id, organizationId, email, role, token, tokenHash, invitedBy, now, expiresAt),

    async cancelInvitation(db, organizationId, id) {
        return (await db.prepare('DELETE FROM organization_invitations WHERE id = ? AND organization_id = ? AND accepted_at IS NULL').bind(id, organizationId).run()).meta.changes > 0;
    },

    // Los códigos de los enlaces no salen aquí: el panel los pide como enlaces (withLinks, en OrganizationService).
    serialize: ({ join_code: joinCode, director_token: directorToken, ...row }) => ({ ...row, active: Boolean(row.active), minors: Boolean(row.minors), courses: JSON.parse(row.courses || '[]') })
};
