// Modelo OrganizationIdea (tablas organization_ideas y organization_idea_comments): la lluvia de ideas de un equipo.
const VIEW = 'SELECT i.*, u.full_name AS author, (SELECT COUNT(*) FROM organization_idea_comments c WHERE c.idea_id = i.id) AS comments FROM organization_ideas i LEFT JOIN users u ON u.id = i.created_by WHERE i.organization_id = ?';

export const OrganizationIdea = {
    // Falso si ya hay `limit`.
    async create(db, { id, organizationId, title, body, by, at }, limit) {
        return (await db.prepare(`INSERT INTO organization_ideas (id, organization_id, title, body, created_by, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
            WHERE (SELECT COUNT(*) FROM organization_ideas WHERE organization_id = ?2) < ?7`).bind(id, organizationId, title, body, by, at, limit).run()).meta.changes > 0;
    },
    async all(db, organizationId) {
        return (await db.prepare(`${VIEW} ORDER BY i.closed, i.created_at DESC, i.id`).bind(organizationId).all()).results;
    },
    find: (db, organizationId, id) => db.prepare(`${VIEW} AND i.id = ?`).bind(organizationId, id).first(),
    async update(db, organizationId, id, { title, body, closed }, at) {
        return (await db.prepare(`UPDATE organization_ideas SET updated_at = CASE WHEN title IS NOT ?1 OR body IS NOT ?2 THEN ?4 ELSE updated_at END, title = ?1, body = ?2, closed = ?3 WHERE id = ?5 AND organization_id = ?6`)
            .bind(title, body, closed ? 1 : 0, at, id, organizationId).run()).meta.changes > 0;
    },
    async delete(db, organizationId, id) {
        return (await db.prepare('DELETE FROM organization_ideas WHERE id = ? AND organization_id = ?').bind(id, organizationId).run()).meta.changes > 0;
    },
    // Publicadas por otra persona después de la última vez que entró.
    async unread(db, organizationId, reader, since) {
        return (await db.prepare('SELECT COUNT(*) AS total FROM organization_ideas WHERE organization_id = ? AND created_by IS NOT ? AND created_at > ?').bind(organizationId, reader, since).first()).total;
    },

    async comments(db, id) {
        return (await db.prepare(`SELECT c.*, u.full_name AS author, (SELECT m.role FROM organization_members m JOIN organization_ideas i ON i.organization_id = m.organization_id WHERE i.id = c.idea_id AND m.user_id = c.author_id AND m.left_at IS NULL) AS role
            FROM organization_idea_comments c JOIN users u ON u.id = c.author_id WHERE c.idea_id = ? ORDER BY c.rowid`).bind(id).all()).results;
    },
    // Falso si la idea se cerró mientras tanto o ya tiene `limit` comentarios.
    async comment(db, { id, idea, author, body, at }, limit) {
        return (await db.prepare(`INSERT INTO organization_idea_comments (id, idea_id, author_id, body, created_at) SELECT ?1, i.id, ?3, ?4, ?5 FROM organization_ideas i
            WHERE i.id = ?2 AND i.closed = 0 AND (SELECT COUNT(*) FROM organization_idea_comments WHERE idea_id = ?2) < ?6`).bind(id, idea, author, body, at, limit).run()).meta.changes > 0;
    },
    async editComment(db, idea, id, author, body, at) {
        return (await db.prepare('UPDATE organization_idea_comments SET body = ?, updated_at = ? WHERE id = ? AND idea_id = ? AND author_id = ? AND EXISTS (SELECT 1 FROM organization_ideas i WHERE i.id = idea_id AND i.closed = 0)').bind(body, at, id, idea, author).run()).meta.changes > 0;
    },
    // `author`: null para quien dirige, que puede borrar cualquiera.
    async deleteComment(db, idea, id, author) {
        return (await db.prepare('DELETE FROM organization_idea_comments WHERE id = ?1 AND idea_id = ?2 AND (?3 IS NULL OR author_id = ?3)').bind(id, idea, author).run()).meta.changes > 0;
    }
};
