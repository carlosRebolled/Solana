// Modelo Call (tablas calls y call_hours): el horario del equipo y las llamadas de cada estudiante. Las horas van en UTC. Las que
// cambian una hora llevan la condición en la misma sentencia: si dos personas la piden a la vez, solo una la guarda.
import { matchesWords, where, words } from './search.js';

const FIELDS = ['id', 'user_id', 'status', 'active', 'starts_at', 'ends_at', 'duration', 'options', 'expires_at', 'topic', 'channel', 'phone', 'note', 'timezone', 'link', 'message', 'assigned_to', 'created_by', 'cancelled_by', 'reason', 'previous_at', 'created_at', 'updated_at', 'confirmed_at', 'closed_at'];
const LISTED = `SELECT k.*, u.full_name AS name, u.status AS account_status, a.full_name AS assignee, b.full_name AS author, c.id AS chat_id
    FROM calls k JOIN users u ON u.id = k.user_id LEFT JOIN users a ON a.id = k.assigned_to LEFT JOIN users b ON b.id = k.created_by LEFT JOIN chats c ON c.user_id = k.user_id`;
// Lo que ocupa una hora: lo confirmado y lo que espera confirmación.
const HOLDS = "active = 1 AND status IN ('requested', 'confirmed') AND starts_at IS NOT NULL";
const ROOM = `(SELECT COUNT(*) FROM calls b WHERE b.active = 1 AND b.status IN ('requested', 'confirmed') AND b.id <> ? AND b.starts_at < ? AND b.ends_at > ?) < ?`;

// Lo que muestra cada pestaña del panel. `?1` es la hora de ahora.
const VIEWS = {
    requests: "k.active = 1 AND k.status IN ('requested', 'proposed') AND k.expires_at > ?1",
    upcoming: "k.active = 1 AND k.status = 'confirmed' AND k.ends_at > ?1",
    // Terminó, se canceló o su hora pasó sin que nadie la marcara.
    past: "(k.active = 0 OR k.expires_at <= ?1)"
};
export const CALL_VIEWS = Object.keys(VIEWS);
const ORDER = {
    // Primero lo que espera al equipo, de la hora más cercana a la más lejana; después, lo que espera a la persona.
    requests: "k.status = 'proposed', COALESCE(k.starts_at, json_extract(k.options, '$[0]')), k.created_at",
    upcoming: 'k.starts_at, k.created_at',
    past: "(k.active = 1 AND k.status = 'confirmed') DESC, COALESCE(k.starts_at, json_extract(k.options, '$[0]')) DESC, k.created_at DESC"
};

const read = (row) => (row ? { ...row, options: JSON.parse(row.options) } : null);
const stored = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, name === 'options' ? JSON.stringify(value) : value ?? null]));

export const Call = {
    // ---------- Horario ----------

    async hours(db) {
        const row = await db.prepare('SELECT data, updated_at FROM call_hours WHERE id = 1').first();
        return row ? { data: JSON.parse(row.data), updated_at: row.updated_at } : null;
    },
    // Con `version` se guarda solo si nadie lo cambió después de esa fecha (null: todavía no había horario). Devuelve si se guardó.
    async saveHours(db, data, userId, version, at) {
        const result = await (version === null
            ? db.prepare('INSERT OR IGNORE INTO call_hours (id, data, updated_by, updated_at) VALUES (1, ?, ?, ?)').bind(JSON.stringify(data), userId, at)
            : db.prepare('UPDATE call_hours SET data = ?, updated_by = ?, updated_at = ? WHERE id = 1 AND updated_at = ?').bind(JSON.stringify(data), userId, at, version)).run();
        return result.meta.changes > 0;
    },

    // Horas ocupadas de aquí en adelante, sin decir de quién. `except`: la llamada que se está cambiando.
    async busy(db, now, except = '') {
        return (await db.prepare(`SELECT starts_at, ends_at FROM calls WHERE ${HOLDS} AND ends_at > ? AND id <> ?`).bind(now, except).all()).results;
    },

    // ---------- Una llamada ----------

    find: async (db, id) => read(await db.prepare(`${LISTED} WHERE k.id = ?`).bind(id).first()),
    // La que tiene pendiente una persona, si su hora no ha pasado.
    active: async (db, userId, now) => read(await db.prepare(LISTED + ' WHERE k.user_id = ? AND k.active = 1 AND k.expires_at > ?').bind(userId, now).first()),
    // Las suyas ya confirmadas o terminadas, para su calendario, y la última que canceló el equipo.
    async history(db, userId, now) {
        const [held, cancelled] = await db.batch([
            db.prepare("SELECT * FROM calls WHERE user_id = ?1 AND (status = 'done' OR (status = 'confirmed' AND ends_at <= ?2)) ORDER BY starts_at DESC LIMIT 20").bind(userId, now),
            db.prepare('SELECT * FROM calls WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').bind(userId)
        ]);
        const [last] = cancelled.results;
        return { held: held.results.map(read), cancelled: last?.status === 'cancelled' && last.cancelled_by === 'team' ? read(last) : null };
    },

    // Una llamada cuya hora ya pasó no impide pedir otra. No cambia su estado: el equipo todavía la puede marcar.
    releaseStatement: (db, userId, now) => db.prepare('UPDATE calls SET active = 0 WHERE user_id = ? AND active = 1 AND expires_at <= ?').bind(userId, now),
    // `room`: { capacity, hours }, si la hora tiene que estar libre y el horario, seguir siendo el mismo con que se ofreció.
    insertStatement(db, row, room = null) {
        const values = stored(row);
        const names = FIELDS.filter((name) => name in values);
        return db.prepare(`INSERT OR IGNORE INTO calls (${names.join(', ')}) SELECT ${names.map(() => '?').join(', ')} WHERE ${room ? `${ROOM} AND EXISTS (SELECT 1 FROM call_hours WHERE id = 1 AND updated_at = ?)` : '1'}`)
            .bind(...names.map((name) => values[name]), ...(room ? [row.id, row.ends_at, row.starts_at, room.capacity, room.hours] : []));
    },
    // Cambia solo si sigue como estaba (`version`) y, con `capacity`, si la hora está libre.
    updateStatement(db, id, changes, version, { capacity = null, hours = null } = {}) {
        const values = stored(changes);
        const names = FIELDS.filter((name) => name in values);
        return db.prepare(`UPDATE calls SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ? AND active = 1 AND updated_at = ?${capacity === null ? '' : ` AND ${ROOM}`}${hours ? ' AND EXISTS (SELECT 1 FROM call_hours WHERE id = 1 AND updated_at = ?)' : ''}`)
            .bind(...names.map((name) => values[name]), id, version, ...(capacity === null ? [] : [id, changes.ends_at, changes.starts_at, capacity]), ...(hours ? [hours] : []));
    },

    // ---------- Panel ----------

    async page(db, { view, q = '', now, limit, offset }) {
        const { where: filter, binds } = where([[true, VIEWS[view]], [q, matchesWords(['u.full_name']), words(q)]]);
        const [rows, total] = await db.batch([
            db.prepare(`${LISTED} ${filter} ORDER BY ${ORDER[view]} LIMIT ${limit} OFFSET ${offset}`).bind(now, ...binds),
            db.prepare(`SELECT COUNT(*) AS total FROM calls k JOIN users u ON u.id = k.user_id ${filter}`).bind(now, ...binds)
        ]);
        return { rows: rows.results.map(read), total: total.results[0].total };
    },
    // `waiting`: lo que le toca al equipo, para el número del menú.
    counts: (db, now) => db.prepare(`SELECT COUNT(CASE WHEN k.status = 'requested' AND ${VIEWS.requests} THEN 1 END) AS waiting, ${CALL_VIEWS.map((view) => `COUNT(CASE WHEN ${VIEWS[view]} THEN 1 END) AS ${view}`).join(', ')} FROM calls k`).bind(now).first(),
    // Confirmadas que la persona canceló y cuya hora todavía no llega: quien la iba a atender debe enterarse.
    dropped: async (db, now) => (await db.prepare(`${LISTED} WHERE k.status = 'cancelled' AND k.cancelled_by = 'student' AND k.confirmed_at IS NOT NULL AND k.starts_at > ? ORDER BY k.starts_at LIMIT 20`).bind(now).all()).results.map(read),
    // Confirmadas o ya hechas entre dos momentos: la agenda del equipo y el aviso «es hoy».
    between: async (db, from, to) => (await db.prepare(`${LISTED} WHERE k.status IN ('confirmed', 'done') AND k.starts_at >= ? AND k.starts_at < ? ORDER BY k.starts_at`).bind(from, to).all()).results.map(read),
    // Las que siguen en pie, para saber cuáles quedan fuera de un horario nuevo.
    standing: async (db, now) => (await db.prepare(`SELECT * FROM calls WHERE ${HOLDS} AND ends_at > ?`).bind(now).all()).results.map(read)
};
