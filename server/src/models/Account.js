// Modelos pequeños de la cuenta de cada persona: enlaces para restablecer la contraseña
// (password_resets), estado del campus (user_state) y clases completadas (lesson_progress).
export const PasswordReset = {
    create: (db, { tokenHash, userId, createdBy, expiresAt }) => db.prepare('INSERT INTO password_resets (token_hash, user_id, created_by, expires_at) VALUES (?, ?, ?, ?)')
        .bind(tokenHash, userId, createdBy, expiresAt).run(),
    find: (db, tokenHash) => db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').bind(tokenHash).first(),
    markUsedStatement: (db, tokenHash) => db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').bind(new Date().toISOString(), tokenHash),
    deleteExpiredStatement: (db, now) => db.prepare('DELETE FROM password_resets WHERE expires_at < ?').bind(now)
};

export const UserState = {
    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT key, value FROM user_state WHERE user_id = ?').bind(userId).all();
        return Object.fromEntries(results.map((row) => [row.key, row.value]));
    },
    save: (db, userId, key, value) => db.prepare(`INSERT INTO user_state (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
        .bind(userId, key, value, new Date().toISOString()).run(),
    delete: (db, userId, key) => db.prepare('DELETE FROM user_state WHERE user_id = ? AND key = ?').bind(userId, key).run()
};

export const LessonProgress = {
    // Reemplaza todas las clases completadas de la persona en un solo lote.
    replace(db, userId, entries) {
        const statements = [db.prepare('DELETE FROM lesson_progress WHERE user_id = ?').bind(userId)];
        for (const [course, position] of entries) statements.push(db.prepare('INSERT OR IGNORE INTO lesson_progress (user_id, course_id, position) VALUES (?, ?, ?)').bind(userId, course, position));
        return db.batch(statements);
    },
    async count(db) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM lesson_progress').first();
        return row.total;
    },
    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT course_id, COUNT(*) AS done FROM lesson_progress WHERE user_id = ? GROUP BY course_id').bind(userId).all();
        return results;
    },
    async completionsForCourse(db, courseId) {
        const { results } = await db.prepare('SELECT position, COUNT(*) AS total FROM lesson_progress WHERE course_id = ? GROUP BY position').bind(courseId).all();
        return results;
    }
};
