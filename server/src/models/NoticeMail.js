// Modelo NoticeMail (tabla notice_mails): qué avisos del campus ya salieron además por correo, uno por persona.
const KINDS = ['purchase', 'course_open', 'call_confirmed', 'certificate'];

export const NoticeMail = {
    // Los que faltan por enviar desde `since`. Un aviso retirado o de una cuenta desactivada no sale.
    async pending(db, { since, limit }) {
        return (await db.prepare(`SELECT n.id, n.kind, n.title_es, n.title_en, n.body_es, n.body_en, n.link, u.id AS user_id, u.email, u.first_name AS name, u.language
            FROM notifications n JOIN notification_recipients r ON r.notification_id = n.id JOIN users u ON u.id = r.user_id AND u.status = 'active'
            WHERE n.created_at >= ? AND n.withdrawn_at IS NULL AND n.kind IN (${KINDS.map((kind) => `'${kind}'`).join(', ')})
                AND NOT EXISTS (SELECT 1 FROM notice_mails m WHERE m.notification_id = n.id AND m.user_id = u.id)
            ORDER BY n.id LIMIT ?`).bind(since, limit).all()).results;
    },
    // Se aparta antes de enviar: si dos peticiones llegan a la vez, solo una lo manda. Falso si ya estaba.
    async claim(db, noticeId, userId, at) {
        return (await db.prepare('INSERT OR IGNORE INTO notice_mails (notification_id, user_id, created_at) VALUES (?, ?, ?)').bind(noticeId, userId, at).run()).meta.changes > 0;
    },
    release: (db, noticeId, userId) => db.prepare('DELETE FROM notice_mails WHERE notification_id = ? AND user_id = ?').bind(noticeId, userId).run()
};
