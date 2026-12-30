// Modelo User (tabla users). Los correos se comparan sin distinguir mayúsculas (COLLATE NOCASE).
import { between, digits, matchesWords, where, words } from './search.js';
import { Order } from './Order.js';

export const USER_ROLES = ['student', 'editor', 'admin'];
export const USER_STATUSES = ['active', 'disabled'];
// Último nivel educativo alcanzado (opcional). Las mismas claves están en site/js/account-fields.js.
export const EDUCATION_LEVELS = ['primaria', 'secundaria', 'tecnico', 'universitario', 'posgrado', 'otro'];

// Nombre completo a partir del nombre y los apellidos (lo usan certificados, pedidos y el panel).
export const fullName = (first, last) => [first, last].map((part) => (part ?? '').trim()).filter(Boolean).join(' ');

// Falso en las cuentas del inicio rápido o creadas desde el panel que todavía no eligieron una contraseña.
export const hasPassword = (row) => (row.password_hash === undefined ? undefined : !String(row.password_hash).startsWith('disabled$'));
// Última visita: la sesión que se usó más recientemente o, si ya se cerraron todas, la última vez que entró.
const SEEN = "NULLIF(max(coalesce(u.last_login_at, ''), coalesce((SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id), '')), '')";
// Lo que hizo en el panel una persona del equipo; el «?» es desde cuándo contar los cambios.
const WORK = "(SELECT COUNT(*) FROM audit_log a WHERE a.user_id = u.id AND a.at >= ? AND a.action <> 'export') AS changes, (SELECT COUNT(*) FROM posts p WHERE p.author_id = u.id AND p.status = 'published' AND (p.published_at IS NULL OR p.published_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))) AS posts, (SELECT COUNT(*) FROM posts p WHERE p.author_id = u.id AND p.status = 'draft') AS drafts";
const SORTS = { recent: 'u.created_at DESC', name: 'u.full_name COLLATE NOCASE', seen: 'seen_at DESC', spent: 'spent_cents DESC', courses: 'course_count DESC' };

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

    // Filtros de Personas y de su descarga (userListRequest en requests/lists.js).
    filter: (data) => where([
        [data.q, matchesWords(['u.email', 'u.full_name', 'u.phone', digits('u.phone')]), words(data.q)],
        [data.role === 'team', "u.role <> 'student'"], [data.role && data.role !== 'team', 'u.role = ?', data.role], [data.status, 'u.status = ?', data.status], [data.country, 'u.country = ?', data.country],
        [data.course === 'none', 'NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = u.id)'],
        [data.course && data.course !== 'none', 'EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = u.id AND e.course_id = ?)', data.course],
        [data.access === 'never', `${SEEN} IS NULL`], [data.seenBefore && data.access !== 'unused', `${SEEN} < ?`, data.seenBefore],
        // Sin uso: estudiantes que no entran desde entonces, o que nunca entraron y se inscribieron antes.
        [data.access === 'unused', `u.role = 'student' AND COALESCE(${SEEN}, u.created_at) < ?`, data.seenBefore], [data.marketing, 'u.marketing_opt_in = 1'], ...between('u.created_at', data)
    ]),

    // Búsqueda paginada del panel, con cursos, lo que pagó de verdad (sin lo devuelto ni los pedidos de prueba) y su última
    // visita. Con el rol «team», también lo que hizo en el panel desde `workSince`.
    async search(db, { sort = 'recent', workSince = '', limit, offset, ...data }) {
        const { where: filter, binds } = User.filter(data);
        const team = data.role === 'team';
        const [rows, total] = await db.batch([
            db.prepare(`SELECT u.*, ${SEEN} AS seen_at, (SELECT COUNT(*) FROM enrollments e WHERE e.user_id = u.id) AS course_count,
                (SELECT COALESCE(SUM(total_cents - refunded_cents), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid' AND o.provider <> 'demo') AS spent_cents${team ? `, ${WORK}` : ''}
                FROM users u ${filter} ORDER BY ${SORTS[sort]}, u.id LIMIT ${limit} OFFSET ${offset}`).bind(...(team ? [workSince] : []), ...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM users u ${filter}`).bind(...binds)
        ]);
        return { rows: rows.results, total: total.results[0].total };
    },

    // Cuántas cuentas hay y de qué países (para la lista desplegable).
    async overview(db) {
        const { results } = await db.prepare('SELECT country, COUNT(*) AS total FROM users GROUP BY country ORDER BY country').all();
        return { accounts: results.reduce((sum, row) => sum + row.total, 0), countries: results.map((row) => row.country).filter(Boolean) };
    },

    // Cambios, artículos y borradores de una persona del equipo.
    work: (db, id, since) => db.prepare(`SELECT ${WORK} FROM users u WHERE u.id = ?`).bind(since, id).first(),

    // `recent`: cuentas nuevas desde `since`; `previous`: las del periodo anterior, desde `before`.
    studentStatement: (db, since, before = since) => db.prepare("SELECT COUNT(*) AS total, COUNT(CASE WHEN created_at > ?1 THEN 1 END) AS recent, COUNT(CASE WHEN created_at > ?2 AND created_at <= ?1 THEN 1 END) AS previous FROM users WHERE role = 'student'").bind(since, before),

    // `consent`: solo en el registro desde el sitio (versión de las condiciones, mayoría de edad y novedades).
    // Sin nombre (inicio rápido sin datos), el nombre completo provisional es la parte del correo antes de la @.
    createStatement(db, user) {
        const at = new Date().toISOString();
        const consent = user.consent ?? null;
        return db.prepare(`INSERT INTO users (id, email, password_hash, full_name, first_name, last_name, role, country, language, phone, profession, education_level,
            terms_version, terms_accepted_at, adult_confirmed_at, marketing_opt_in, marketing_updated_at, email_verified, adult_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(user.id, user.email, user.password_hash, fullName(user.first_name, user.last_name) || user.email.split('@')[0], user.first_name ?? '', user.last_name ?? '',
                user.role ?? 'student', user.country ?? null, user.language ?? 'en', user.phone ?? null, user.profession ?? null, user.education_level ?? null,
                consent?.termsVersion ?? null, consent ? at : null, consent?.adult ? at : null, consent?.marketing ? 1 : 0, consent ? at : null, user.email_verified ? 1 : 0, consent?.adultOn ?? null);
    },

    create: (db, user) => User.createStatement(db, user).run(),

    markEmailVerifiedStatement: (db, id) => db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(id),

    // La propia persona completa o corrige sus datos («Completa tus datos»). La mayoría de edad y las
    // condiciones se guardan con fecha la primera vez; las novedades, con la fecha del cambio.
    saveDetailsStatement(db, id, data) {
        const at = new Date().toISOString();
        const marketing = data.marketing_opt_in ? 1 : 0;
        return db.prepare(`UPDATE users SET full_name = ?, first_name = ?, last_name = ?, country = ?, phone = ?, profession = ?, education_level = ?,
            adult_on = COALESCE(?, adult_on), adult_confirmed_at = CASE WHEN ? THEN COALESCE(adult_confirmed_at, ?) ELSE adult_confirmed_at END,
            terms_version = CASE WHEN ? IS NULL THEN terms_version ELSE ? END, terms_accepted_at = CASE WHEN ? IS NULL THEN terms_accepted_at ELSE ? END,
            marketing_updated_at = CASE WHEN marketing_opt_in = ? THEN marketing_updated_at ELSE ? END, marketing_opt_in = ?, updated_at = ? WHERE id = ?`)
            .bind(fullName(data.first_name, data.last_name), data.first_name, data.last_name, data.country, data.phone, data.profession, data.education_level,
                data.adult_on ?? null, data.confirm_adult ? 1 : 0, at, data.terms_version, data.terms_version, data.terms_version, at, marketing, at, marketing, at, id);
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
            Order.deleteUnfinishedForUserStatement(db, id),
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
        termsAcceptedAt: row.terms_accepted_at ?? null, adultConfirmedAt: row.adult_confirmed_at ?? null, adultOn: row.adult_on ?? null,
        hasPassword: hasPassword(row), emailVerified: Boolean(row.email_verified),
        createdAt: row.created_at, lastLoginAt: row.last_login_at, seenAt: row.seen_at ?? row.last_login_at ?? null, ...(row.changes === undefined ? {} : { work: { changes: row.changes, posts: row.posts, drafts: row.drafts } }), courses: row.course_count, spent: row.spent_cents === undefined ? undefined : row.spent_cents / 100
    })
};
