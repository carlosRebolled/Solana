// Modelo Coupon (tabla coupons). `value` es un porcentaje o un monto en centavos según `kind`.
export const COUPON_KINDS = ['percent', 'amount'];

const FIELDS = ['kind', 'value', 'label_es', 'label_en', 'active', 'max_uses', 'expires_at'];

// Forma única de escribir un código: mayúsculas y sin espacios.
export const normalizeCode = (code) => String(code ?? '').trim().toUpperCase().replace(/\s+/g, '');

export const Coupon = {
    find: (db, code) => db.prepare('SELECT * FROM coupons WHERE code = ?').bind(code).first(),

    async exists(db, code) {
        return Boolean(await db.prepare('SELECT 1 FROM coupons WHERE code = ?').bind(code).first());
    },

    // Un código sirve una sola vez por persona: cuenta los pedidos que sí pagó.
    async usedBy(db, code, userId) {
        return Boolean(await db.prepare("SELECT 1 FROM orders WHERE coupon_code = ? AND user_id = ? AND status = 'paid' LIMIT 1").bind(code, userId).first());
    },

    async anyActive(db) {
        const { results } = await db.prepare('SELECT 1 FROM coupons WHERE active = 1 LIMIT 1').all();
        return results.length > 0;
    },

    // Con los pedidos pagados que lo usaron y lo que dejaron (sin lo devuelto ni los de prueba).
    async all(db) {
        const { results } = await db.prepare(`SELECT c.*, COUNT(o.id) AS orders, COALESCE(SUM(o.total_cents - o.refunded_cents), 0) AS sold_cents FROM coupons c
            LEFT JOIN orders o ON o.coupon_code = c.code AND o.status = 'paid' AND o.provider <> 'demo' GROUP BY c.code ORDER BY c.created_at DESC, c.code`).all();
        return results;
    },

    create: (db, code, data) => db.prepare(`INSERT INTO coupons (code, ${FIELDS.join(', ')}) VALUES (?, ${FIELDS.map(() => '?').join(', ')})`)
        .bind(code, ...FIELDS.map((field) => data[field])).run(),

    async update(db, code, data) {
        const result = await db.prepare(`UPDATE coupons SET ${FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE code = ?`)
            .bind(...FIELDS.map((field) => data[field]), code).run();
        return result.meta.changes;
    },

    disable: (db, code) => db.prepare('UPDATE coupons SET active = 0 WHERE code = ?').bind(code).run(),
    delete: (db, code) => db.prepare('DELETE FROM coupons WHERE code = ?').bind(code).run(),
    // Cuenta un uso solo si quedan usos disponibles y el pedido está en ese estado (va en el lote que lo entrega).
    countUseStatement: (db, code, orderId, orderStatus) => db.prepare(`UPDATE coupons SET used = used + 1 WHERE code = ? AND (max_uses IS NULL OR used < max_uses)
        AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = ?)`).bind(code, orderId, orderStatus),

    serialize: (row) => ({ ...row, value: row.kind === 'amount' ? row.value / 100 : row.value, sold: (row.sold_cents ?? 0) / 100 })
};
