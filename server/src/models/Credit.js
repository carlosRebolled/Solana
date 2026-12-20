// Modelo Credit (tabla credit_ledger y columnas de referidos de users): movimientos de créditos.
export const Credit = {
    // Créditos ganados menos usados, sin contar los apartados en pedidos pendientes.
    async balance(db, userId) {
        const row = await db.prepare(`SELECT COALESCE((SELECT SUM(amount) FROM credit_ledger WHERE user_id = ?1), 0)
            - COALESCE((SELECT SUM(credits_used) FROM orders WHERE user_id = ?1 AND status = 'pending'), 0) AS balance`).bind(userId).first();
        return row.balance;
    },

    async history(db, userId, limit = 50) {
        const { results } = await db.prepare('SELECT id, amount, reason, reference, order_id, note, created_at FROM credit_ledger WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?')
            .bind(userId, limit).all();
        return results;
    },

    // Cuántas veces y cuántos créditos se ganaron por cada motivo (para mostrar qué tareas están hechas).
    async earnedByReason(db, userId) {
        const { results } = await db.prepare('SELECT reason, COUNT(*) AS times, SUM(amount) AS credits FROM credit_ledger WHERE user_id = ? AND amount > 0 GROUP BY reason').bind(userId).all();
        return Object.fromEntries(results.map((row) => [row.reason, { times: row.times, credits: row.credits }]));
    },

    // Referencias premiadas de un motivo (por ejemplo, los cursos con opinión).
    async references(db, userId, reason) {
        const { results } = await db.prepare('SELECT reference FROM credit_ledger WHERE user_id = ? AND reason = ?').bind(userId, reason).all();
        return results.map((row) => row.reference);
    },

    // INSERT OR IGNORE: si la tarea ya se premió, no pasa nada.
    addStatement: (db, { userId, amount, reason, reference = '', orderId = null, note = null, createdBy = null }) => db.prepare(`INSERT OR IGNORE INTO credit_ledger
        (user_id, amount, reason, reference, order_id, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(userId, amount, reason, String(reference), orderId, note, createdBy),

    // Créditos ganados con un pedido (compra y referidos), para revertirlos si se reembolsa.
    async earnedWithOrder(db, orderId) {
        const { results } = await db.prepare("SELECT id, user_id, amount FROM credit_ledger WHERE order_id = ? AND amount > 0 AND reason IN ('purchase', 'referrer', 'referred')").bind(orderId).all();
        return results;
    },

    findByCode: (db, code) => db.prepare("SELECT id, status FROM users WHERE referral_code = ?").bind(code).first(),
    setCode: (db, userId, code) => db.prepare('UPDATE users SET referral_code = ? WHERE id = ? AND referral_code IS NULL').bind(code, userId).run(),
    setReferrer: (db, userId, referrerId) => db.prepare('UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL AND id != ?').bind(referrerId, userId, referrerId).run(),

    // Personas que se registraron con el enlace y cuántas ya compraron.
    async referralStats(db, userId) {
        const row = await db.prepare(`SELECT COUNT(*) AS invited,
                (SELECT COUNT(*) FROM credit_ledger WHERE user_id = ?1 AND reason = 'referrer') AS rewarded
            FROM users WHERE referred_by = ?1`).bind(userId).first();
        return { invited: row.invited, rewarded: row.rewarded };
    },

    // Cifras del programa para el panel.
    async totals(db) {
        const row = await db.prepare(`SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS earned,
                COALESCE(-SUM(CASE WHEN reason = 'spend' THEN amount ELSE 0 END), 0) AS spent,
                (SELECT COUNT(*) FROM users WHERE referred_by IS NOT NULL) AS referred,
                COUNT(CASE WHEN reason = 'referrer' THEN 1 END) AS referralsRewarded
            FROM credit_ledger`).first();
        return row;
    }
};
