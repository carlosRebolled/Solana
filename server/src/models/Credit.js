// Modelo Credit (tabla credit_ledger y columnas de referidos de users): movimientos de créditos.
// Créditos disponibles de una persona, en SQL: ganados menos usados, sin contar los apartados en pedidos
// pendientes. `user` es el parámetro con su id (por ejemplo, ?1).
export const availableCredits = (user) => `(COALESCE((SELECT SUM(amount) FROM credit_ledger WHERE user_id = ${user}), 0)
    - COALESCE((SELECT SUM(credits_used) FROM orders WHERE user_id = ${user} AND status = 'pending'), 0))`;

export const Credit = {
    async balance(db, userId) {
        const row = await db.prepare(`SELECT ${availableCredits('?1')} AS balance`).bind(userId).first();
        return row.balance;
    },

    // Créditos apartados en pagos sin terminar, con los cursos de cada uno: al volver a pagar con créditos, de esos cursos o de
    // otros, el pedido anterior se cancela y quedan libres.
    async held(db, userId) {
        const { results } = await db.prepare(`SELECT o.credits_used AS credits, (SELECT json_group_array(i.course_id) FROM order_items i WHERE i.order_id = o.id) AS courses
            FROM orders o WHERE o.user_id = ? AND o.status = 'pending' AND o.credits_used > 0 AND o.provider_capture_id IS NULL AND o.capturing_at IS NULL`).bind(userId).all();
        return results.map((row) => ({ credits: row.credits, courses: JSON.parse(row.courses) }));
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

    // INSERT OR IGNORE: si la tarea ya se premió, no pasa nada. Con `orderStatus`, el movimiento se guarda
    // solo si el pedido está en ese estado (va en el mismo lote que lo cambia).
    addStatement: (db, { userId, amount, reason, reference = '', orderId = null, note = null, createdBy = null, orderStatus = null }) => db.prepare(`INSERT OR IGNORE INTO credit_ledger
        (user_id, amount, reason, reference, order_id, note, created_by)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE ?8 IS NULL OR EXISTS (SELECT 1 FROM orders WHERE id = ?5 AND status = ?8)`)
        .bind(userId, amount, reason, String(reference), orderId, note, createdBy, orderStatus),

    // Créditos ganados con un pedido (compra y referidos), para revertirlos si se reembolsa.
    async earnedWithOrder(db, orderId) {
        const { results } = await db.prepare("SELECT id, user_id, amount FROM credit_ledger WHERE order_id = ? AND amount > 0 AND reason IN ('purchase', 'referrer', 'referred')").bind(orderId).all();
        return results;
    },

    findByCode: (db, code) => db.prepare("SELECT id, status, email, phone FROM users WHERE referral_code = ?").bind(code).first(),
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
