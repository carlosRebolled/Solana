// Modelo OrganizationNote (tablas organization_notes y organization_note_reads): los avisos de quien dirige a su equipo y quién marcó «Enterado».
// A quién le toca un aviso: a quien sigue en el equipo, no lo escribió y es de ese grupo, si el aviso es de uno.
const READERS = 'm.organization_id = n.organization_id AND m.left_at IS NULL AND m.waiting = 0 AND m.user_id IS NOT n.created_by AND (n.team_group IS NULL OR m.team_group = n.team_group)';

export const OrganizationNote = {
    createStatement: (db, { id, organizationId, title, body, group, by, at }) => db.prepare('INSERT INTO organization_notes (id, organization_id, title, body, team_group, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, organizationId, title, body, group, by, at),

    async count(db, organizationId) {
        return (await db.prepare('SELECT COUNT(*) AS total FROM organization_notes WHERE organization_id = ?').bind(organizationId).first()).total;
    },

    // Para quien dirige: cada aviso con las personas a las que les toca y cuándo lo leyó cada una.
    async forDirector(db, organizationId) {
        const { results } = await db.prepare(`SELECT n.*, u.full_name AS author, (SELECT json_group_array(json_object('id', m.user_id, 'readAt', r.read_at)) FROM organization_members m
                LEFT JOIN organization_note_reads r ON r.note_id = n.id AND r.user_id = m.user_id WHERE ${READERS}) AS people
            FROM organization_notes n LEFT JOIN users u ON u.id = n.created_by WHERE n.organization_id = ? ORDER BY n.created_at DESC, n.id`).bind(organizationId).all();
        return results.map(({ people, ...row }) => ({ ...row, people: JSON.parse(people) }));
    },

    // Para una persona del equipo: los que le tocan, con su propia marca.
    async forMember(db, organizationId, userId) {
        return (await db.prepare(`SELECT n.*, u.full_name AS author, r.read_at FROM organization_notes n JOIN organization_members m ON ${READERS} AND m.user_id = ?2 LEFT JOIN users u ON u.id = n.created_by
            LEFT JOIN organization_note_reads r ON r.note_id = n.id AND r.user_id = ?2 WHERE n.organization_id = ?1 ORDER BY n.created_at DESC, n.id`).bind(organizationId, userId).all()).results;
    },

    async readers(db, id) {
        return (await db.prepare(`SELECT m.user_id FROM organization_notes n JOIN organization_members m ON ${READERS} WHERE n.id = ?`).bind(id).all()).results.map((row) => row.user_id);
    },

    // Falso si el aviso no es de esa organización o no le toca a esa persona. Volver a marcarlo conserva la primera fecha.
    async read(db, organizationId, id, userId, at) {
        const mine = await db.prepare(`SELECT 1 FROM organization_notes n JOIN organization_members m ON ${READERS} AND m.user_id = ? WHERE n.id = ? AND n.organization_id = ?`).bind(userId, id, organizationId).first();
        if (mine) await db.prepare('INSERT OR IGNORE INTO organization_note_reads (note_id, user_id, read_at) VALUES (?, ?, ?)').bind(id, userId, at).run();
        return Boolean(mine);
    },

    async delete(db, organizationId, id) {
        return (await db.prepare('DELETE FROM organization_notes WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0;
    }
};
