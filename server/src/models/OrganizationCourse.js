// Modelo OrganizationCourse (tablas organization_courses y organization_assignments): la ruta de una organización, a quién se le
// asignó cada curso y cómo va.
import { progressColumns } from './Account.js';

// Lo asignado a quien sigue en el equipo, ocupa un asiento y no espera el permiso de su madre, padre o tutor.
const ASSIGNED = `organization_assignments a JOIN organization_members m ON m.organization_id = a.organization_id AND m.user_id = a.user_id AND m.left_at IS NULL AND m.seat = 1 AND m.waiting = 0`;

export const OrganizationCourse = {
    async track(db, id) {
        return (await db.prepare(`SELECT t.course_id, t.everyone, t.due_on, t.opens_on, c.title_es, c.title_en, c.status, c.price_cents, c.early_price_cents, c.launch_date,
                (SELECT COUNT(*) FROM lessons l WHERE l.course_id = t.course_id AND l.status = 'published') AS lessons
            FROM organization_courses t JOIN courses c ON c.id = t.course_id WHERE t.organization_id = ? ORDER BY t.position, c.title_es`).bind(id).all()).results;
    },

    // Deja la ruta igual que la lista. Lo asignado de un curso que sale de la ruta también se quita.
    trackStatements(db, id, courses) {
        const list = JSON.stringify(courses);
        return [
            db.prepare('DELETE FROM organization_courses WHERE organization_id = ?1 AND course_id NOT IN (SELECT value FROM json_each(?2))').bind(id, list),
            db.prepare('DELETE FROM organization_assignments WHERE organization_id = ?1 AND course_id NOT IN (SELECT value FROM json_each(?2))').bind(id, list),
            db.prepare(`INSERT INTO organization_courses (organization_id, course_id, position) SELECT ?1, j.value, j.key FROM json_each(?2) j WHERE true
                ON CONFLICT (organization_id, course_id) DO UPDATE SET position = excluded.position`).bind(id, list)
        ];
    },

    // Cuántas personas perderían un curso si la ruta quedara así.
    async losing(db, id, courses) {
        return (await db.prepare(`SELECT COUNT(DISTINCT a.user_id) AS total FROM ${ASSIGNED} WHERE a.organization_id = ? AND a.course_id NOT IN (SELECT value FROM json_each(?))`).bind(id, JSON.stringify(courses)).first()).total;
    },

    async assignedTo(db, id, course) {
        return (await db.prepare(`SELECT a.user_id FROM ${ASSIGNED} WHERE a.organization_id = ? AND a.course_id = ?`).bind(id, course).all()).results.map((row) => row.user_id);
    },

    // Con `everyone`, `accessStatements` agrega a quien falte. Sin él quedan solo las personas elegidas; lo de quien ya salió no se toca.
    assignStatements(db, { id, course, everyone, people, dueOn, opensOn, by, at }) {
        const list = JSON.stringify(people);
        return [
            db.prepare('UPDATE organization_courses SET everyone = ?, due_on = ?, opens_on = ? WHERE organization_id = ? AND course_id = ?').bind(everyone, dueOn, opensOn, id, course),
            ...(everyone ? [] : [
                db.prepare(`DELETE FROM organization_assignments WHERE organization_id = ?1 AND course_id = ?2 AND user_id NOT IN (SELECT value FROM json_each(?3))
                    AND user_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?1 AND left_at IS NULL AND waiting = 0)`).bind(id, course, list),
                db.prepare(`INSERT OR IGNORE INTO organization_assignments (organization_id, user_id, course_id, assigned_by, assigned_at)
                    SELECT m.organization_id, m.user_id, ?2, ?4, ?5 FROM organization_members m JOIN organization_courses t ON t.organization_id = m.organization_id AND t.course_id = ?2
                    WHERE m.organization_id = ?1 AND m.left_at IS NULL AND m.seat = 1 AND m.waiting = 0 AND m.user_id IN (SELECT value FROM json_each(?3))`).bind(id, course, list, by, at)
            ])
        ];
    },

    // La fecha propia de una persona; null la quita. Falso si no tiene ese curso asignado.
    async setDue(db, id, course, userId, dueOn) {
        return (await db.prepare(`UPDATE organization_assignments SET due_on = ?4 WHERE organization_id = ?1 AND course_id = ?2 AND user_id = ?3
            AND EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id = ?1 AND m.user_id = ?3 AND m.left_at IS NULL AND m.seat = 1 AND m.waiting = 0)`).bind(id, course, userId, dueOn).run()).meta.changes > 0;
    },

    // ---------- El día de cada clase ----------

    // Las clases publicadas de los cursos de la ruta, en su orden, con el día que puso quien dirige.
    async lessonDates(db, id) {
        return (await db.prepare(`SELECT l.id, l.course_id, l.title_es, l.title_en, d.due_on FROM lessons l JOIN organization_courses t ON t.course_id = l.course_id AND t.organization_id = ?1
            LEFT JOIN organization_lesson_dates d ON d.organization_id = ?1 AND d.lesson_id = l.id WHERE l.status = 'published' ORDER BY l.course_id, l.position`).bind(id).all()).results;
    },
    // Sin día, se quita. Solo guarda si la clase es de un curso que sigue en la ruta.
    lessonDateStatement: (db, id, course, lesson, dueOn) => (dueOn
        ? db.prepare(`INSERT INTO organization_lesson_dates (organization_id, course_id, lesson_id, due_on) SELECT t.organization_id, t.course_id, l.id, ?4 FROM organization_courses t JOIN lessons l ON l.course_id = t.course_id AND l.id = ?3
            WHERE t.organization_id = ?1 AND t.course_id = ?2 ON CONFLICT (organization_id, lesson_id) DO UPDATE SET due_on = excluded.due_on`).bind(id, course, lesson, dueOn)
        : db.prepare('DELETE FROM organization_lesson_dates WHERE organization_id = ? AND course_id = ? AND lesson_id = ?').bind(id, course, lesson)),

    // Deja los accesos como dice el equipo de ahora. Va al final de cualquier lote que cambie el equipo, la ruta o lo asignado: quien
    // ya tenía el curso por su cuenta lo conserva, y a quien sale se le quita solo el que le dio la organización.
    accessStatements: (db, id, at) => [
        db.prepare(`INSERT OR IGNORE INTO organization_assignments (organization_id, user_id, course_id, assigned_at)
            SELECT t.organization_id, m.user_id, t.course_id, ?2 FROM organization_courses t JOIN organization_members m ON m.organization_id = t.organization_id AND m.left_at IS NULL AND m.seat = 1 AND m.waiting = 0
            WHERE t.organization_id = ?1 AND t.everyone = 1`).bind(id, at),
        db.prepare(`DELETE FROM enrollments WHERE organization_id = ?1 AND NOT EXISTS (SELECT 1 FROM ${ASSIGNED}
            WHERE a.organization_id = ?1 AND a.user_id = enrollments.user_id AND a.course_id = enrollments.course_id)`).bind(id),
        // También lo que esas personas tengan asignado en otra organización: puede que el acceso viniera de la que lo quitó.
        db.prepare(`INSERT OR IGNORE INTO enrollments (user_id, course_id, source, organization_id, granted_at) SELECT a.user_id, a.course_id, 'admin', a.organization_id, ?2 FROM ${ASSIGNED}
            WHERE a.user_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?1)`).bind(id, at)
    ],
    // Al quitarle a una persona su propio acceso (reembolso o panel): si su organización se lo tiene asignado, lo sigue viendo por ella.
    keepStatement: (db, userId, at) => db.prepare(`INSERT OR IGNORE INTO enrollments (user_id, course_id, source, organization_id, granted_at)
        SELECT a.user_id, a.course_id, 'admin', a.organization_id, ? FROM ${ASSIGNED} WHERE a.user_id = ?`).bind(at, userId),

    // ---------- Avance ----------

    // Lo asignado, con sus clases y su certificado; las tareas de esos cursos y lo entregado, sin las respuestas ni los textos.
    // `userId`: solo lo de esa persona.
    async progress(db, id, userId = null) {
        const own = 'a.organization_id = ?1 AND (?2 IS NULL OR a.user_id = ?2)';
        const [assigned, works, submissions] = await db.batch([
            db.prepare(`SELECT a.user_id, a.course_id, a.assigned_at, a.due_on, ${progressColumns('a.user_id', 'a.course_id')}, x.id AS folio, x.issued_at,
                (SELECT group_concat(DISTINCT p.completed_at) FROM lesson_progress p WHERE p.user_id = a.user_id AND p.course_id = a.course_id) AS studied
                FROM ${ASSIGNED} LEFT JOIN certificates x ON x.user_id = a.user_id AND x.course_id = a.course_id AND x.revoked_at IS NULL WHERE ${own}`).bind(id, userId),
            db.prepare(`SELECT w.id, w.course_id, w.kind, w.title_es, w.title_en, w.pass_grade, l.title_es AS lesson_es, l.title_en AS lesson_en FROM assignments w LEFT JOIN lessons l ON l.id = w.lesson_id
                WHERE w.status = 'published' AND w.course_id IN (SELECT course_id FROM organization_courses WHERE organization_id = ?) ORDER BY w.course_id, w.position`).bind(id),
            db.prepare(`SELECT s.user_id, s.assignment_id, s.status, s.grade, s.submitted_at FROM submissions s JOIN assignments w ON w.id = s.assignment_id AND w.status = 'published'
                WHERE s.status <> 'draft' AND EXISTS (SELECT 1 FROM ${ASSIGNED} WHERE ${own} AND a.user_id = s.user_id AND a.course_id = w.course_id) ORDER BY s.attempt`).bind(id, userId)
        ]);
        return { assigned: assigned.results, works: works.results, submissions: submissions.results };
    }
};
