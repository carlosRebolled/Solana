// Modelo TeamHandoff (tabla team_handoffs): lo que alguien del equipo pasa a la administración, por qué y qué le contestaron.
// La fecha en que se pasó está también en el mensaje o la conversación (escalated_at): con ella se filtran las listas.
const COLUMN = { feedback: 'feedback_id', chat: 'chat_id' };
const TABLE = { feedback: 'feedback', chat: 'chats' };
export const HANDOFF_REASONS = ['payment', 'price', 'personal', 'other'];

const LISTED = 'SELECT h.*, f.full_name AS from_name, a.full_name AS answered_name FROM team_handoffs h LEFT JOIN users f ON f.id = h.from_id LEFT JOIN users a ON a.id = h.answered_by';
// Con el nombre de quien escribió, para las tarjetas del inicio.
const WITH_PERSON = `SELECT h.*, f.full_name AS from_name, a.full_name AS answered_name, m.name AS message_name, substr(m.message, 1, 140) AS message, s.full_name AS student
    FROM team_handoffs h LEFT JOIN users f ON f.id = h.from_id LEFT JOIN users a ON a.id = h.answered_by LEFT JOIN feedback m ON m.id = h.feedback_id LEFT JOIN chats c ON c.id = h.chat_id LEFT JOIN users s ON s.id = c.user_id`;
const markStatement = (db, type, id, at) => db.prepare(`UPDATE ${TABLE[type]} SET escalated_at = ? WHERE id = ?`).bind(at, id);
// Pasar algo ya resuelto o cerrado lo vuelve a abrir: si no, la administración no lo vería.
const REOPEN = { feedback: "UPDATE feedback SET status = 'read' WHERE id = ? AND status = 'resolved'", chat: "UPDATE chats SET status = 'open' WHERE id = ? AND status = 'closed'" };

export const TeamHandoff = {
    // Todas las de estos mensajes o conversaciones, de la más vieja a la más nueva.
    listStatement: (db, type, ids) => db.prepare(`${LISTED} WHERE h.${COLUMN[type]} IN (SELECT value FROM json_each(?)) ORDER BY h.created_at, h.answered_at IS NULL`).bind(JSON.stringify(ids)),
    find: (db, id) => db.prepare('SELECT * FROM team_handoffs WHERE id = ?').bind(id).first(),
    pending: (db, type, id) => db.prepare(`SELECT * FROM team_handoffs WHERE ${COLUMN[type]} = ? AND answered_at IS NULL`).bind(id).first(),

    // Pasar algo dos veces a la vez deja una sola: la primera.
    passStatements: (db, type, target, { id, reason, note, userId, at }) => [
        db.prepare(`INSERT OR IGNORE INTO team_handoffs (id, ${COLUMN[type]}, reason, note, from_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, target, reason, note, userId, at),
        markStatement(db, type, target, at), db.prepare(REOPEN[type]).bind(target)
    ],
    // Deja de esperar a la administración, con lo que se contestó. Sirve también si no estaba pasado: no cambia nada.
    settleStatements: (db, type, target, { userId, answer = '' }) => [
        db.prepare(`UPDATE team_handoffs SET answered_at = ?, answered_by = ?, answer = ? WHERE ${COLUMN[type]} = ? AND answered_at IS NULL`).bind(new Date().toISOString(), userId, answer, target),
        markStatement(db, type, target, null)
    ],
    // Quien lo pasó lo retoma: no queda nada que contestar.
    withdrawStatements: (db, type, target) => [db.prepare(`DELETE FROM team_handoffs WHERE ${COLUMN[type]} = ? AND answered_at IS NULL`).bind(target), markStatement(db, type, target, null)],
    seen: (db, id, userId) => db.prepare('UPDATE team_handoffs SET seen_at = ? WHERE id = ? AND from_id = ? AND answered_at IS NOT NULL AND seen_at IS NULL').bind(new Date().toISOString(), id, userId).run(),

    // Lo que esperan de la administración, primero lo más viejo; y lo que ya le contestaron a una persona y no ha visto.
    waitingStatement: (db, limit) => db.prepare(`${WITH_PERSON} WHERE h.answered_at IS NULL ORDER BY h.created_at LIMIT ?1`).bind(limit),
    returnedStatement: (db, userId, limit) => db.prepare(`${WITH_PERSON} WHERE h.from_id = ?1 AND h.answered_at IS NOT NULL AND h.seen_at IS NULL AND h.answered_by IS NOT ?1 ORDER BY h.answered_at DESC LIMIT ?2`).bind(userId, limit)
};
