// Modelo PathRecord (tabla path_records): constancias de competencias de una ruta terminada, con folio verificable.
import { FINAL_PASS } from '../../../site/js/completion-rules.js';

const cast = (row) => (row ? { ...row, courses: JSON.parse(row.courses) } : null);
const HAS = '(SELECT 1 FROM certificates x WHERE x.user_id = ?1 AND x.course_id = j.value AND x.revoked_at IS NULL)';
// La mejor nota de la persona en la evaluación final de la ruta.
const GRADE = "(SELECT MAX(s.grade) FROM submissions s WHERE s.assignment_id = a.id AND s.user_id = ?1 AND s.status = 'graded')";

export const PathRecord = {
    find: async (db, id) => cast(await db.prepare('SELECT * FROM path_records WHERE id = ?').bind(id).first()),
    async forUser(db, userId) {
        return (await db.prepare('SELECT * FROM path_records WHERE user_id = ? ORDER BY issued_at').bind(userId).all()).results.map(cast);
    },

    // Las rutas con evaluación final en las que la persona tiene algún curso: qué cursos terminó y cómo va la evaluación.
    async progressFor(db, userId) {
        const { results } = await db.prepare(`SELECT p.id, p.title_es, p.title_en, a.id AS final_id, a.course_id AS final_course, a.title_es AS evaluation_es, a.title_en AS evaluation_en, a.status AS final_status,
                COALESCE(a.pass_grade, ${FINAL_PASS}) AS pass, ${GRADE} AS grade,
                (SELECT json_group_array(json_object('id', c.id, 'title_es', c.title_es, 'title_en', c.title_en, 'skills_es', c.skills_es, 'skills_en', c.skills_en, 'done', EXISTS ${HAS}))
                    FROM json_each(p.course_ids) j JOIN courses c ON c.id = j.value) AS courses
            FROM paths p JOIN assignments a ON a.id = p.final_assignment_id
            WHERE EXISTS (SELECT 1 FROM json_each(p.course_ids) j JOIN enrollments e ON e.course_id = j.value AND e.user_id = ?1)
            ORDER BY p.position, p.title_es`).bind(userId).all();
        return results.map((row) => ({ ...row, courses: JSON.parse(row.courses).map((course) => ({ ...course, done: Boolean(course.done) })) }));
    },

    createStatement: (db, row) => db.prepare(`INSERT OR IGNORE INTO path_records (id, user_id, path_id, holder_name, title_es, title_en, courses, evaluation_es, evaluation_en, grade, issued_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(row.id, row.userId, row.pathId, row.holderName, row.titleEs, row.titleEn, JSON.stringify(row.courses), row.evaluationEs, row.evaluationEn, row.grade, row.issuedAt),
    setRevokedStatement: (db, id, revokedAt) => db.prepare('UPDATE path_records SET revoked_at = ?1 WHERE id = ?2 AND (revoked_at IS NULL) = (?1 IS NOT NULL)').bind(revokedAt, id),

    toPublic: (row) => ({
        kind: 'path', folio: row.id, path: row.path_id, name: row.holder_name, titleEs: row.title_es, titleEn: row.title_en, courses: row.courses,
        evaluationEs: row.evaluation_es, evaluationEn: row.evaluation_en, grade: row.grade, issuedAt: row.issued_at, revoked: Boolean(row.revoked_at), revokedAt: row.revoked_at ?? null
    }),
    // Lo que ve quien verifica el folio: lo impreso en la constancia. La nota es de la persona y no se muestra.
    toVerification(row) {
        const { grade, path, revoked, revokedAt, ...seen } = PathRecord.toPublic(row);
        return { ...seen, valid: !row.revoked_at };
    }
};
