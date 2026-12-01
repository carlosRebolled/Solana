// Modelo User (tabla users). Los correos se comparan sin distinguir mayúsculas (COLLATE NOCASE).
export const USER_ROLES = ['student', 'editor', 'admin'];
export const USER_STATUSES = ['active', 'disabled'];

export const User = {
    find: (db, id) => db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first(),
    findByEmail: (db, email) => db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first(),

    async exists(db, id) {
        return Boolean(await db.prepare('SELECT 1 FROM users WHERE id = ?').bind(id).first());
    },

    async emailTaken(db, email, { except = null } = {}) {
        const row = except
            ? await db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').bind(email, except).first()
            : await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
        return Boolean(row);
    },

    async count(db) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM users').first();
        return row?.total ?? 0;
    },

    async countAdmins(db) {
        const row = await db.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'admin'").first();
        return row.total;
    },

    async countActiveAdmins(db, { except }) {
        const row = await db.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND status = 'active' AND id != ?").bind(except).first();
        return row.total;
    },

    // Búsqueda paginada del panel, con cursos y gasto de cada persona.
    async search(db, { q, role, limit, offset }) {
        const filters = ['(u.email LIKE ?1 OR u.full_name LIKE ?1)'];
        const binds = [`%${q}%`];
        if (role) { filters.push('u.role = ?2'); binds.push(role); }
        const where = filters.join(' AND ');
        const [rows, total] = await db.batch([
            db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM enrollments e WHERE e.user_id = u.id) AS course_count,
                (SELECT COALESCE(SUM(total_cents), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') AS spent_cents
                FROM users u WHERE ${where} ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM users u WHERE ${where}`).bind(...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    studentStatement: (db, since) => db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN created_at > ? THEN 1 ELSE 0 END) AS recent FROM users WHERE role = 'student'").bind(since),

    create: (db, user) => db.prepare('INSERT INTO users (id, email, password_hash, full_name, role, country, language) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(user.id, user.email, user.password_hash, user.full_name, user.role ?? 'student', user.country ?? null, user.language ?? 'es').run(),

    updateStatement: (db, id, data) => db.prepare('UPDATE users SET full_name = ?, email = ?, role = ?, status = ?, country = ?, updated_at = ? WHERE id = ?')
        .bind(data.full_name, data.email, data.role, data.status, data.country, new Date().toISOString(), id),

    markLogin: (db, id) => db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(new Date().toISOString(), id).run(),

    setPasswordStatement:(db, id, hash) => db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(hash, new Date().toISOString(), id),

    promoteToAdmin: (db, id, name, hash) => db.prepare("UPDATE users SET role = 'admin', status = 'active', full_name = ?, password_hash = ?, updated_at = ? WHERE id = ?")
        .bind(name, hash, new Date().toISOString(), id).run(),

    // Borra la cuenta y suelta las referencias que no se borran en cascada, en un solo lote.
    destroy: (db, id) => db.batch([
        db.prepare('UPDATE enrollments SET granted_by = NULL WHERE granted_by = ?').bind(id),
        db.prepare('UPDATE password_resets SET created_by = NULL WHERE created_by = ?').bind(id),
        db.prepare('UPDATE media SET uploaded_by = NULL WHERE uploaded_by = ?').bind(id),
        db.prepare('UPDATE settings SET updated_by = NULL WHERE updated_by = ?').bind(id),
        db.prepare('DELETE FROM users WHERE id = ?').bind(id)
    ]),

    // Datos de la propia cuenta que ve la persona.
    toPublic: (user) => ({ id: user.id, email: user.email, name: user.full_name, role: user.role, country: user.country, language: user.language, createdAt: user.created_at }),

    // Datos que ve el panel.
    toAdmin: (row) => ({ id: row.id, email: row.email, name: row.full_name, role: row.role, status: row.status, country: row.country, language: row.language, createdAt: row.created_at, lastLoginAt: row.last_login_at, courses: row.course_count, spent: row.spent_cents === undefined ? undefined : row.spent_cents / 100 })
};
