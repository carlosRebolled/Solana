// Modelos pequeños de la cuenta de cada persona: enlaces para restablecer la contraseña
// (password_resets), estado del campus (user_state) y clases completadas (lesson_progress).
export const PasswordReset = {
    create: (db, { tokenHash, userId, createdBy, expiresAt }) => db.prepare('INSERT INTO password_resets (token_hash, user_id, created_by, expires_at) VALUES (?, ?, ?, ?)')
        .bind(tokenHash, userId, createdBy, expiresAt).run(),
    find: (db, tokenHash) => db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').bind(tokenHash).first(),
    // Anula todos los enlaces pendientes de la cuenta (al cambiar la contraseña, el correo o quién la controla).
    voidForUserStatement: (db, userId) => db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').bind(new Date().toISOString(), userId),
    deleteExpiredStatement: (db, now) => db.prepare('DELETE FROM password_resets WHERE expires_at < ?').bind(now)
};

export const UserState = {
    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT key, value FROM user_state WHERE user_id = ?').bind(userId).all();
        return Object.fromEntries(results.map((row) => [row.key, row.value]));
    },
    async find(db, userId, key) {
        const row = await db.prepare('SELECT value FROM user_state WHERE user_id = ? AND key = ?').bind(userId, key).first();
        return row?.value ?? null;
    },
    // Cambia el valor solo si todavía es el que se leyó (null = no había): si otro dispositivo guardó en medio, no hace
    // nada y se vuelve a unir con lo nuevo. Con `value` null se borra.
    replaceStatement(db, userId, key, previous, value) {
        const now = new Date().toISOString();
        if (value === null) return db.prepare('DELETE FROM user_state WHERE user_id = ? AND key = ?').bind(userId, key);
        return previous === null
            ? db.prepare('INSERT OR IGNORE INTO user_state (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)').bind(userId, key, value, now)
            : db.prepare('UPDATE user_state SET value = ?, updated_at = ? WHERE user_id = ? AND key = ? AND value = ?').bind(value, now, userId, key, previous);
    }
};

const PROGRESS = 'solara-demo-progress';

export const LessonProgress = {
    // Deja la tabla igual que la lista guardada en user_state (van en el mismo lote que la cambia). Las clases que ya
    // estaban conservan su fecha.
    syncStatements: (db, userId) => [
        db.prepare(`DELETE FROM lesson_progress WHERE user_id = ?1 AND course_id || ':' || (position - 1) NOT IN
            (SELECT j.value FROM user_state s, json_each(s.value) j WHERE s.user_id = ?1 AND s.key = '${PROGRESS}')`).bind(userId),
        db.prepare(`INSERT OR IGNORE INTO lesson_progress (user_id, course_id, position)
            SELECT ?1, l.course_id, l.position FROM user_state s, json_each(s.value) j
                JOIN lessons l ON l.course_id = substr(j.value, 1, instr(j.value, ':') - 1) AND j.value = l.course_id || ':' || (l.position - 1)
            WHERE s.user_id = ?1 AND s.key = '${PROGRESS}'`).bind(userId)
    ],
    async count(db) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM lesson_progress').first();
        return row.total;
    },
    async forUser(db, userId) {
        const { results } = await db.prepare('SELECT course_id, COUNT(*) AS done FROM lesson_progress WHERE user_id = ? GROUP BY course_id').bind(userId).all();
        return results;
    },
    // Cuántas personas completaron una clase.
    async countAt(db, courseId, position) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM lesson_progress WHERE course_id = ? AND position = ?').bind(courseId, position).first();
        return row.total;
    },
    async completionsForCourse(db, courseId) {
        const { results } = await db.prepare('SELECT position, COUNT(*) AS total FROM lesson_progress WHERE course_id = ? GROUP BY position').bind(courseId).all();
        return results;
    }
};
