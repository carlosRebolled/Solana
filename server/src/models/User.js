// Modelo User (tabla users). Los correos se comparan sin distinguir mayúsculas (COLLATE NOCASE).
export const USER_ROLES = ['student', 'editor', 'admin'];
export const USER_STATUSES = ['active', 'disabled'];
// Último nivel educativo alcanzado (opcional). Las mismas claves están en site/js/account-fields.js.
export const EDUCATION_LEVELS = ['primaria', 'secundaria', 'tecnico', 'universitario', 'posgrado', 'otro'];

// Nombre completo a partir del nombre y los apellidos (lo usan certificados, pedidos y el panel).
export const fullName = (first, last) => [first, last].map((part) => (part ?? '').trim()).filter(Boolean).join(' ');

// Falso en las cuentas del inicio rápido o creadas desde el panel que todavía no eligieron una contraseña.
export const hasPassword = (row) => (row.password_hash === undefined ? undefined : !String(row.password_hash).startsWith('disabled$'));
// Busca un texto sin distinguir mayúsculas. No usa LIKE porque D1 limita su patrón a 50 bytes.
const contains = (column) => `instr(lower(${column}), lower(?1)) > 0`;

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
        const filters = [`(?1 = '' OR ${['u.email', 'u.full_name', 'u.phone'].map(contains).join(' OR ')})`];
        const binds = [q];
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

    // `consent`: solo en el registro desde el sitio (versión de las condiciones, mayoría de edad y novedades).
    // Sin nombre (inicio rápido sin datos), el nombre completo provisional es la parte del correo antes de la @.
    createStatement(db, user) {
        const at = new Date().toISOString();
        const consent = user.consent ?? null;
        return db.prepare(`INSERT INTO users (id, email, password_hash, full_name, first_name, last_name, role, country, language, phone, profession, education_level,
            terms_version, terms_accepted_at, adult_confirmed_at, marketing_opt_in, marketing_updated_at, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(user.id, user.email, user.password_hash, fullName(user.first_name, user.last_name) || user.email.split('@')[0], user.first_name ?? '', user.last_name ?? '',
                user.role ?? 'student', user.country ?? null, user.language ?? 'es', user.phone ?? null, user.profession ?? null, user.education_level ?? null,
                consent?.termsVersion ?? null, consent ? at : null, consent?.adult ? at : null, consent?.marketing ? 1 : 0, consent ? at : null, user.email_verified ? 1 : 0);
    },

    create: (db, user) => User.createStatement(db, user).run(),

    markEmailVerifiedStatement: (db, id) => db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(id),

    // La propia persona completa o corrige sus datos («Completa tus datos»). La mayoría de edad y las
    // condiciones se guardan con fecha la primera vez; las novedades, con la fecha del cambio.
    saveDetailsStatement(db, id, data) {
        const at = new Date().toISOString();
        const marketing = data.marketing_opt_in ? 1 : 0;
        return db.prepare(`UPDATE users SET full_name = ?, first_name = ?, last_name = ?, country = ?, phone = ?, profession = ?, education_level = ?,
            adult_confirmed_at = CASE WHEN ? THEN COALESCE(adult_confirmed_at, ?) ELSE adult_confirmed_at END,
            terms_version = CASE WHEN ? IS NULL THEN terms_version ELSE ? END, terms_accepted_at = CASE WHEN ? IS NULL THEN terms_accepted_at ELSE ? END,
            marketing_updated_at = CASE WHEN marketing_opt_in = ? THEN marketing_updated_at ELSE ? END, marketing_opt_in = ?, updated_at = ? WHERE id = ?`)
            .bind(fullName(data.first_name, data.last_name), data.first_name, data.last_name, data.country, data.phone, data.profession, data.education_level,
                data.confirm_adult ? 1 : 0, at, data.terms_version, data.terms_version, data.terms_version, at, marketing, at, marketing, at, id);
    },

    // Cambios desde el panel. La fecha de las novedades cambia solo si cambió la preferencia. Con otro correo, la
    // cuenta vuelve a quedar sin confirmar. No cambia nada si dejaría el panel sin administradores activos.
    updateStatement(db, id, data) {
        const at = new Date().toISOString();
        const marketing = data.marketing_opt_in ? 1 : 0;
        return db.prepare(`UPDATE users SET full_name = COALESCE(NULLIF(?, ''), full_name), first_name = ?, last_name = ?, email = ?, role = ?, status = ?, country = ?, phone = ?, profession = ?,
            education_level = ?, marketing_updated_at = CASE WHEN marketing_opt_in = ? THEN marketing_updated_at ELSE ? END, marketing_opt_in = ?, updated_at = ?,
            email_verified = CASE WHEN email = ? THEN email_verified ELSE 0 END WHERE id = ? AND (${data.role === 'admin' && data.status === 'active' ? '1' : User.notLastAdmin})`)
            .bind(fullName(data.first_name, data.last_name), data.first_name, data.last_name, data.email, data.role, data.status, data.country, data.phone, data.profession,
                data.education_level, marketing, at, marketing, at, data.email, id);
    },

    // Condición para UPDATE y DELETE: la cuenta no es administradora activa, o queda otra que sí.
    notLastAdmin: "role <> 'admin' OR status <> 'active' OR EXISTS (SELECT 1 FROM users other WHERE other.role = 'admin' AND other.status = 'active' AND other.id <> users.id)",

    markLogin: (db, id) => db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(new Date().toISOString(), id).run(),

    setPasswordStatement:(db, id, hash) => db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(hash, new Date().toISOString(), id),

    promoteToAdminStatement: (db, id, { first, last }, hash) => db.prepare("UPDATE users SET role = 'admin', status = 'active', email_verified = 1, full_name = ?, first_name = ?, last_name = ?, password_hash = ?, updated_at = ? WHERE id = ?")
        .bind(fullName(first, last), first, last, hash, new Date().toISOString(), id),

    // Borra la cuenta y suelta las referencias que no se borran en cascada, en un solo lote. Devuelve false si era
    // el único administrador activo.
    async destroy(db, id) {
        const results = await db.batch([
            db.prepare('UPDATE enrollments SET granted_by = NULL WHERE granted_by = ?').bind(id),
            db.prepare('UPDATE password_resets SET created_by = NULL WHERE created_by = ?').bind(id),
            db.prepare('UPDATE media SET uploaded_by = NULL WHERE uploaded_by = ?').bind(id),
            db.prepare('UPDATE settings SET updated_by = NULL WHERE updated_by = ?').bind(id),
            db.prepare('UPDATE agreements SET created_by = NULL WHERE created_by = ?').bind(id),
            db.prepare(`DELETE FROM users WHERE id = ? AND (${User.notLastAdmin})`).bind(id)
        ]);
        return results.at(-1).meta.changes > 0;
    },

    // Datos de la propia cuenta que ve la persona.
    toPublic: (user) => ({
        id: user.id, email: user.email, name: user.full_name, firstName: user.first_name ?? user.full_name, lastName: user.last_name ?? '', role: user.role,
        country: user.country, language: user.language, phone: user.phone ?? null, profession: user.profession ?? null, education: user.education_level ?? null,
        marketing: Boolean(user.marketing_opt_in), createdAt: user.created_at, hasPassword: hasPassword(user), emailVerified: Boolean(user.email_verified)
    }),

    // Datos que ve el panel.
    toAdmin: (row) => ({
        id: row.id, email: row.email, name: row.full_name, firstName: row.first_name ?? row.full_name, lastName: row.last_name ?? '', role: row.role, status: row.status,
        country: row.country, language: row.language, phone: row.phone ?? null, profession: row.profession ?? null, education: row.education_level ?? null,
        marketing: Boolean(row.marketing_opt_in), marketingUpdatedAt: row.marketing_updated_at ?? null, termsVersion: row.terms_version ?? null,
        termsAcceptedAt: row.terms_accepted_at ?? null, adultConfirmedAt: row.adult_confirmed_at ?? null,
        hasPassword: hasPassword(row), emailVerified: Boolean(row.email_verified),
        createdAt: row.created_at, lastLoginAt: row.last_login_at, courses: row.course_count, spent: row.spent_cents === undefined ? undefined : row.spent_cents / 100
    })
};
