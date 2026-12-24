// Modelo LessonQuestion (tabla lesson_questions): preguntas de práctica de cada clase y sus cuentas, sin nombres.
import { PRACTICE_LIMITS } from '../../../site/js/practice-rules.js';

const read = (row) => (row ? { ...row, options: JSON.parse(row.options) } : null);
const FIELDS = ['kind', 'prompt_es', 'prompt_en', 'options', 'answer', 'answer_es', 'answer_en', 'why_es', 'why_en', 'at_s'];
const values = (data) => FIELDS.map((field) => (field === 'options' ? JSON.stringify(data.options) : data[field]));

// Lo que cada persona contestó va en su campus, no en una tabla del equipo.
export const PRACTICE_STATE = 'solara-demo-practice';

export const LessonQuestion = {
    // Con el curso y el número de su clase, para revisar el permiso.
    find: async (db, id) => read(await db.prepare('SELECT q.*, l.course_id, l.position AS lesson_position FROM lesson_questions q JOIN lessons l ON l.id = q.lesson_id WHERE q.id = ?').bind(id).first()),

    async forLesson(db, lessonId) {
        const { results } = await db.prepare('SELECT * FROM lesson_questions WHERE lesson_id = ? ORDER BY position, id').bind(lessonId).all();
        return results.map(read);
    },

    // Cuántas hay en cada clase: Map clase → número.
    async countsFor(db, lessonIds) {
        if (!lessonIds.length) return new Map();
        const { results } = await db.prepare('SELECT lesson_id, COUNT(*) AS total FROM lesson_questions WHERE lesson_id IN (SELECT value FROM json_each(?)) GROUP BY lesson_id').bind(JSON.stringify(lessonIds)).all();
        return new Map(results.map((row) => [row.lesson_id, row.total]));
    },

    // Va al final. Devuelve su fecha, o null si la clase ya tiene el máximo (se cuenta al insertar).
    async create(db, id, lessonId, data) {
        const now = new Date().toISOString();
        const result = await db.prepare(`INSERT INTO lesson_questions (id, lesson_id, position, updated_at, ${FIELDS.join(', ')})
            SELECT ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM lesson_questions WHERE lesson_id = ?), ?, ${FIELDS.map(() => '?').join(', ')}
            WHERE (SELECT COUNT(*) FROM lesson_questions WHERE lesson_id = ?) < ${PRACTICE_LIMITS.questions}`)
            .bind(id, lessonId, lessonId, now, ...values(data), lessonId).run();
        return result.meta.changes ? now : null;
    },

    // Las preguntas de una clase a su copia, con las cuentas en cero. El minuto del video en que salen no pasa: la copia no tiene video.
    copyStatement: (db, from, to) => db.prepare(`INSERT INTO lesson_questions (id, lesson_id, position, updated_at, ${FIELDS.join(', ')})
        SELECT lower(hex(randomblob(16))), ?1, position, ?2, ${FIELDS.map((field) => (field === 'at_s' ? 'NULL' : field)).join(', ')} FROM lesson_questions WHERE lesson_id = ?3`).bind(to, new Date().toISOString(), from),

    // `restart`: las cuentas vuelven a cero porque cambió lo que se responde.
    async update(db, id, data, version, restart) {
        const now = new Date().toISOString();
        const result = await db.prepare(`UPDATE lesson_questions SET ${FIELDS.map((field) => `${field} = ?`).join(', ')}, updated_at = ?${restart ? ', answered = 0, first_right = 0' : ''} WHERE id = ? AND (? IS NULL OR updated_at = ?)`)
            .bind(...values(data), now, id, version, version).run();
        return result.meta.changes ? now : null;
    },

    remove: (db, id) => db.prepare('DELETE FROM lesson_questions WHERE id = ?').bind(id).run(),

    reorder: (db, lessonId, ids) => db.prepare('UPDATE lesson_questions SET position = (SELECT key + 1 FROM json_each(?1) WHERE value = lesson_questions.id) WHERE lesson_id = ?2 AND id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids), lessonId).run(),

    // Anota la respuesta de una persona: suma a las cuentas solo la primera vez (si su campus no la tenía) y la deja en su
    // campus, en el mismo lote. Así dos toques seguidos o dos pestañas no la cuentan doble.
    record: (db, userId, id, entry) => db.batch([
        db.prepare(`UPDATE lesson_questions SET answered = answered + 1, first_right = first_right + ?3 WHERE id = ?2 AND NOT EXISTS (
            SELECT 1 FROM user_state s, json_each(CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END) j WHERE s.user_id = ?1 AND s.key = '${PRACTICE_STATE}' AND j.key = ?2)`).bind(userId, id, Number(entry.first)),
        db.prepare(`INSERT INTO user_state (user_id, key, value, updated_at) VALUES (?1, '${PRACTICE_STATE}', json_object(?2, json(?3)), ?4)
            ON CONFLICT (user_id, key) DO UPDATE SET value = json_set(CASE WHEN json_valid(value) THEN value ELSE '{}' END, '$."' || ?2 || '"', json(?3)), updated_at = ?4`).bind(userId, id, JSON.stringify(entry), new Date().toISOString())
    ])
};
