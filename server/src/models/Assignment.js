// Modelo Assignment (tabla assignments): las tareas de un curso. Las columnas con listas (questions, file_types) salen ya leídas,
// como las espera site/js/coursework-rules.js.
import { STAFF_WAITING } from './Submission.js';

const parse = (row) => (row ? { ...row, questions: JSON.parse(row.questions), file_types: JSON.parse(row.file_types), rubric: JSON.parse(row.rubric) } : null);
const FIELDS = ['lesson_id', 'kind', 'status', 'title_es', 'title_en', 'instructions_es', 'instructions_en', 'due_kind', 'due_on', 'due_days', 'accept_late', 'attempts', 'pass_grade', 'show_answers', 'allow_text', 'allow_files', 'file_types', 'questions', 'rubric'];
const stored = (data, field) => (['questions', 'file_types', 'rubric'].includes(field) ? JSON.stringify(data[field]) : data[field]);
// Con lo que hace falta para saber si el curso está abierto y después de qué clase va.
const WITH_COURSE = `SELECT a.*, l.position AS lesson, c.title_es AS course_title, c.title_en AS course_title_en, c.status AS course_status, c.launch_date, c.price_cents, c.early_price_cents
    FROM assignments a JOIN courses c ON c.id = a.course_id LEFT JOIN lessons l ON l.id = a.lesson_id`;
const NEXT = '(SELECT COALESCE(MAX(position), 0) + 1 FROM assignments WHERE course_id = ?2)';

export const Assignment = {
    find: async (db, id) => parse(await db.prepare(`${WITH_COURSE} WHERE a.id = ?`).bind(id).first()),

    // Las publicadas de los cursos de una persona y las archivadas en las que entregó algo, con cuándo obtuvo cada curso.
    async forStudent(db, userId) {
        const { results } = await db.prepare(`${WITH_COURSE.replace('SELECT a.*', 'SELECT a.*, e.granted_at')} JOIN open_enrollments e ON e.course_id = a.course_id AND e.user_id = ?1
            WHERE a.status = 'published' OR (a.status = 'archived' AND EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.user_id = ?1 AND s.status <> 'draft'))
            ORDER BY a.course_id, a.position`).bind(userId).all();
        return results.map(parse);
    },
    // Las que ve el equipo desde el campus: todas las publicadas.
    async published(db) {
        return (await db.prepare(`${WITH_COURSE} WHERE a.status = 'published' ORDER BY a.course_id, a.position`).all()).results.map(parse);
    },

    // Las de un curso, con cuántas personas entregaron, cuántas entregas faltan por revisar y el promedio (de la mejor nota de cada quien).
    async forCourse(db, courseId) {
        const { results } = await db.prepare(`SELECT a.*, l.position AS lesson,
                (SELECT COUNT(DISTINCT s.user_id) FROM submissions s WHERE s.assignment_id = a.id AND s.status <> 'draft') AS people,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND ${STAFF_WAITING}) AS waiting,
                (SELECT ROUND(AVG(top), 1) FROM (SELECT MAX(s.grade) AS top FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'graded' AND s.grade IS NOT NULL GROUP BY s.user_id)) AS average
            FROM assignments a LEFT JOIN lessons l ON l.id = a.lesson_id WHERE a.course_id = ? ORDER BY a.position, a.created_at`).bind(courseId).all();
        return results.map(parse);
    },
    async ids(db, courseId) {
        return (await db.prepare('SELECT id FROM assignments WHERE course_id = ?').bind(courseId).all()).results.map((row) => row.id);
    },

    async create(db, { id, course_id, created_by = null, ...data }, at) {
        await db.prepare(`INSERT INTO assignments (id, course_id, position, created_by, created_at, updated_at, published_at, ${FIELDS.join(', ')}) VALUES (?1, ?2, ${NEXT}, ?3, ?4, ?4, ?5, ${FIELDS.map((_, index) => `?${index + 6}`).join(', ')})`)
            .bind(id, course_id, created_by, at, data.status === 'published' ? at : null, ...FIELDS.map((field) => stored(data, field))).run();
    },

    // Las tareas de un curso a su copia, todas en borrador. `lessons`: [[clase, su copia], …]. Una fecha fija era la del otro curso, así
    // que la copia queda sin plazo; los días después de obtener el curso se conservan.
    copyCourseStatement: (db, from, to, lessons, userId, at) => db.prepare(`INSERT INTO assignments (id, course_id, position, created_by, created_at, updated_at, ${FIELDS.join(', ')})
        SELECT lower(hex(randomblob(16))), ?1, position, ?2, ?3, ?3, ${FIELDS.map((field) => ({ lesson_id: "(SELECT json_extract(value, '$[1]') FROM json_each(?4) WHERE json_extract(value, '$[0]') = assignments.lesson_id)", status: "'draft'", due_kind: "CASE WHEN due_kind = 'date' THEN 'none' ELSE due_kind END", due_on: 'NULL' }[field] ?? field)).join(', ')}
        FROM assignments WHERE course_id = ?5 AND status <> 'archived'`).bind(to, userId, at, JSON.stringify(lessons), from),

    // Falso si otra persona guardó después de `version` o si, con entregas, se intenta cambiar el tipo.
    async update(db, id, data, { version, at }) {
        const fields = FIELDS.map((field) => `${field} = ?`).join(', ');
        const result = await db.prepare(`UPDATE assignments SET ${fields}, questions_version = questions_version + (questions <> ?), published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END, updated_at = ?
            WHERE id = ? AND (? IS NULL OR updated_at = ?) AND (kind = ? OR NOT EXISTS (SELECT 1 FROM submissions WHERE assignment_id = assignments.id))`)
            .bind(...FIELDS.map((field) => stored(data, field)), JSON.stringify(data.questions), data.status, at, at, id, version, version, data.kind).run();
        return result.meta.changes > 0;
    },

    // D1 no acepta un lote vacío (un curso sin tareas).
    reorder: async (db, ids) => (ids.length ? db.batch(ids.map((id, index) => db.prepare('UPDATE assignments SET position = ? WHERE id = ?').bind(index + 1, id))) : []),

    // Solo si nadie la entregó: se revisa en la misma sentencia, por si alguien entrega en ese momento.
    async delete(db, id) {
        const result = await db.prepare("DELETE FROM assignments WHERE id = ? AND NOT EXISTS (SELECT 1 FROM submissions WHERE assignment_id = assignments.id AND status <> 'draft')").bind(id).run();
        return result.meta.changes > 0;
    }
};
