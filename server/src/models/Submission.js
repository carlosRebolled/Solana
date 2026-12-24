// Modelo Submission (tabla submissions): borradores e intentos entregados. Las columnas con listas salen ya leídas, como las
// espera site/js/coursework-rules.js.
import { matchesWords, where, words } from './search.js';

const parse = (row) => (row ? { ...row, answers: JSON.parse(row.answers), marks: JSON.parse(row.marks), questions: row.questions ? JSON.parse(row.questions) : null } : null);

// Lo que espera al equipo. Lleva el alias «s».
export const STAFF_WAITING = "s.status = 'submitted'";
export const QUEUE_STATUSES = ['pending', 'returned', 'graded', 'all'];
// «Devueltas» son las que la persona tiene por corregir: si ya entregó otra versión, la anterior queda solo en «Todas» y en su historial.
const ANSWERED = "EXISTS (SELECT 1 FROM submissions n WHERE n.user_id = s.user_id AND n.assignment_id = s.assignment_id AND n.attempt > s.attempt AND n.status <> 'draft')";
const QUEUE = { pending: STAFF_WAITING, returned: `s.status = 'returned' AND NOT ${ANSWERED}`, graded: "s.status = 'graded'", all: "s.status <> 'draft'" };

// Lo que muestra la cola de cada entrega.
const LISTED = `SELECT s.id, s.assignment_id, s.user_id, s.attempt, s.status, s.points, s.max_points, s.grade, s.number, s.late, s.submitted_at, s.graded_at, s.updated_at,
        u.full_name AS name, u.email, u.language, a.kind, a.title_es, a.title_en, a.course_id, c.title_es AS course_title, c.title_en AS course_title_en, g.full_name AS graded_by_name,
        (SELECT COUNT(*) FROM submission_files f WHERE f.submission_id = s.id) AS files`;
const TABLES = 'submissions s JOIN users u ON u.id = s.user_id JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id LEFT JOIN users g ON g.id = s.graded_by';
const FROM = `FROM ${TABLES}`;

export const Submission = {
    find: async (db, id) => parse(await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first()),
    findByClient: async (db, userId, clientId) => parse(await db.prepare('SELECT * FROM submissions WHERE user_id = ? AND client_id = ?').bind(userId, clientId).first()),

    // Todo lo de una persona en una tarea, o en todas.
    async forPerson(db, userId, assignmentId = null) {
        return (await db.prepare(`SELECT * FROM submissions WHERE user_id = ?1 AND (?2 IS NULL OR assignment_id = ?2) ORDER BY attempt`).bind(userId, assignmentId).all()).results.map(parse);
    },
    // Lo justo para saber cómo va en cada una: sin las respuestas, las preguntas ni los textos.
    async progressOf(db, userId) {
        return (await db.prepare('SELECT id, assignment_id, attempt, status, points, max_points, grade, late, submitted_at, graded_at FROM submissions WHERE user_id = ? ORDER BY attempt').bind(userId).all()).results;
    },

    // El borrador de una persona. Si ya hay uno no hace nada; si no, crea el siguiente intento: en un quiz, mientras le queden; en lo
    // demás, si la última entrega no está calificada, y empieza con el texto, las respuestas y los archivos de esa última.
    startStatements(db, { id, assignment, userId, at }) {
        const quiz = assignment.kind === 'quiz';
        const own = 'assignment_id = ?2 AND user_id = ?3';
        const allowed = quiz ? `(?5 IS NULL OR (SELECT COUNT(*) FROM submissions WHERE ${own}) < ?5)` : `?5 IS NULL AND NOT EXISTS (SELECT 1 FROM submissions WHERE ${own} AND status = 'graded')`;
        const last = `(SELECT id FROM submissions WHERE ${own} AND status <> 'draft' ORDER BY attempt DESC LIMIT 1)`;
        const from = (column, empty) => (quiz ? empty : `COALESCE((SELECT ${column} FROM submissions WHERE id = ${last}), ${empty})`);
        return [
            db.prepare(`INSERT OR IGNORE INTO submissions (id, assignment_id, user_id, attempt, answers, body, created_at, updated_at)
                SELECT ?1, ?2, ?3, COALESCE((SELECT MAX(attempt) FROM submissions WHERE ${own}), 0) + 1, ${from('answers', "'{}'")}, ${from('body', "''")}, ?4, ?4
                WHERE NOT EXISTS (SELECT 1 FROM submissions WHERE ${own} AND status = 'draft') AND ${allowed}`).bind(id, assignment.id, userId, at, quiz ? assignment.attempts : null),
            ...(quiz ? [] : [db.prepare(`INSERT INTO submission_files (id, submission_id, key, name, content_type, size, created_at)
                SELECT lower(hex(randomblob(16))), ?1, f.key, f.name, f.content_type, f.size, f.created_at FROM submission_files f
                WHERE f.submission_id = ${last} AND EXISTS (SELECT 1 FROM submissions WHERE id = ?1)`).bind(id, assignment.id, userId)])
        ];
    },

    async saveDraft(db, id, { answers, body, at }) {
        const result = await db.prepare("UPDATE submissions SET answers = ?, body = ?, updated_at = ? WHERE id = ? AND status = 'draft'").bind(JSON.stringify(answers), body, at, id).run();
        return result.meta.changes > 0;
    },

    // El borrador pasa a entregado. Todo se vuelve a revisar aquí, en una sola sentencia: que siga siendo un borrador, que la tarea
    // siga publicada con las mismas preguntas y que, si no es un quiz, el equipo no la haya calificado mientras tanto.
    deliverStatement: (db, row) => db.prepare(`UPDATE submissions SET status = ?1, answers = ?2, body = ?3, questions = ?4, points = ?5, max_points = ?6, grade = ?7, number = ?8, client_id = ?9, late = ?10, submitted_at = ?11, graded_at = ?12, updated_at = ?11
        WHERE id = ?13 AND status = 'draft' AND EXISTS (SELECT 1 FROM assignments a WHERE a.id = submissions.assignment_id AND a.status = 'published' AND a.questions_version = ?14)
            AND (?15 = 'quiz' OR NOT EXISTS (SELECT 1 FROM submissions x WHERE x.assignment_id = submissions.assignment_id AND x.user_id = submissions.user_id AND x.status = 'graded'))
            AND (?16 = 0 OR (SELECT COUNT(*) FROM submission_files f WHERE f.submission_id = submissions.id) > 0)`)
        .bind(row.status, JSON.stringify(row.answers), row.body, JSON.stringify(row.questions), row.points, row.max_points, row.grade, row.number, row.client_id, row.late, row.at, row.status === 'graded' ? row.at : null, row.id, row.questions_version, row.kind, row.needs_file ? 1 : 0),
    // La versión anterior que el equipo no llegó a revisar deja su lugar a la nueva. Las devueltas quedan en el historial.
    replaceStatement: (db, row) => db.prepare(`DELETE FROM submissions WHERE assignment_id = ?1 AND user_id = ?2 AND status = 'submitted' AND id <> ?3 AND EXISTS (SELECT 1 FROM submissions WHERE id = ?3 AND status = 'submitted')`)
        .bind(row.assignment_id, row.user_id, row.id),

    discardStatement: (db, id) => db.prepare("DELETE FROM submissions WHERE id = ? AND status = 'draft'").bind(id),

    // ---------- Equipo ----------

    // Para la descarga (Report.js).
    from: TABLES, inQueue: (status) => QUEUE[status],

    listed: (db, id) => db.prepare(`${LISTED} ${FROM} WHERE s.id = ? AND s.status <> 'draft'`).bind(id).first(),

    // `email`: si quien busca puede ver correos (si no, encontrar por correo se lo diría).
    filter: ({ q = '', course = null, kind = null, assignment = null, email = false }) => where([
        [course, 'a.course_id = ?', course], [kind, 'a.kind = ?', kind], [assignment, 's.assignment_id = ?', assignment],
        [q, matchesWords(['u.full_name', ...(email ? ['u.email'] : []), 'a.title_es', 'a.title_en', 's.number']), words(q)]
    ]),
    // Lo que falta por revisar, de lo más viejo a lo más nuevo; lo demás, al revés.
    order: (status) => (status === 'pending' ? 's.submitted_at, s.id' : 's.submitted_at DESC, s.id DESC'),

    async page(db, { status = 'pending', limit, offset, ...filters }) {
        const { where: filter, binds } = Submission.filter(filters);
        const [rows, totals] = await db.batch([
            db.prepare(`${LISTED} ${FROM} ${filter ? `${filter} AND` : 'WHERE'} ${QUEUE[status]} ORDER BY ${Submission.order(status)} LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT ${QUEUE_STATUSES.map((name) => `COUNT(CASE WHEN ${QUEUE[name]} THEN 1 END) AS "${name}"`).join(', ')} ${FROM} ${filter}`).bind(...binds)
        ]);
        return { rows: rows.results, totals: totals.results[0] };
    },

    // La anterior y la siguiente en la lista de donde se abrió, aunque esta ya no esté en ella (se acaba de calificar).
    async neighbors(db, row, { status = 'pending', ...filters }) {
        const { where: filter, binds } = Submission.filter(filters);
        const oldest = status === 'pending';
        const next = (after) => db.prepare(`SELECT s.id ${FROM} ${filter ? `${filter} AND` : 'WHERE'} ${QUEUE[status]} AND (s.submitted_at, s.id) ${after ? '>' : '<'} (?, ?) ORDER BY s.submitted_at ${after ? '' : 'DESC'}, s.id ${after ? '' : 'DESC'} LIMIT 1`).bind(...binds, row.submitted_at, row.id);
        const [before, later] = await db.batch([next(!oldest), next(oldest)]);
        return { previous: before.results[0]?.id ?? null, next: later.results[0]?.id ?? null };
    },

    // Cuántas faltan por revisar y desde cuándo (menú y resumen).
    waiting: (db) => db.prepare(`SELECT COUNT(*) AS pending, MIN(s.submitted_at) AS oldest FROM submissions s WHERE ${STAFF_WAITING}`).first(),
    async countDelivered(db, assignmentId) {
        return (await db.prepare("SELECT COUNT(CASE WHEN status <> 'draft' THEN 1 END) AS delivered, COUNT(DISTINCT CASE WHEN status = 'draft' THEN user_id END) AS drafts FROM submissions WHERE assignment_id = ?").bind(assignmentId).first());
    },

    deliveredInCourse: async (db, courseId) => Boolean(await db.prepare("SELECT 1 FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE a.course_id = ? AND s.status <> 'draft' LIMIT 1").bind(courseId).first()),

    // Calificar o devolver. No cambia nada si otra persona la calificó después de `version` o si la persona ya entregó una versión nueva.
    reviewStatement: (db, id, { status, marks, points, grade, feedback, by, at, version }) => db.prepare(`UPDATE submissions SET status = ?1, marks = ?2, points = ?3, grade = ?4, feedback = ?5, graded_by = ?6, graded_at = ?7, updated_at = ?7
        WHERE id = ?8 AND status <> 'draft' AND updated_at = ?9 AND NOT EXISTS (SELECT 1 FROM submissions x WHERE x.assignment_id = submissions.assignment_id AND x.user_id = submissions.user_id AND x.status <> 'draft' AND x.attempt > submissions.attempt
            AND (SELECT kind FROM assignments WHERE id = submissions.assignment_id) <> 'quiz')`).bind(status, JSON.stringify(marks), points, grade, feedback, by, at, id, version)
};
