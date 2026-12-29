// Modelos de acceso: sesiones (sessions, guardan solo el hash del token) e intentos fallidos
// (auth_attempts, para limitar los intentos por correo y por IP).
export const Session = {
    create: (db, { tokenHash, userId, expiresAt, userAgent, ip }) => db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(tokenHash, userId, expiresAt, userAgent, ip, new Date().toISOString()).run(),

    // La sesión con los datos de su cuenta.
    findWithUser: (db, tokenHash) => db.prepare(`SELECT u.id, u.email, u.full_name, u.first_name, u.last_name, u.role, u.status, u.country, u.language, u.phone, u.profession,
        u.education_level, u.marketing_opt_in, u.adult_confirmed_at, u.adult_on, EXISTS (SELECT 1 FROM organization_consents c WHERE c.user_id = u.id AND c.state = 'approved') AS permitted, u.terms_version, u.terms_accepted_at, u.created_at, u.email_verified,
        -- Solo el comienzo: dice si la cuenta tiene contraseña propia (disabled$…) sin sacar el hash.
        substr(u.password_hash, 1, 9) AS password_hash, s.expires_at, s.last_seen_at
        FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).bind(tokenHash).first(),

    // Direcciones con una sesión abierta en la cuenta de ese correo.
    async ipsForEmail(db, email) {
        const { results } = await db.prepare('SELECT s.ip FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = ?').bind(email).all();
        return results.map((row) => row.ip ?? '');
    },

    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT created_at, last_seen_at, expires_at, user_agent, ip FROM sessions WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all();
        return results;
    },

    // Las vigentes de una persona, de la usada más recientemente a la más vieja.
    async openForUser(db, userId, now) {
        const { results } = await db.prepare('SELECT token_hash, created_at, last_seen_at, user_agent FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at) DESC LIMIT 100').bind(userId, now).all();
        return results;
    },
    deleteOwn: (db, userId, tokenHash) => db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash = ?').bind(userId, tokenHash).run(),
    // Todas menos una. Devuelve cuántas cerró.
    async deleteOthers(db, userId, tokenHash) {
        return (await db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(userId, tokenHash).run()).meta.changes;
    },

    touch: (db, tokenHash) => db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').bind(new Date().toISOString(), tokenHash).run(),
    delete: (db, tokenHash) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run(),
    deleteForUser: (db, userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run(),
    deleteForUserStatement: (db, userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    deleteExpiredStatement: (db, now) => db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now)
};

export const AuthAttempt = {
    // Anota un intento en cada grupo y devuelve cuántos lleva cada uno, contando este. Va en un solo lote, así las
    // peticiones enviadas a la vez también se cuentan. De paso borra los de más de un día.
    async record(db, buckets, since) {
        const results = await db.batch([
            AuthAttempt.deleteOlderStatement(db, new Date(Date.now() - 864e5).toISOString()),
            ...buckets.map((bucket) => db.prepare('INSERT INTO auth_attempts (bucket) VALUES (?)').bind(bucket)),
            ...buckets.map((bucket) => AuthAttempt.countStatement(db, bucket, since))
        ]);
        return results.slice(1 + buckets.length).map((result) => result.results[0].total);
    },
    countStatement: (db, bucket, since) => db.prepare('SELECT COUNT(*) AS total FROM auth_attempts WHERE bucket = ? AND at > ?').bind(bucket, since),
    // Quita el último intento de cada grupo.
    undo: (db, buckets) => db.batch(buckets.map((bucket) => db.prepare('DELETE FROM auth_attempts WHERE id = (SELECT MAX(id) FROM auth_attempts WHERE bucket = ?)').bind(bucket))),
    clear: (db, buckets) => db.batch(buckets.map((bucket) => db.prepare('DELETE FROM auth_attempts WHERE bucket = ?').bind(bucket))),
    // Todos los de una cuenta: entrar con ese correo (desde cualquier red) y escribir la contraseña actual.
    clearForUserStatement: (db, { id, email }) => db.prepare("DELETE FROM auth_attempts WHERE bucket IN ('login:' || ?1, 'password:' || ?2) OR substr(bucket, 1, length(?1) + 7) = 'login:' || ?1 || ':'").bind(email, id),
    deleteOlderStatement: (db, before) => db.prepare('DELETE FROM auth_attempts WHERE at < ?').bind(before)
};
