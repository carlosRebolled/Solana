// Modelo Lesson (tabla lessons). La posición (1, 2, 3…) es única dentro de cada curso.

// Número anterior y nuevo de cada clase de un curso, desde 0 como en el campus (nuevo = NULL si se borra). ?1: ids en su
// orden nuevo, como lista JSON; ?2: curso; ?3: clase que se borra o NULL; ?4: 1 si el curso puede quedar sin clases (si no,
// la última no se borra). Se numeran las clases que hay en ese momento: las que no vienen en la lista (creadas mientras
// tanto) van al final, y si otra persona borró una, no queda el hueco. Los borradores van siempre después de las publicadas: así las que ve
// el estudiante se numeran seguidas.
const MOVED = `WITH gone AS (SELECT id FROM lessons WHERE id = ?3 AND (?4 OR EXISTS (SELECT 1 FROM lessons WHERE course_id = ?2 AND id <> ?3))),
    placed AS (SELECT l.id, ROW_NUMBER() OVER (ORDER BY l.status = 'draft', o.key IS NULL, o.key, l.position) - 1 AS new
        FROM lessons l LEFT JOIN json_each(?1) o ON o.value = l.id WHERE l.course_id = ?2 AND l.id NOT IN (SELECT id FROM gone)),
    moved AS (SELECT l.position - 1 AS old, p.new FROM lessons l LEFT JOIN placed p ON p.id = l.id WHERE l.course_id = ?2)`;
const KEPT = 'm.old IS NULL OR m.new IS NOT NULL';
// Un valor guardado que no tenga la forma esperada se deja como está.
const shaped = (type) => `CASE WHEN json_valid(value) THEN json_type(value) END = '${type}'`;
const ofObject = (field) => `CASE WHEN j.type = 'object' THEN json_extract(j.value, '$.${field}') END`;
const items = `(SELECT json_group_array(json(CASE WHEN m.old IS NULL THEN j.value ELSE json_set(j.value, '$.lesson', m.new) END))
    FROM json_each(user_state.value) j LEFT JOIN moved m ON ${ofObject('course')} = ?2 AND ${ofObject('lesson')} = m.old
    WHERE j.type = 'object' AND (${KEPT}))`;
// Lo mismo en un objeto, donde la clave (la pregunta) no cambia y el curso y la clase van dentro de cada valor.
const entries = items.replace('json_group_array(', 'json_group_object(j.key, ');
// Lo que el campus guarda por número de clase: [clave, valor nuevo, qué filas].
const CAMPUS = [
    ['progress', `(SELECT json_group_array(CASE WHEN m.old IS NULL THEN j.value ELSE ?2 || ':' || m.new END)
        FROM json_each(user_state.value) j LEFT JOIN moved m ON j.value = ?2 || ':' || m.old WHERE ${KEPT})`, shaped('array')],
    ['positions', `(SELECT json_group_object(CASE WHEN m.old IS NULL THEN j.key ELSE ?2 || ':' || m.new END, j.value)
        FROM json_each(user_state.value) j LEFT JOIN moved m ON j.key = ?2 || ':' || m.old WHERE ${KEPT})`, shaped('object')],
    ['marks', items, shaped('array')],
    ['log', items, shaped('array')],
    ['practice', entries, shaped('object')],
    ['last', "json_set(value, '$.lesson', COALESCE((SELECT new FROM moved WHERE old = json_extract(user_state.value, '$.lesson')), 0))", `${shaped('object')} AND CASE WHEN json_valid(value) THEN json_extract(value, '$.course') END = ?2`]
];

export const Lesson = {
    find: (db, id) => db.prepare('SELECT * FROM lessons WHERE id = ?').bind(id).first(),

    // Clase por posición, con el estado de su curso (para revisar el acceso).
    findByPosition: (db, courseId, position) => db.prepare(`SELECT l.*, c.status AS course_status, c.price_cents AS course_price_cents, c.early_price_cents AS course_early_price_cents, c.launch_date AS course_launch_date FROM lessons l JOIN courses c ON c.id = l.course_id
        WHERE l.course_id = ? AND l.position = ?`).bind(courseId, position).first(),

    // Todas, con los borradores al final. `open`: solo las publicadas.
    async forCourse(db, courseId, { open = false } = {}) {
        const { results } = await db.prepare(`SELECT * FROM lessons WHERE course_id = ?${open ? " AND status = 'published'" : ''} ORDER BY position`).bind(courseId).all();
        return results;
    },

    // Clases de los cursos visibles en el sitio, agrupadas por curso.
    async forVisibleCourses(db) {
        const { results } = await db.prepare("SELECT l.* FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status IN ('published', 'coming_soon') AND l.status = 'published' ORDER BY l.course_id, l.position").all();
        const byCourse = new Map();
        for (const lesson of results) {
            if (!byCourse.has(lesson.course_id)) byCourse.set(lesson.course_id, []);
            byCourse.get(lesson.course_id).push(lesson);
        }
        return byCourse;
    },

    // Guías para practicar y ejercicios de cuaderno de varios cursos: { curso: { índice desde 0: [guía es, guía en, ejercicio es, ejercicio en] } }.
    async guidesFor(db, courseIds) {
        const { results } = await db.prepare("SELECT course_id, position, guide_es, guide_en, exercise_es, exercise_en FROM lessons WHERE status = 'published' AND course_id IN (SELECT value FROM json_each(?)) AND guide_es || guide_en || exercise_es || exercise_en <> ''").bind(JSON.stringify(courseIds)).all();
        const guides = {};
        for (const row of results) (guides[row.course_id] ??= {})[row.position - 1] = [row.guide_es || row.guide_en, row.guide_en, row.exercise_es || row.exercise_en, row.exercise_en];
        return guides;
    },

    async idsForCourse(db, courseId, { except = null } = {}) {
        const { results } = except
            ? await db.prepare('SELECT id FROM lessons WHERE course_id = ? AND id != ? ORDER BY position').bind(courseId, except).all()
            : await db.prepare('SELECT id FROM lessons WHERE course_id = ? ORDER BY position').bind(courseId).all();
        return results.map((row) => row.id);
    },

    // Posiciones de las clases de varios cursos: Map curso → [1, 2, 3…].
    async positionsFor(db, courseIds) {
        const positions = new Map(courseIds.map((id) => [id, []]));
        if (!courseIds.length) return positions;
        const { results } = await db.prepare("SELECT course_id, position FROM lessons WHERE status = 'published' AND course_id IN (SELECT value FROM json_each(?)) ORDER BY course_id, position").bind(JSON.stringify(courseIds)).all();
        for (const row of results) positions.get(row.course_id).push(row.position);
        return positions;
    },

    // Clases del curso que la persona ya completó (solo las que todavía existen).
    async completedFor(db, userId, courseId) {
        const row = await db.prepare("SELECT COUNT(*) AS done FROM lesson_progress p JOIN lessons l ON l.course_id = p.course_id AND l.position = p.position AND l.status = 'published' WHERE p.user_id = ? AND p.course_id = ?")
            .bind(userId, courseId).first();
        return row.done;
    },

    // Las que ve quien estudia: un borrador no cuenta para publicar ni vender un curso.
    async countForCourse(db, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM lessons WHERE course_id = ? AND status = \'published\'').bind(courseId).first();
        return row.total;
    },

    async videoKeysForCourse(db, courseId) {
        const { results } = await db.prepare('SELECT video_key FROM lessons WHERE course_id = ?').bind(courseId).all();
        return results.map((row) => row.video_key);
    },

    // Clases con y sin video de los cursos publicados (panel).
    publishedVideoStats: (db) => db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN l.video_key IS NOT NULL THEN 1 ELSE 0 END), 0) AS withVideo FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND l.status = 'published'").first(),

    // Va al final del curso. Devuelve su posición (se calcula al insertar, así dos clases creadas a la vez no chocan).
    async create(db, id, courseId, data) {
        const row = await db.prepare(`INSERT INTO lessons (id, course_id, position, title_es, title_en, summary_es, summary_en, guide_es, guide_en, is_preview, duration_s, video_language, exercise_es, exercise_en, status)
            SELECT ?1, ?2, COALESCE(MAX(position), 0) + 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14 FROM lessons WHERE course_id = ?2 RETURNING position`)
            .bind(id, courseId, data.title_es, data.title_en, data.summary_es, data.summary_en, data.guide_es ?? '', data.guide_en ?? '', data.is_preview, data.duration_s, data.video_language ?? null, data.exercise_es ?? '', data.exercise_en ?? '', data.status ?? 'published').first();
        return row.position;
    },

    // Copia de una clase, sin su video ni sus archivos. `courseId`: el curso donde queda; `titles`: el nombre de la copia (si no viene,
    // el mismo); `position`: su número (si no viene, al final). `preview`: si puede seguir siendo de vista previa.
    copyStatement: (db, id, { from, courseId, titles = null, position = null, preview = false }) => db.prepare(`INSERT INTO lessons (id, course_id, position, title_es, title_en, summary_es, summary_en, guide_es, guide_en, is_preview, video_language, exercise_es, exercise_en, status)
        SELECT ?1, ?2, COALESCE(?3, (SELECT COALESCE(MAX(position), 0) + 1 FROM lessons WHERE course_id = ?2)), COALESCE(?4, title_es), COALESCE(?5, title_en), summary_es, summary_en, guide_es, guide_en, CASE WHEN ?6 THEN is_preview ELSE 0 END, video_language, exercise_es, exercise_en, status FROM lessons WHERE id = ?7`)
        .bind(id, courseId, position, titles?.title_es ?? null, titles?.title_en ?? null, Number(preview), from),

    // `version`: igual que en Course.update. El video no cambia updated_at: se sube aparte y no está en el formulario.
    async update(db, id, data, version = null) {
        const now = new Date().toISOString();
        const result = await db.prepare('UPDATE lessons SET title_es = ?, title_en = ?, summary_es = ?, summary_en = ?, guide_es = ?, guide_en = ?, exercise_es = COALESCE(?, exercise_es), exercise_en = COALESCE(?, exercise_en), status = COALESCE(?, status), is_preview = ?, duration_s = COALESCE(?, duration_s), video_language = CASE WHEN ? THEN ? ELSE video_language END, updated_at = ? WHERE id = ? AND (? IS NULL OR updated_at = ?)')
            .bind(data.title_es, data.title_en, data.summary_es, data.summary_en, data.guide_es ?? '', data.guide_en ?? '', data.exercise_es ?? null, data.exercise_en ?? null, data.status ?? null, data.is_preview, data.duration_s, Number(data.video_language !== undefined), data.video_language ?? null, now, id, version, version).run();
        return result.meta.changes ? now : null;
    },

    setVideoStatement: (db, id, key, duration) => db.prepare('UPDATE lessons SET video_key = ?, duration_s = COALESCE(?, duration_s) WHERE id = ?').bind(key, duration, id),

    // Clases con video sin avisar, una fila por curso.
    async notAnnounced(db) {
        const { results } = await db.prepare(`SELECT c.*, x.total, x.first, x.lesson_ids, l.id AS first_id FROM (
                SELECT course_id, COUNT(*) AS total, MIN(position) AS first, json_group_array(id) AS lesson_ids FROM lessons WHERE video_key IS NOT NULL AND announced_at IS NULL AND status = 'published' GROUP BY course_id
            ) x JOIN courses c ON c.id = x.course_id JOIN lessons l ON l.course_id = x.course_id AND l.position = x.first`).all();
        return results;
    },
    announceStatement: (db, ids, at) => db.prepare('UPDATE lessons SET announced_at = ? WHERE id IN (SELECT value FROM json_each(?))').bind(at, ids),
    announceAllStatement: (db, courseId, at) => db.prepare('UPDATE lessons SET announced_at = ? WHERE course_id = ? AND video_key IS NOT NULL AND announced_at IS NULL AND status = \'published\'').bind(at, courseId),

    clearVideo: (db, id) => db.prepare('UPDATE lessons SET video_key = NULL WHERE id = ?').bind(id).run(),

    // Deja las clases del curso en el orden dado (1, 2, 3…) y borra `removeId`, si viene, todo en un solo lote. El avance
    // de cada estudiante se guarda por número de clase, así que se pasa al número nuevo: clases completadas, posición del
    // video, marcas, historial, última clase vista y créditos ganados. Lo de la clase borrada se quita (sus créditos se
    // conservan, apartados). Las posiciones pasan primero a negativas, y los créditos a un nombre temporal, para no
    // chocar con los índices únicos. Devuelve false si no la borró por ser la última de un curso que no puede quedar vacío.
    async arrange(db, courseId, orderedIds, { removeId = null, mayBeEmpty = false } = {}) {
        const moving = (sql) => db.prepare(`${MOVED} ${sql}`).bind(JSON.stringify(orderedIds), courseId, removeId, Number(mayBeEmpty));
        const settle = (table) => db.prepare(`UPDATE ${table} SET position = -position WHERE course_id = ? AND position < 0`).bind(courseId);
        const credits = (value, which) => moving(`UPDATE credit_ledger SET reference = ${value} FROM moved m WHERE reason = 'lesson' AND reference = ?2 || ':' || (m.old + 1) AND ${which}`);
        const results = await db.batch([
            ...CAMPUS.map(([key, value, where]) => moving(`UPDATE user_state SET value = ${value} WHERE key = 'solara-demo-${key}' AND instr(value, ?2) > 0 AND ${where}`)),
            moving('DELETE FROM lesson_progress WHERE course_id = ?2 AND position - 1 IN (SELECT old FROM moved WHERE new IS NULL)'),
            moving('UPDATE lesson_progress SET position = -1 - (SELECT new FROM moved WHERE old = lesson_progress.position - 1) WHERE course_id = ?2 AND position - 1 IN (SELECT old FROM moved)'),
            settle('lesson_progress'),
            credits("?2 || ':borrada:' || ?3", 'm.new IS NULL'),
            credits("'~' || ?2 || ':' || (m.new + 1)", 'm.new IS NOT NULL'),
            db.prepare("UPDATE credit_ledger SET reference = substr(reference, 2) WHERE reason = 'lesson' AND substr(reference, 1, length(?1) + 2) = '~' || ?1 || ':'").bind(courseId),
            moving('UPDATE courses SET lessons_version = lessons_version + 1 WHERE id = ?2 AND EXISTS (SELECT 1 FROM moved WHERE new IS NULL OR new <> old)'),
            moving('DELETE FROM lessons WHERE id IN (SELECT id FROM gone) RETURNING id'),
            moving('UPDATE lessons SET position = -1 - p.new FROM placed p WHERE p.id = lessons.id'),
            settle('lessons')
        ]);
        return !removeId || results.at(-3).results.length > 0;
    }
};
