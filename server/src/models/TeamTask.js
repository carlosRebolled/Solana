// Modelo TeamTask (tabla team_tasks): tareas del equipo. Sin responsable, son de cualquiera del equipo.
export const TASK_VIEWS = ['mine', 'all', 'done'];
export const LINK_TYPES = ['course', 'post', 'feedback', 'chat'];

// Lo que se ve en cada filtro. «Mías»: las que me asignaron y las de cualquiera.
const VIEW_SQL = {
    mine: 't.done_at IS NULL AND (t.assigned_to = ?1 OR t.assigned_to IS NULL)',
    all: 't.done_at IS NULL',
    done: 't.done_at IS NOT NULL'
};
// Primero lo que vence antes; lo que no tiene fecha, al final. Lo hecho, de lo más nuevo a lo más viejo.
const ORDER = 't.due_on IS NULL, t.due_on, t.created_at, t.id';

// Nombre de aquello a lo que está enlazada, en los dos idiomas. Vacío: ya no existe.
const name = (course, nameless) => `CASE t.link_type WHEN 'course' THEN (SELECT ${course} FROM courses WHERE id = t.link_id) WHEN 'post' THEN (SELECT ${course} FROM posts WHERE id = t.link_id)
    WHEN 'feedback' THEN (SELECT coalesce(nullif(name, ''), '${nameless}') FROM feedback WHERE id = t.link_id) WHEN 'chat' THEN (SELECT s.full_name FROM chats c JOIN users s ON s.id = c.user_id WHERE c.id = t.link_id) END`;
const LISTED = `SELECT t.*, a.full_name AS assignee, b.full_name AS author, d.full_name AS finisher,
        ${name("coalesce(nullif(title_es, ''), title_en)", 'Sin nombre')} AS link_title, ${name("coalesce(nullif(title_en, ''), title_es)", 'No name')} AS link_title_en
    FROM team_tasks t LEFT JOIN users a ON a.id = t.assigned_to LEFT JOIN users b ON b.id = t.created_by LEFT JOIN users d ON d.id = t.done_by`;

export const TeamTask = {
    find: (db, id) => db.prepare(`${LISTED} WHERE t.id = ?`).bind(id).first(),

    async page(db, userId, { view, limit, offset }) {
        const order = view === 'done' ? 't.done_at DESC, t.id' : ORDER;
        // «?1 = ?1»: así todos los filtros llevan los mismos datos.
        const [rows, counts] = await db.batch([
            db.prepare(`${LISTED} WHERE ?1 = ?1 AND ${VIEW_SQL[view]} ORDER BY ${order} LIMIT ?2 OFFSET ?3`).bind(userId, limit, offset),
            TeamTask.countsStatement(db, userId)
        ]);
        return { rows: rows.results, counts: counts.results[0] };
    },
    // `late`: de las mías, las que ya vencieron. `today`: el día en Costa Rica.
    countsStatement: (db, userId, today = null) => db.prepare(`SELECT ${TASK_VIEWS.map((view) => `COUNT(CASE WHEN ${VIEW_SQL[view]} THEN 1 END) AS "${view}"`).join(', ')},
        COUNT(CASE WHEN ${VIEW_SQL.mine} AND t.due_on < ?2 THEN 1 END) AS late FROM team_tasks t`).bind(userId, today),
    mineStatement: (db, userId, limit) => db.prepare(`${LISTED} WHERE ${VIEW_SQL.mine} ORDER BY ${ORDER} LIMIT ?2`).bind(userId, limit),
    // Las que siguen abiertas sobre estos cursos, artículos, mensajes o conversaciones.
    linkedStatement: (db, type, ids) => db.prepare(`${LISTED} WHERE t.done_at IS NULL AND t.link_type = ? AND t.link_id IN (SELECT value FROM json_each(?)) ORDER BY ${ORDER}`).bind(type, JSON.stringify(ids)),
    betweenStatement: (db, from, to) => db.prepare(`${LISTED} WHERE t.due_on BETWEEN ? AND ? ORDER BY ${ORDER} LIMIT 500`).bind(from, to),

    create(db, id, data, userId) {
        const at = new Date().toISOString();
        return db.prepare('INSERT INTO team_tasks (id, title, detail, due_on, assigned_to, link_type, link_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(id, data.title, data.detail, data.due_on, data.assigned_to, data.link_type, data.link_id, userId, at, at).run();
    },
    // `version`: la fecha del último cambio que tenía el formulario. Devuelve false si otra persona guardó después.
    async update(db, id, data, version = null) {
        const result = await db.prepare('UPDATE team_tasks SET title = ?, detail = ?, due_on = ?, assigned_to = ?, link_type = ?, link_id = ?, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)')
            .bind(data.title, data.detail, data.due_on, data.assigned_to, data.link_type, data.link_id, new Date().toISOString(), id, version, version).run();
        return result.meta.changes > 0;
    },
    // Devuelve true si algo cambió: marcarla dos veces no cambia quién la terminó.
    async setDone(db, id, done, userId) {
        const at = new Date().toISOString();
        const result = done ? await db.prepare('UPDATE team_tasks SET done_at = ?1, done_by = ?2, updated_at = ?1 WHERE id = ?3 AND done_at IS NULL').bind(at, userId, id).run()
            : await db.prepare('UPDATE team_tasks SET done_at = NULL, done_by = NULL, updated_at = ? WHERE id = ? AND done_at IS NOT NULL').bind(at, id).run();
        return result.meta.changes > 0;
    },
    delete: async (db, id) => (await db.prepare('DELETE FROM team_tasks WHERE id = ?').bind(id).run()).meta.changes > 0,

    // ¿Existe aquello a lo que se quiere enlazar?
    linkExists: async (db, type, id) => Boolean(await db.prepare(`SELECT 1 FROM ${{ course: 'courses', post: 'posts', feedback: 'feedback', chat: 'chats' }[type]} WHERE id = ?`).bind(id).first())
};
