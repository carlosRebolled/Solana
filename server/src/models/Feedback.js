// Modelo Feedback (tabla feedback): mensajes del formulario «Escríbenos».
import { matchesWords, where, words } from './search.js';
import { TeamHandoff } from './TeamHandoff.js';
import { notesOf, notesText } from './TeamNote.js';

export const FEEDBACK_KINDS = ['pregunta', 'comentario', 'queja', 'ayuda'];
export const FEEDBACK_STATUSES = ['new', 'read', 'resolved'];
// Tema de las solicitudes para ver, corregir o borrar datos personales (site/js/feedback.js).
export const PRIVACY_TOPIC = 'datos personales';
// Tema del formulario de Organizaciones (site/js/org-form.js) y de «Escuelas e instituciones» en «Escríbenos».
export const ORGANIZATIONS_TOPIC = 'instituciones';

// Respuestas que ya tuvo un mensaje: por correo, y en el campus (una notificación sin retirar o el chat de quien escribió).
const MAILED = '(SELECT MAX(created_at) FROM sent_mails WHERE feedback_id = feedback.id)';
const IN_CAMPUS = `(SELECT MAX(at) FROM (SELECT created_at AS at FROM notifications WHERE feedback_id = feedback.id AND kind = 'answer' AND withdrawn_at IS NULL
    UNION ALL SELECT m.created_at FROM chats c JOIN chat_messages m ON m.chat_id = c.id WHERE c.user_id = feedback.user_id AND m.from_team = 1 AND m.context = 'feedback:' || feedback.id))`;
const ANSWERED = `coalesce(${MAILED}, ${IN_CAMPUS})`;
// Si se le puede responder en su chat, con las mismas reglas de replyToFeedback; si no, por qué: guest (sin sesión),
// disabled (cuenta desactivada), staff (es del equipo) u other (dejó otro correo).
const REACH = `coalesce((SELECT CASE WHEN u.role <> 'student' THEN 'staff' WHEN u.status <> 'active' THEN 'disabled'
    WHEN lower(u.email) = lower(coalesce(feedback.email, '')) THEN 'chat' ELSE 'other' END FROM users u WHERE u.id = feedback.user_id), 'guest')`;

// Lo que se pasó a la administración y sigue ahí. Con `aside` ya no cuenta como pendiente: es para quien no lo atiende.
const NOT_PASSED = 'escalated_at IS NULL';

export const Feedback = {
    create: (db, entry) => Feedback.createStatement(db, entry).run(),
    createStatement: (db, entry) => db.prepare('INSERT INTO feedback (id, kind, topic, reference, message, name, email, page, language, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(entry.id, entry.kind, entry.topic, entry.reference, entry.message, entry.name, entry.email, entry.page, entry.language, entry.user_id),

    // Filtros de Mensajes y de su descarga (feedbackListRequest en requests/lists.js).
    filter: ({ q = '', status = null, topic = null, kind = null, answered = null, escalated = false, aside = false, id = null } = {}) => where([
        [status === 'open' || escalated, "status <> 'resolved'"], [status && status !== 'open', 'status = ?', status], [topic, 'topic = ?', topic], [kind, 'kind = ?', kind],
        [id, 'id = ?', id], [escalated, 'escalated_at IS NOT NULL'], [aside && !escalated && ['open', 'new', 'read'].includes(status), NOT_PASSED],
        [answered, `${ANSWERED} IS ${answered === 'yes' ? 'NOT ' : ''}NULL`], [q, matchesWords(['name', 'email', 'message', 'topic', 'reference', 'admin_note', notesOf('feedback', 'feedback', "group_concat(body, ' ')")]), words(q)]
    ]),

    // `status` admite también `open`: lo que falta por resolver. Lo pendiente sale del más antiguo al más nuevo (es lo que más
    // espera y lo que vence antes); lo demás, al revés. `replied_at`: último correo; `answered_at`: última respuesta en el campus.
    async page(db, { q = '', status = null, topic = null, kind = null, answered = null, escalated = false, aside = false, id = null, limit, offset }) {
        const { where: filter, binds } = Feedback.filter({ q, status, topic, kind, answered, escalated, aside, id });
        const order = status === 'open' || topic || escalated ? "status = 'resolved', created_at" : 'created_at DESC';
        const [rows, total, counts] = await db.batch([
            db.prepare(`SELECT *, ${MAILED} AS replied_at, ${IN_CAMPUS} AS answered_at, ${REACH} AS reach, (SELECT id FROM chats WHERE chats.user_id = feedback.user_id) AS chat_id, ${notesText('feedback', 'feedback')} AS team_notes
                FROM feedback ${filter} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM feedback ${filter}`).bind(...binds),
            Feedback.countsStatement(db, aside)
        ]);
        return { rows: rows.results, total: total.results[0].total, counts: counts.results[0] };
    },

    // Cuántos hay de cada uno, y desde cuándo espera el más antiguo sin resolver.
    countsStatement: (db, aside = false, mine = aside ? `AND ${NOT_PASSED}` : '') => db.prepare(`SELECT COUNT(*) AS total, COUNT(CASE WHEN status = 'new' ${mine} THEN 1 END) AS new, COUNT(CASE WHEN status = 'read' ${mine} THEN 1 END) AS read,
        COUNT(CASE WHEN status <> 'resolved' ${mine} THEN 1 END) AS open, COUNT(CASE WHEN status = 'resolved' THEN 1 END) AS resolved,
        COUNT(CASE WHEN status <> 'resolved' AND topic = '${PRIVACY_TOPIC}' THEN 1 END) AS privacy, COUNT(CASE WHEN status <> 'resolved' AND escalated_at IS NOT NULL THEN 1 END) AS escalated,
        MIN(CASE WHEN status <> 'resolved' ${mine} THEN created_at END) AS oldest FROM feedback`),
    counts: (db, aside) => Feedback.countsStatement(db, aside).first(),

    async recentForUser(db, userId) {
        const { results } = await db.prepare('SELECT id, kind, status, created_at, substr(message, 1, 140) AS message FROM feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(userId).all();
        return results;
    },

    // Mensajes de una persona: los que envió con su cuenta o con ese correo.
    async countFor(db, userId, email) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM feedback WHERE user_id = ? OR lower(email) = lower(?)').bind(userId, email).first();
        return row.total;
    },

    find: (db, id) => db.prepare('SELECT * FROM feedback WHERE id = ?').bind(id).first(),

    setStatusStatement: (db, id, status) => db.prepare('UPDATE feedback SET status = ? WHERE id = ?').bind(status, id),
    // Resuelto por cualquier camino (respuesta, correo, aviso o a mano), deja de esperar a la administración.
    resolveStatements: (db, id, userId) => [Feedback.setStatusStatement(db, id, 'resolved'), ...TeamHandoff.settleStatements(db, 'feedback', id, { userId })],

    // Mensajes sin resolver con los que llegó una opinión de un curso.
    openReviews: async (db, { user_id, course_id }) => (await db.prepare("SELECT id FROM feedback WHERE user_id = ? AND topic = 'opinion' AND reference = ? AND status <> 'resolved'").bind(user_id, course_id).all()).results.map((row) => row.id),

    // `userId`: quién lo guarda, por si con esto queda resuelto.
    async update(db, id, { status, admin_note }, userId) {
        await db.batch([db.prepare('UPDATE feedback SET status = ?, admin_note = ? WHERE id = ?').bind(status, admin_note, id), ...(status === 'resolved' ? Feedback.resolveStatements(db, id, userId) : [])]);
    },

    async delete(db, id) {
        const result = await db.prepare('DELETE FROM feedback WHERE id = ?').bind(id).run();
        return result.meta.changes;
    }
};
