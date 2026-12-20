// Modelos de acceso: sesiones (sessions, guardan solo el hash del token) e intentos fallidos
// (auth_attempts, para limitar los intentos por correo y por IP).
export const Session = {
    create: (db, { tokenHash, userId, expiresAt, userAgent, ip }) => db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, ip, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(tokenHash, userId, expiresAt, userAgent, ip, new Date().toISOString()).run(),

    // La sesión con los datos de su cuenta.
    findWithUser: (db, tokenHash) => db.prepare(`SELECT u.id, u.email, u.full_name, u.first_name, u.last_name, u.role, u.status, u.country, u.language, u.phone, u.profession,
        u.education_level, u.marketing_opt_in, u.adult_confirmed_at, u.terms_version, u.created_at, s.expires_at, s.last_seen_at
        FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).bind(tokenHash).first(),

    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT created_at, last_seen_at, expires_at, user_agent, ip FROM sessions WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all();
        return results;
    },

    touch: (db, tokenHash) => db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').bind(new Date().toISOString(), tokenHash).run(),
    delete: (db, tokenHash) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run(),
    deleteForUser: (db, userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run(),
    deleteForUserStatement: (db, userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    deleteExpiredStatement: (db, now) => db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now)
};

export const AuthAttempt = {
    async countSince(db, bucket, since) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM auth_attempts WHERE bucket = ? AND at > ?').bind(bucket, since).first();
        return row?.total ?? 0;
    },
    // Registra los intentos y de paso borra los de más de un día.
    record: (db, buckets) => db.batch([
        ...buckets.map((bucket) => db.prepare('INSERT INTO auth_attempts (bucket) VALUES (?)').bind(bucket)),
        AuthAttempt.deleteOlderStatement(db, new Date(Date.now() - 864e5).toISOString())
    ]),
    clear: (db, buckets) => db.batch(buckets.map((bucket) => db.prepare('DELETE FROM auth_attempts WHERE bucket = ?').bind(bucket))),
    deleteOlderStatement: (db, before) => db.prepare('DELETE FROM auth_attempts WHERE at < ?').bind(before)
};
