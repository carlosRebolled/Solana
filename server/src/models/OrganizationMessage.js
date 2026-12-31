// Modelo OrganizationMessage (tablas organization_messages y organization_talk_reads): la conversación de cada persona del equipo con quienes dirigen.
// Lo que alguien no ha leído de una conversación: lo escrito por la otra parte después de su última lectura.
const UNREAD = `(SELECT COUNT(*) FROM organization_messages x WHERE x.organization_id = m.organization_id AND x.user_id = m.user_id AND x.from_director = ?3
    AND x.created_at > COALESCE((SELECT r.read_at FROM organization_talk_reads r WHERE r.organization_id = m.organization_id AND r.user_id = ?2 AND r.place = m.user_id), ''))`;

export const OrganizationMessage = {
    createStatement: (db, { id, organizationId, person, author, fromDirector, body, at }) => db.prepare('INSERT INTO organization_messages (id, organization_id, user_id, author_id, from_director, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, organizationId, person, author, fromDirector ? 1 : 0, body, at),

    // Las más nuevas primero; `before`: el mensaje desde el que se pide lo anterior.
    async list(db, organizationId, person, { before = null, limit }) {
        return (await db.prepare(`SELECT m.*, u.full_name AS author FROM organization_messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.organization_id = ?1 AND m.user_id = ?2
            AND (?3 IS NULL OR m.rowid < (SELECT b.rowid FROM organization_messages b WHERE b.id = ?3)) ORDER BY m.rowid DESC LIMIT ?4`).bind(organizationId, person, before, limit).all()).results;
    },

    // Para quien dirige: cada persona del equipo con su último mensaje y lo que falta leer. Primero, las conversaciones más recientes.
    async threads(db, organizationId, reader) {
        return (await db.prepare(`SELECT m.user_id, u.full_name, m.team_group, l.body, l.from_director, l.created_at, ${UNREAD} AS unread FROM organization_members m JOIN users u ON u.id = m.user_id
            LEFT JOIN organization_messages l ON l.rowid = (SELECT MAX(o.rowid) FROM organization_messages o WHERE o.organization_id = m.organization_id AND o.user_id = m.user_id)
            WHERE m.organization_id = ?1 AND m.left_at IS NULL AND m.waiting = 0 AND m.role = 'staff' ORDER BY l.created_at IS NULL, l.created_at DESC, u.full_name COLLATE NOCASE`).bind(organizationId, reader, 0).all()).results;
    },

    // Mensajes sin leer: de una persona del equipo, los suyos; de quien dirige, los de todo el equipo de hoy.
    async unread(db, organizationId, reader, director) {
        return (await db.prepare(`SELECT COALESCE(SUM(${UNREAD}), 0) AS total FROM organization_members m WHERE m.organization_id = ?1 AND m.left_at IS NULL AND m.waiting = 0 AND m.role = 'staff' ${director ? '' : 'AND m.user_id = ?2'}`)
            .bind(organizationId, reader, director ? 0 : 1).first()).total;
    },

    async readAt(db, organizationId, reader, place) {
        return (await db.prepare('SELECT read_at FROM organization_talk_reads WHERE organization_id = ? AND user_id = ? AND place = ?').bind(organizationId, reader, place).first())?.read_at ?? '';
    },
    readStatement: (db, { organizationId, reader, place, at }) => db.prepare(`INSERT INTO organization_talk_reads (organization_id, user_id, place, read_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (organization_id, user_id, place) DO UPDATE SET read_at = excluded.read_at WHERE excluded.read_at > read_at`).bind(organizationId, reader, place, at)
};
