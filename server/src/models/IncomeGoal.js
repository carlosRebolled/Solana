// Modelo IncomeGoal (tabla income_goals): metas de ingresos de cada mes. Y los pagos de organizaciones que cuentan para el total.
export const IncomeGoal = {
    async find(db, month) {
        const row = await db.prepare('SELECT courses_cents AS courses, paths_cents AS paths, total_cents AS total FROM income_goals WHERE month = ?').bind(month).first();
        return row ?? { courses: null, paths: null, total: null };
    },
    save: (db, month, goals, userId, at) => db.prepare(`INSERT INTO income_goals (month, courses_cents, paths_cents, total_cents, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (month) DO UPDATE SET courses_cents = excluded.courses_cents, paths_cents = excluded.paths_cents, total_cents = excluded.total_cents, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .bind(month, goals.courses, goals.paths, goals.total, userId, at).run(),
    async organizationPayments(db, month) {
        return (await db.prepare('SELECT amount_cents, paid_on FROM organization_payments WHERE voided_at IS NULL AND substr(paid_on, 1, 7) = ?').bind(month).all()).results;
    }
};
