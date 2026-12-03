// Modelo MailLog (tabla mail_log): cada intento de enviar un correo, sin destinatario ni contenido.
export const MailLog = {
    create: (db, { kind, provider, ok }) => db.prepare('INSERT INTO mail_log (kind, provider, ok) VALUES (?, ?, ?)')
        .bind(kind, provider, ok ? 1 : 0).run(),

    // Enviados y fallidos desde `since` (ISO).
    async countSince(db, since) {
        const row = await db.prepare('SELECT COALESCE(SUM(ok), 0) AS sent, COALESCE(SUM(1 - ok), 0) AS failed FROM mail_log WHERE sent_at > ?').bind(since).first();
        return { sent: row?.sent ?? 0, failed: row?.failed ?? 0 };
    },

    deleteOlderStatement: (db, before) => db.prepare('DELETE FROM mail_log WHERE sent_at < ?').bind(before)
};
