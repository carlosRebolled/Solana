// Modelo Chat (tablas chats, chat_messages y chat_presence): una conversación por estudiante, que atiende cualquiera del
// equipo. Lo leído y lo que falta por leer salen de los números de mensaje que vio cada lado, no de un contador.
import { newId } from '../lib/crypto.js';
import { SESSION_GAP_MS } from '../../../site/js/chat-host.js';
import { matchesWords, where, words } from './search.js';
import { notesOf } from './TeamNote.js';

export const CHAT_STATES = ['waiting', 'open', 'closed', 'all', 'escalated'];
// «En línea» y «escribiendo…» son señales recientes: pasado este tiempo sin otra, dejan de valer.
export const ONLINE_MS = 75e3;
export const TYPING_MS = 6e3;
// La señal de «en línea» se guarda como mucho cada 20 s, aunque el chat pregunte cada 3: menos escrituras en la base.
const SEEN_EVERY_MS = 20e3;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
export const isRecent = (at, ms) => Boolean(at) && at > ago(ms);

// La persona vería una respuesta: su cuenta está activa y es de estudiante. Con subconsulta, sirve también donde no se junta users.
const REACHABLE = "EXISTS (SELECT 1 FROM users s WHERE s.id = c.user_id AND s.role = 'student' AND s.status = 'active')";
// Lo último lo escribió la persona y nadie le ha respondido.
const WAITING = `c.status = 'open' AND c.last_from_team = 0 AND c.last_message_id > 0 AND ${REACHABLE}`;
const STATE_SQL = { waiting: WAITING, open: "c.status = 'open' AND c.last_message_id > 0", closed: "c.status = 'closed' AND c.last_message_id > 0", all: 'c.last_message_id > 0', escalated: "c.status = 'open' AND c.escalated_at IS NOT NULL" };
// Con `aside`, lo que se pasó a la administración ya no espera: es para quien no lo atiende.
const stateSql = (name, aside) => (aside && name === 'waiting' ? `${WAITING} AND c.escalated_at IS NULL` : STATE_SQL[name]);
const UNREAD = '(SELECT COUNT(*) FROM chat_messages x WHERE x.chat_id = c.id AND x.from_team = 0 AND x.id > c.team_read_id)';
const LISTED = `SELECT c.*, ${WAITING} AS waiting, ${UNREAD} AS unread, u.full_name AS name, u.email, u.status AS account_status, u.role AS account_role, u.created_at AS since, a.full_name AS assigned_name,
        substr(m.body, 1, 140) AS last_body, ${notesOf('chat', 'c', 'COUNT(*)')} AS notes
    FROM chats c JOIN users u ON u.id = c.user_id LEFT JOIN users a ON a.id = c.assigned_to LEFT JOIN chat_messages m ON m.id = c.last_message_id`;
// Cada lado: su columna de lo leído, la de «escribiendo…» y quién escribe los mensajes que le faltan por leer.
const SIDE = {
    student: { read: 'student_read_id', typing: 'student_typing_at', from: 1 },
    team: { read: 'team_read_id', typing: 'team_typing_at', from: 0 }
};

// Un mensaje con quién lo escribió y, si lo tiene, su archivo.
const MESSAGE = 'm.*, a.full_name AS author, f.id AS file_id, f.name AS file_name, f.size AS file_size';
const EXTRAS = 'LEFT JOIN users a ON a.id = m.user_id LEFT JOIN chat_files f ON f.message_id = m.id';

// La persona dirige una organización que está activa.
const DIRECTS = "EXISTS (SELECT 1 FROM organization_members m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = u.id AND m.role = 'director' AND m.left_at IS NULL AND o.active = 1)";

export const Chat = {
    find: (db, id) => db.prepare(`${LISTED} WHERE c.id = ?`).bind(id).first(),
    forUser: (db, userId) => db.prepare('SELECT * FROM chats WHERE user_id = ?').bind(userId).first(),

    // La conversación de esa persona: si ya existe (o dos envíos la crean a la vez), queda una sola.
    openStatement: (db, userId) => db.prepare('INSERT OR IGNORE INTO chats (id, user_id, last_at) VALUES (?, ?, ?)').bind(newId(), userId, new Date().toISOString()),

    // Sentencias para guardar un mensaje en un lote. Repetir `clientId` no lo guarda otra vez ni mueve la conversación.
    // Si escribe la persona, la conversación se vuelve a abrir y cuenta como que tiene el chat a la vista.
    messageStatements(db, { userId, fromTeam, authorId, body, context = '', clientId, advisor = null }) {
        const at = new Date().toISOString();
        return [
            db.prepare(`INSERT OR IGNORE INTO chat_messages (chat_id, from_team, user_id, body, context, client_id, created_at, advisor)
                SELECT id, ?, ?, ?, ?, ?, ?, ? FROM chats WHERE user_id = ?`).bind(fromTeam ? 1 : 0, authorId, body, context, clientId, at, advisor, userId),
            db.prepare(`UPDATE chats SET last_message_id = m.id, last_from_team = m.from_team, last_at = m.created_at, ${SIDE[fromTeam ? 'team' : 'student'].typing} = NULL
                ${fromTeam ? '' : ", status = 'open', student_seen_at = m.created_at"}
                FROM (SELECT * FROM chat_messages WHERE chat_id = (SELECT id FROM chats WHERE user_id = ?1) ORDER BY id DESC LIMIT 1) m
                WHERE chats.user_id = ?1 AND m.id > chats.last_message_id`).bind(userId)
        ];
    },

    findByClientId: (db, userId, clientId, fromTeam) => db.prepare(`SELECT ${MESSAGE} FROM chat_messages m JOIN chats c ON c.id = m.chat_id ${EXTRAS}
        WHERE c.user_id = ? AND m.client_id = ? AND m.from_team = ?`).bind(userId, clientId, fromTeam ? 1 : 0).first(),

    // Los últimos `limit` antes de `before` (o los más nuevos), de viejo a nuevo.
    async messagesBefore(db, chatId, { before = null, limit }) {
        const { results } = await db.prepare(`SELECT ${MESSAGE} FROM chat_messages m ${EXTRAS}
            WHERE m.chat_id = ? AND (? IS NULL OR m.id < ?) ORDER BY m.id DESC LIMIT ?`).bind(chatId, before, before, limit).all();
        return results.reverse();
    },
    async messagesAfter(db, chatId, { after, limit }) {
        const { results } = await db.prepare(`SELECT ${MESSAGE} FROM chat_messages m ${EXTRAS}
            WHERE m.chat_id = ? AND m.id > ? ORDER BY m.id LIMIT ?`).bind(chatId, after, limit).all();
        return results;
    },

    // Mensajes del otro lado que este todavía no vio.
    async unread(db, chat, side) {
        const { read, from } = SIDE[side];
        return (await db.prepare('SELECT COUNT(*) AS total FROM chat_messages WHERE chat_id = ? AND from_team = ? AND id > ?').bind(chat.id, from, chat[read]).first()).total;
    },
    async unreadForUser(db, userId) {
        return (await db.prepare('SELECT COUNT(*) AS total FROM chats c JOIN chat_messages m ON m.chat_id = c.id AND m.from_team = 1 AND m.id > c.student_read_id WHERE c.user_id = ?').bind(userId).first()).total;
    },

    // Hasta dónde leyó un lado: nunca retrocede ni pasa del último mensaje que existe.
    readStatement(db, chatId, side, upTo) {
        const { read } = SIDE[side];
        return db.prepare(`UPDATE chats SET ${read} = MIN(?1, last_message_id) WHERE id = ?2 AND ${read} < MIN(?1, last_message_id)`).bind(upTo, chatId);
    },
    typingStatement: (db, chatId, side) => db.prepare(`UPDATE chats SET ${SIDE[side].typing} = ? WHERE id = ?`).bind(new Date().toISOString(), chatId),
    seenStatement: (db, chatId) => db.prepare('UPDATE chats SET student_seen_at = ?1 WHERE id = ?2 AND (student_seen_at IS NULL OR student_seen_at < ?3)')
        .bind(new Date().toISOString(), chatId, ago(SEEN_EVERY_MS)),

    // Abrir el chat: si dirige una organización, cuenta la sesión (solo tras un rato sin usarlo).
    visit: (db, userId) => db.prepare(`INSERT INTO chat_visits (user_id, visits, seen_at) SELECT u.id, 1, ?2 FROM users u WHERE u.id = ?1 AND ${DIRECTS}
        ON CONFLICT (user_id) DO UPDATE SET visits = visits + (seen_at < ?3), seen_at = ?2`).bind(userId, new Date().toISOString(), ago(SESSION_GAP_MS)).run(),
    // Con el chat abierto la sesión sigue siendo la misma. Se anota cada cinco minutos como mucho.
    stillHereStatement: (db, userId) => db.prepare('UPDATE chat_visits SET seen_at = ?2 WHERE user_id = ?1 AND seen_at < ?3').bind(userId, new Date().toISOString(), ago(300e3)),
    // Número de sesión de quien dirige una organización; null para los demás.
    async visits(db, userId) {
        return (await db.prepare(`SELECT COALESCE(v.visits, 1) AS visits FROM users u LEFT JOIN chat_visits v ON v.user_id = u.id WHERE u.id = ? AND ${DIRECTS}`).bind(userId).first())?.visits ?? null;
    },

    // ---------- Equipo ----------

    // `byEmail`: también busca en el correo (solo quien puede ver las cuentas). `next`: la que lleva más tiempo esperando.
    async page(db, { state, q, byEmail, aside = false, limit, offset }) {
        const { where: filter, binds } = where([[true, stateSql(state, aside)], [q, matchesWords(byEmail ? ['u.full_name', 'u.email'] : ['u.full_name']), words(q)]]);
        const [rows, total, counts, next] = await db.batch([
            db.prepare(`${LISTED} ${filter} ORDER BY c.last_at DESC, c.last_message_id DESC LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM chats c JOIN users u ON u.id = c.user_id ${filter}`).bind(...binds),
            db.prepare(`SELECT ${CHAT_STATES.map((name) => `COUNT(CASE WHEN ${stateSql(name, aside)} THEN 1 END) AS "${name}"`).join(', ')} FROM chats c`),
            db.prepare(`${LISTED} WHERE ${stateSql('waiting', aside)} ORDER BY c.last_at, c.last_message_id LIMIT 1`)
        ]);
        return { rows: rows.results, total: total.results[0].total, counts: counts.results[0], next: next.results[0] ?? null };
    },

    // Lo que trae la señal del panel: cuántas conversaciones esperan respuesta, cuántos mensajes nadie ha leído y de quién
    // es el más nuevo (para avisarlo).
    async pulse(db, aside = false) {
        const waits = stateSql('waiting', aside);
        const [counts, latest] = await db.batch([
            db.prepare(`SELECT COUNT(CASE WHEN ${waits} THEN 1 END) AS waiting, COALESCE(SUM(${UNREAD}), 0) AS unread FROM chats c WHERE c.status = 'open' AND ${REACHABLE} ${aside ? 'AND c.escalated_at IS NULL' : ''}`),
            db.prepare(`SELECT c.id, c.last_message_id AS message, u.full_name AS name FROM chats c JOIN users u ON u.id = c.user_id
                WHERE ${waits} AND c.last_message_id > c.team_read_id ORDER BY c.last_message_id DESC LIMIT 1`)
        ]);
        return { ...counts.results[0], latest: latest.results[0] ?? null };
    },

    // Devuelven true si algo cambió, para no anotar dos veces lo mismo en el registro.
    async setStatus(db, id, status) {
        return (await db.prepare('UPDATE chats SET status = ?1 WHERE id = ?2 AND status <> ?1').bind(status, id).run()).meta.changes > 0;
    },
    async assign(db, id, userId) {
        return (await db.prepare('UPDATE chats SET assigned_to = ?1 WHERE id = ?2 AND assigned_to IS NOT ?1').bind(userId, id).run()).meta.changes > 0;
    },

    // Cursos de la persona, con cuántas clases terminó de cada uno.
    async coursesOf(db, userId) {
        const { results } = await db.prepare(`SELECT c.id, c.title_es AS title, c.title_en, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'published') AS total,
                (SELECT COUNT(*) FROM lesson_progress p JOIN lessons l ON l.course_id = p.course_id AND l.position = p.position AND l.status = 'published' WHERE p.user_id = e.user_id AND p.course_id = c.id) AS completed
            FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE e.user_id = ? ORDER BY e.granted_at DESC`).bind(userId).all();
        return results;
    },

    // Nombres de aquello de lo que se pregunta: cursos, clases ([curso, número]) y mensajes del formulario.
    async names(db, { courses, lessons, feedback }) {
        const list = (value) => JSON.stringify(value);
        const [byCourse, byLesson, byFeedback] = await db.batch([
            db.prepare('SELECT id, title_es, title_en FROM courses WHERE id IN (SELECT value FROM json_each(?))').bind(list(courses)),
            db.prepare('SELECT l.course_id, l.position, l.title_es, l.title_en FROM json_each(?) j JOIN lessons l ON l.course_id = json_extract(j.value, \'$[0]\') AND l.position = json_extract(j.value, \'$[1]\')').bind(list(lessons)),
            db.prepare('SELECT id, substr(message, 1, 140) AS message FROM feedback WHERE id IN (SELECT value FROM json_each(?))').bind(list(feedback))
        ]);
        return { courses: byCourse.results, lessons: byLesson.results, feedback: byFeedback.results };
    },

    // ---------- Quién del equipo está disponible ----------

    setPresence: (db, userId, available) => (available
        ? db.prepare('INSERT INTO chat_presence (user_id, seen_at) VALUES (?1, ?2) ON CONFLICT (user_id) DO UPDATE SET seen_at = ?2').bind(userId, new Date().toISOString())
        : db.prepare('DELETE FROM chat_presence WHERE user_id = ?').bind(userId)).run(),
    // CROSS JOIN obliga a SQLite a empezar por chat_presence, que tiene pocas filas; si no, recorre todas las cuentas.
    async teamOnline(db) {
        return Boolean(await db.prepare("SELECT 1 FROM chat_presence p CROSS JOIN users u ON u.id = p.user_id WHERE p.seen_at > ? AND u.status = 'active' AND u.role IN ('admin', 'editor') LIMIT 1").bind(ago(ONLINE_MS)).first());
    }
};
