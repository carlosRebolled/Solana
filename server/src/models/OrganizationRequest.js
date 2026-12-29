// Modelo OrganizationRequest (tabla organization_requests): lo que una persona del equipo le pide a quien dirige, y su respuesta.
const HERE = 'JOIN organization_members m ON m.organization_id = r.organization_id AND m.user_id = r.user_id AND m.left_at IS NULL';

export const OrganizationRequest = {
    // Falso si ya tiene `limit` pedidos sin responder: se cuenta en la misma consulta, así dos toques seguidos no pasan el límite.
    async create(db, { id, organizationId, userId, course, message, at }, limit) {
        return (await db.prepare(`INSERT INTO organization_requests (id, organization_id, user_id, course_id, message, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
            WHERE (SELECT COUNT(*) FROM organization_requests WHERE organization_id = ?2 AND user_id = ?3 AND answered_at IS NULL) < ?7`).bind(id, organizationId, userId, course, message, at, limit).run()).meta.changes > 0;
    },

    // Los que esperan respuesta, del más viejo al más nuevo, de quienes siguen en el equipo.
    async pending(db, organizationId) {
        return (await db.prepare(`SELECT r.*, u.full_name FROM organization_requests r ${HERE} JOIN users u ON u.id = r.user_id WHERE r.organization_id = ? AND r.answered_at IS NULL ORDER BY r.created_at, r.id`).bind(organizationId).all()).results;
    },

    // Los de una persona: primero los pendientes y después sus últimas respuestas.
    async own(db, organizationId, userId, limit) {
        return (await db.prepare(`SELECT r.*, a.full_name AS answered_name FROM organization_requests r LEFT JOIN users a ON a.id = r.answered_by WHERE r.organization_id = ? AND r.user_id = ?
            ORDER BY r.answered_at IS NOT NULL, COALESCE(r.answered_at, r.created_at) DESC LIMIT ?`).bind(organizationId, userId, limit).all()).results;
    },

    // La persona a la que se le respondió; null si el pedido no es de esa organización, ya tenía respuesta o quien lo hizo ya salió.
    async answer(db, organizationId, id, { reply, by, at }) {
        return (await db.prepare(`UPDATE organization_requests SET reply = ?, answered_by = ?, answered_at = ? WHERE id = ? AND organization_id = ? AND answered_at IS NULL
            AND EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = organization_requests.organization_id AND m.user_id = organization_requests.user_id AND m.left_at IS NULL) RETURNING user_id`).bind(reply, by, at, id, organizationId).first())?.user_id ?? null;
    }
};
