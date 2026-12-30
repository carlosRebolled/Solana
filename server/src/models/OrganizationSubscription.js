// Modelo OrganizationSubscription (tablas organization_subscriptions y paypal_plans).
export const OrganizationSubscription = {
    planId: async (db, { environment, plan, every, cents }) => (await db.prepare('SELECT paypal_id FROM paypal_plans WHERE environment = ? AND plan = ? AND every = ? AND cents = ?').bind(environment, plan, every, cents).first())?.paypal_id ?? null,
    keepPlan: (db, { environment, plan, every, cents, id }) => db.prepare('INSERT OR IGNORE INTO paypal_plans (environment, plan, every, cents, paypal_id) VALUES (?, ?, ?, ?, ?)').bind(environment, plan, every, cents, id).run(),
    create: (db, { id, organizationId, plan, every, by, at }) => db.prepare('INSERT INTO organization_subscriptions (id, organization_id, plan, every, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, organizationId, plan, every, by, at).run(),
    find: (db, id) => db.prepare('SELECT * FROM organization_subscriptions WHERE id = ?').bind(id).first(),
    // La que cuenta: la que cobra; si no hay, la última que se empezó.
    current: (db, organizationId) => db.prepare("SELECT * FROM organization_subscriptions WHERE organization_id = ? ORDER BY status IN ('active', 'failed') DESC, created_at DESC LIMIT 1").bind(organizationId).first(),
    open: async (db) => (await db.prepare("SELECT * FROM organization_subscriptions WHERE status IN ('active', 'failed') OR (status = 'pending' AND created_at > ?)").bind(new Date(Date.now() - 3 * 864e5).toISOString()).all()).results,
    setStatement: (db, id, { status, nextOn, failedAt }) => db.prepare('UPDATE organization_subscriptions SET status = ?, next_on = ?, failed_at = ? WHERE id = ?').bind(status, nextOn, failedAt, id),
    // El mismo cobro de PayPal se anota una sola vez, aunque llegue por el aviso y por la tarea diaria.
    chargeStatement: (db, row) => db.prepare("INSERT OR IGNORE INTO organization_payments (id, organization_id, plan, seats, amount_cents, method, reference, paid_on, period_from, period_to, created_at) VALUES (?, ?, ?, ?, ?, 'paypal', ?, ?, ?, ?, ?)")
        .bind(row.id, row.organizationId, row.plan, row.seats, row.cents, row.reference, row.paidOn, row.from, row.to, row.at),
    planStatement: (db, organizationId, { plan, seats, monthly, endsAt }) => db.prepare('UPDATE organizations SET plan = ?, seats = ?, monthly_cents = ?, ends_at = ?, active = 1 WHERE id = ?').bind(plan, seats, monthly, endsAt, organizationId)
};
