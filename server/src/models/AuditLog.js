// Modelo AuditLog (tabla audit_log): cada cambio hecho desde el panel.
import { between, matchesWords, where, words } from './search.js';

// Nombre de lo que se cambió, si todavía existe: en la fila solo está guardado su identificador.
const PERSON = '(SELECT t.full_name FROM users t WHERE t.id = a.target)';
// `title(alias)`: el título en el idioma que se pide; sin versión en inglés vale la española.
const namesIn = (title, nameless, course = `(SELECT ${title('t')} FROM courses t WHERE t.id = a.target)`) => ({
    user: PERSON, enrollment: PERSON, credits: PERSON, course, media: course,
    lesson: `coalesce(${course}, (SELECT ${title('c')} || ' · ' || ${title('t')} FROM lessons t JOIN courses c ON c.id = t.course_id WHERE t.id = a.target))`,
    school: `(SELECT ${title('t')} FROM schools t WHERE t.id = a.target)`, path: `(SELECT ${title('t')} FROM paths t WHERE t.id = a.target)`, post: `(SELECT ${title('t')} FROM posts t WHERE t.id = a.target)`,
    newsletter: '(SELECT t.subject_es FROM newsletter_issues t WHERE t.id = a.target)',
    subscriber: '(SELECT t.name FROM subscribers t WHERE t.id = a.target)',
    source: "(SELECT t.title FROM sources t WHERE t.id = a.target)",
    prospect: "(SELECT t.name FROM prospects t WHERE t.id = a.target)",
    syllabus: '(SELECT t.name FROM syllabus_requests t WHERE t.id = a.target)',
    lead: `(SELECT t.name || ' · ' || ${title('c')} FROM course_leads t JOIN courses c ON c.id = t.course_id WHERE t.id = CAST(a.target AS INTEGER) AND a.target NOT GLOB '*[^0-9]*')`,
    feedback: `(SELECT coalesce(nullif(t.name, ''), t.email, '${nameless}') FROM feedback t WHERE t.id = a.target)`, mail: "(SELECT coalesce(nullif(t.to_name, ''), t.to_email) FROM sent_mails t WHERE t.id = a.target)",
    organization: '(SELECT t.name FROM organizations t WHERE t.id = a.target)', agreement: '(SELECT t.institution FROM agreements t WHERE t.id = a.target)', certificate: '(SELECT t.holder_name FROM certificates t WHERE t.id = a.target)',
    // Al ordenarlas, lo que se cambió es el curso.
    assignment: `coalesce(${course}, (SELECT ${title('c')} || ' · ' || ${title('t')} FROM assignments t JOIN courses c ON c.id = t.course_id WHERE t.id = a.target))`,
    submission: `(SELECT u.full_name || ' · ' || ${title('t')} FROM submissions s JOIN users u ON u.id = s.user_id JOIN assignments t ON t.id = s.assignment_id WHERE s.id = a.target)`,
    call: '(SELECT u.full_name FROM calls t JOIN users u ON u.id = t.user_id WHERE t.id = a.target)',
    review: `(SELECT u.full_name || ' · ' || ${title('c')} FROM course_reviews r JOIN users u ON u.id = r.user_id JOIN courses c ON c.id = r.course_id WHERE r.id = a.target)`,
    chat: '(SELECT u.full_name FROM chats t JOIN users u ON u.id = t.user_id WHERE t.id = a.target)', notification: `(SELECT ${title('t')} FROM notifications t WHERE t.id = a.target)`, template: '(SELECT t.title FROM reply_templates t WHERE t.id = a.target)', task: '(SELECT t.title FROM team_tasks t WHERE t.id = a.target)'
});
const AREA = "substr(a.action, 1, instr(a.action || '.', '.') - 1)";
const targetName = (names) => `CASE ${AREA} ${Object.entries(names).map(([area, sql]) => `WHEN '${area}' THEN ${sql}`).join(' ')} END`;
const TARGET_NAME = targetName(namesIn((row) => `${row}.title_es`, 'Sin nombre'));
const TARGET_NAME_EN = targetName(namesIn((row) => `coalesce(nullif(${row}.title_en, ''), ${row}.title_es)`, 'No name'));
const FROM = 'audit_log a LEFT JOIN users u ON u.id = a.user_id';
export const AuditLog = {
    create: (db, { userId, action, target, detail, ip }) => db.prepare('INSERT INTO audit_log (user_id, action, target, detail, ip) VALUES (?, ?, ?, ?, ?)')
        .bind(userId, action, target, detail ? JSON.stringify(detail).slice(0, 4000) : null, ip).run(),

    // Lo último que hizo una persona, para su inicio: sin su IP y sin las descargas.
    async recentFor(db, userId, limit) {
        const { results } = await db.prepare(`SELECT a.id, a.at, a.action, a.target, a.detail, ${TARGET_NAME} AS target_name, ${TARGET_NAME_EN} AS target_name_en FROM audit_log a WHERE a.user_id = ? AND a.action NOT IN ('export', 'media.import') ORDER BY a.id DESC LIMIT ?`).bind(userId, limit).all();
        return results;
    },

    // Si quien hizo el cambio ya no tiene cuenta, `user_label` trae su correo (quedó anotado al borrarla).
    // `q` busca en quien lo hizo, lo cambiado (identificador y nombre en los dos idiomas) y el detalle; `areas`, con qué empieza la acción; `user`, quién.
    filter: (data) => where([
        [data.q, matchesWords(['u.full_name', 'u.email', 'a.target', 'a.detail', TARGET_NAME, TARGET_NAME_EN]), words(data.q)],
        [data.areas?.length, `${AREA} IN (SELECT value FROM json_each(?))`, JSON.stringify(data.areas)], [data.user, 'a.user_id = ?', data.user], ...between('a.at', data)
    ]),

    async page(db, { limit, offset, ...data }) {
        const { where: filter, binds } = AuditLog.filter(data);
        const { results } = await db.prepare(`SELECT a.*, ${TARGET_NAME} AS target_name, ${TARGET_NAME_EN} AS target_name_en, u.full_name, u.email, CASE WHEN u.id IS NULL THEN (SELECT json_extract(d.detail, '$.email') || ' (cuenta borrada)'
                FROM audit_log d WHERE d.action = 'user.delete' AND d.target = a.user_id ORDER BY d.id DESC LIMIT 1) END AS user_label
            FROM ${FROM} ${filter} ORDER BY a.id DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds).all();
        return results;
    },

    async count(db, data) {
        const { where: filter, binds } = AuditLog.filter(data);
        return (await db.prepare(`SELECT COUNT(*) AS total FROM ${FROM} ${filter}`).bind(...binds).first()).total;
    },

    // Quienes han cambiado algo (para el filtro).
    async people(db) {
        return (await db.prepare('SELECT id, full_name AS name FROM users WHERE id IN (SELECT user_id FROM audit_log) ORDER BY full_name').all()).results;
    }
};
