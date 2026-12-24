// Cuánto tarda el equipo en responder, desde una fecha. En el chat cuenta desde el primer mensaje sin contestar; en «Escríbenos»,
// desde que llegó el mensaje hasta el primer correo, respuesta en el campus o en el chat.
const HOURS = (from, to) => `(julianday(${to}) - julianday(${from})) * 24`;
const CHAT = `SELECT ${HOURS('m.created_at', 'r.created_at')} AS hours FROM (
        SELECT id, chat_id, from_team, created_at, LAG(from_team) OVER (PARTITION BY chat_id ORDER BY id) AS before FROM chat_messages
    ) m JOIN chat_messages r ON r.id = (SELECT MIN(x.id) FROM chat_messages x WHERE x.chat_id = m.chat_id AND x.id > m.id AND x.from_team = 1)
    WHERE m.from_team = 0 AND (m.before IS NULL OR m.before = 1) AND r.created_at >= ?1`;
const MESSAGES = `SELECT ${HOURS('f.created_at', 'a.at')} AS hours FROM feedback f JOIN (
        SELECT feedback_id, MIN(at) AS at FROM (
            SELECT feedback_id, created_at AS at FROM sent_mails WHERE feedback_id IS NOT NULL
            UNION ALL SELECT feedback_id, created_at FROM notifications WHERE feedback_id IS NOT NULL
            UNION ALL SELECT substr(context, 10), created_at FROM chat_messages WHERE from_team = 1 AND context LIKE 'feedback:%'
        ) GROUP BY feedback_id
    ) a ON a.feedback_id = f.id WHERE a.at >= ?1`;

// La mitad se respondió en ese tiempo o menos: una sola respuesta muy tarde no cambia la cifra, como pasaría con el promedio.
const middle = (rows) => {
    const hours = rows.map((row) => Math.max(0, row.hours)).sort((a, b) => a - b);
    if (!hours.length) return { answered: 0, hours: null };
    const half = Math.floor(hours.length / 2);
    return { answered: hours.length, hours: hours.length % 2 ? hours[half] : (hours[half - 1] + hours[half]) / 2 };
};

export async function responseTimes(db, since) {
    const [chat, messages] = await db.batch([db.prepare(CHAT).bind(since), db.prepare(MESSAGES).bind(since)]);
    return { chat: middle(chat.results), messages: middle(messages.results) };
}
