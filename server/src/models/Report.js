// Consultas de las exportaciones CSV del panel. Cada una declara qué permiso exige.
export const EXPORTS = {
    users: { ability: 'users', sql: 'SELECT id, email, full_name, role, status, country, language, created_at, last_login_at FROM users ORDER BY created_at' },
    orders: { ability: 'sales', sql: `SELECT o.id, o.status, o.provider, u.email, o.buyer_name, o.buyer_country, o.subtotal_cents / 100.0 AS subtotal, o.discount_cents / 100.0 AS discount,
        o.total_cents / 100.0 AS total, o.currency, o.coupon_code, o.provider_capture_id, o.created_at, o.paid_at, o.refunded_at,
        (SELECT group_concat(course_id, ' ') FROM order_items i WHERE i.order_id = o.id) AS courses FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at` },
    enrollments: { ability: 'users', sql: 'SELECT u.email, u.full_name, e.course_id, e.source, e.order_id, e.granted_at FROM enrollments e JOIN users u ON u.id = e.user_id ORDER BY e.granted_at' },
    feedback: { ability: 'feedback', sql: 'SELECT created_at, kind, status, topic, reference, name, email, page, message, admin_note FROM feedback ORDER BY created_at' }
};

export const Report = {
    async rows(db, kind) {
        const { results } = await db.prepare(EXPORTS[kind].sql).all();
        return results;
    }
};
