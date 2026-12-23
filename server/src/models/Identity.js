// Modelos Identity (user_identities) y OAuthState (oauth_states): inicio rápido con Google, Microsoft o Apple.
export const Identity = {
    find: (db, provider, subject) => db.prepare('SELECT * FROM user_identities WHERE provider = ? AND subject = ?').bind(provider, subject).first(),

    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT provider, email, created_at, last_used_at FROM user_identities WHERE user_id = ? ORDER BY created_at').bind(userId).all();
        return results;
    },

    createStatement: (db, { provider, subject, userId, email }) => db.prepare('INSERT INTO user_identities (provider, subject, user_id, email, last_used_at) VALUES (?, ?, ?, ?, ?)')
        .bind(provider, subject, userId, email ?? null, new Date().toISOString()),

    deleteForUserStatement: (db, userId) => db.prepare('DELETE FROM user_identities WHERE user_id = ?').bind(userId),

    touch: (db, provider, subject, email) => db.prepare('UPDATE user_identities SET last_used_at = ?, email = COALESCE(?, email) WHERE provider = ? AND subject = ?')
        .bind(new Date().toISOString(), email ?? null, provider, subject).run()
};

export const OAuthState = {
    create: (db, row) => db.prepare('INSERT INTO oauth_states (state_hash, provider, verifier, nonce, return_to, ref, language, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.stateHash, row.provider, row.verifier ?? null, row.nonce, row.returnTo, row.ref ?? null, row.language, row.expiresAt).run(),

    // Se lee y se borra en el mismo paso: un «state» sirve una sola vez.
    async take(db, stateHash) {
        const [found] = await db.batch([
            db.prepare('SELECT * FROM oauth_states WHERE state_hash = ?').bind(stateHash),
            db.prepare('DELETE FROM oauth_states WHERE state_hash = ?').bind(stateHash)
        ]);
        return found.results[0] ?? null;
    },

    deleteExpiredStatement: (db, now) => db.prepare('DELETE FROM oauth_states WHERE expires_at < ?').bind(now)
};
