// Modelo OrganizationConsent (tabla organization_consents): el permiso de la madre, el padre o el tutor de una persona de 16 o 17 años.
// El que vale es el último que se pidió para esa persona en esa organización.
const LATEST = "c.state <> 'canceled' AND NOT EXISTS (SELECT 1 FROM organization_consents n WHERE n.organization_id = c.organization_id AND n.user_id = c.user_id AND n.state <> 'canceled' AND (n.created_at > c.created_at OR n.created_at = c.created_at AND n.id > c.id))";
const FULL = `SELECT c.*, u.full_name, u.email, u.adult_on, o.name AS organization_name, r.full_name AS reviewer,
    EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = c.organization_id AND m.user_id = c.user_id AND m.left_at IS NULL) AS here
    FROM organization_consents c JOIN users u ON u.id = c.user_id JOIN organizations o ON o.id = c.organization_id LEFT JOIN users r ON r.id = c.reviewed_by`;

export const OrganizationConsent = {
    // Va en el mismo lote que la entrada al equipo: `joinedAt` comprueba que esa entrada sí se guardó.
    createStatement: (db, { id, organizationId, userId, name, email, language, token, tokenHash, now, expiresAt }, joinedAt = null) => db.prepare(`INSERT INTO organization_consents (id, organization_id, user_id, guardian_name, guardian_email, language, token, token_hash, created_at, sent_at, expires_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10 WHERE EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = ?2 AND m.user_id = ?3 AND m.left_at IS NULL AND m.waiting = 1 AND (?11 IS NULL OR m.joined_at = ?11))`)
        .bind(id, organizationId, userId, name, email, language, token, tokenHash, now, expiresAt, joinedAt),

    // Otro enlace para uno sin firmar, al mismo correo o a uno corregido: el anterior deja de servir.
    async renew(db, id, { name, email, token, tokenHash, now, expiresAt }) {
        return (await db.prepare("UPDATE organization_consents SET guardian_name = ?, guardian_email = ?, token = ?, token_hash = ?, mailed = 0, sent_at = ?, expires_at = ? WHERE id = ? AND state = 'sent'").bind(name, email, token, tokenHash, now, expiresAt, id).run()).meta.changes > 0;
    },
    markMailed: (db, id, tokenHash) => db.prepare('UPDATE organization_consents SET mailed = 1 WHERE id = ? AND token_hash = ?').bind(id, tokenHash).run(),

    findByToken: (db, tokenHash) => db.prepare(`${FULL} WHERE c.token_hash = ?`).bind(tokenHash).first(),
    find: (db, organizationId, id) => db.prepare(`${FULL} WHERE c.id = ? AND c.organization_id = ?`).bind(id, organizationId).first(),
    latest: (db, organizationId, userId) => db.prepare(`${FULL} WHERE c.organization_id = ? AND c.user_id = ? AND ${LATEST}`).bind(organizationId, userId).first(),
    // El de cada persona que sigue en el equipo.
    async latestForTeam(db, organizationId) {
        return (await db.prepare(`${FULL} WHERE c.organization_id = ? AND ${LATEST} AND here = 1`).bind(organizationId).all()).results;
    },
    // Todos, para el panel: primero los que esperan revisión.
    async all(db, organizationId) {
        return (await db.prepare(`${FULL} WHERE c.organization_id = ? ORDER BY c.state <> 'signed', c.created_at DESC`).bind(organizationId).all()).results;
    },

    async sign(db, id, { name, relation, version, document, now }) {
        return (await db.prepare("UPDATE organization_consents SET state = 'signed', signed_at = ?1, signed_name = ?2, relation = ?3, text_version = ?4, document = ?5, token = NULL WHERE id = ?6 AND state = 'sent' AND expires_at >= ?1")
            .bind(now, name, relation, version, document, id).run()).meta.changes > 0;
    },

    // Los tres cambian el permiso y, en el mismo lote, si la persona espera (memberStatement).
    approveStatement: (db, id, by, now) => db.prepare(`UPDATE organization_consents AS c SET state = 'approved', reviewed_by = ?, reviewed_at = ?, reason = NULL WHERE c.id = ? AND c.state = 'signed' AND ${LATEST}
        AND EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = c.organization_id AND m.user_id = c.user_id AND m.left_at IS NULL)`).bind(by, now, id),
    // Solara no lo aprueba, o retira uno aprobado.
    rejectStatement: (db, id, by, reason, now) => db.prepare("UPDATE organization_consents SET state = 'rejected', reviewed_by = ?, reviewed_at = ?, reason = ? WHERE id = ? AND state IN ('signed', 'approved')").bind(by, now, reason, id),
    // Quien firma se niega (antes de firmar) o lo retira (después).
    endStatement: (db, id, now) => db.prepare("UPDATE organization_consents SET state = CASE state WHEN 'sent' THEN 'declined' ELSE 'revoked' END, ended_at = ?, token = NULL WHERE id = ? AND state IN ('sent', 'signed', 'approved')").bind(now, id),
    // Quien ya cumplió 18 no vuelve a esperar.
    memberStatement: (db, id, today) => db.prepare(`UPDATE organization_members AS m SET waiting = (SELECT c.state <> 'approved' AND COALESCE(u.adult_on, '') > ?2 FROM organization_consents c JOIN users u ON u.id = c.user_id WHERE c.id = ?1)
        WHERE m.left_at IS NULL AND EXISTS (SELECT 1 FROM organization_consents c WHERE c.id = ?1 AND c.organization_id = m.organization_id AND c.user_id = m.user_id AND ${LATEST})`).bind(id, today),

    // Al salir del equipo, un enlace sin firmar o por revisar deja de servir. El que ya se aprobó sigue: la cuenta es de la persona.
    cancelStatement: (db, organizationId, userId) => db.prepare(`UPDATE organization_consents SET state = 'canceled', token = NULL WHERE organization_id = ?1 AND user_id = ?2 AND state IN ('sent', 'signed')
        AND EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = ?1 AND m.user_id = ?2 AND m.left_at IS NOT NULL)`).bind(organizationId, userId),

    // Quienes esperaban y ya cumplieron 18: no necesitan permiso.
    async grownUp(db, today) {
        return (await db.prepare('SELECT m.organization_id, m.user_id FROM organization_members m JOIN users u ON u.id = m.user_id WHERE m.waiting = 1 AND m.left_at IS NULL AND (u.adult_on IS NULL OR u.adult_on <= ?)').bind(today).all()).results;
    },
    releaseStatement: (db, organizationId, userId) => db.prepare('UPDATE organization_members SET waiting = 0 WHERE organization_id = ? AND user_id = ? AND waiting = 1').bind(organizationId, userId)
};
