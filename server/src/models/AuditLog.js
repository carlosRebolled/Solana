// Modelo AuditLog (tabla audit_log): cada cambio hecho desde el panel.
export const AuditLog = {
    create: (db, { userId, action, target, detail, ip }) => db.prepare('INSERT INTO audit_log (user_id, action, target, detail, ip) VALUES (?, ?, ?, ?, ?)')
        .bind(userId, action, target, detail ? JSON.stringify(detail).slice(0, 4000) : null, ip).run(),

    // Si quien hizo el cambio ya no tiene cuenta, `user_label` trae su correo (quedó anotado al borrarla).
    async page(db, { limit, offset }) {
        const { results } = await db.prepare(`SELECT a.*, u.full_name, u.email, CASE WHEN u.id IS NULL THEN (SELECT json_extract(d.detail, '$.email') || ' (cuenta borrada)'
                FROM audit_log d WHERE d.action = 'user.delete' AND d.target = a.user_id ORDER BY d.id DESC LIMIT 1) END AS user_label
            FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
            ORDER BY a.id DESC LIMIT ${limit} OFFSET ${offset}`).all();
        return results;
    }
};
