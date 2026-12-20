// Modelo Lesson (tabla lessons). La posición (1, 2, 3…) es única dentro de cada curso.
export const Lesson = {
    find: (db, id) => db.prepare('SELECT * FROM lessons WHERE id = ?').bind(id).first(),

    // Clase por posición, con el estado de su curso (para revisar el acceso).
    findByPosition: (db, courseId, position) => db.prepare(`SELECT l.*, c.status AS course_status, c.price_cents AS course_price_cents, c.early_price_cents AS course_early_price_cents, c.launch_date AS course_launch_date FROM lessons l JOIN courses c ON c.id = l.course_id
        WHERE l.course_id = ? AND l.position = ?`).bind(courseId, position).first(),

    async forCourse(db, courseId) {
        const { results } = await db.prepare('SELECT * FROM lessons WHERE course_id = ? ORDER BY position').bind(courseId).all();
        return results;
    },

    // Clases de los cursos visibles en el sitio, agrupadas por curso.
    async forVisibleCourses(db) {
        const { results } = await db.prepare("SELECT l.* FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status IN ('published', 'coming_soon') ORDER BY l.course_id, l.position").all();
        const byCourse = new Map();
        for (const lesson of results) {
            if (!byCourse.has(lesson.course_id)) byCourse.set(lesson.course_id, []);
            byCourse.get(lesson.course_id).push(lesson);
        }
        return byCourse;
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
        const { results } = await db.prepare(`SELECT course_id, position FROM lessons WHERE course_id IN (${courseIds.map(() => '?').join(',')}) ORDER BY course_id, position`).bind(...courseIds).all();
        for (const row of results) positions.get(row.course_id).push(row.position);
        return positions;
    },

    // Clases del curso que la persona ya completó (solo las que todavía existen).
    async completedFor(db, userId, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS done FROM lesson_progress p JOIN lessons l ON l.course_id = p.course_id AND l.position = p.position WHERE p.user_id = ? AND p.course_id = ?')
            .bind(userId, courseId).first();
        return row.done;
    },

    async countForCourse(db, courseId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM lessons WHERE course_id = ?').bind(courseId).first();
        return row.total;
    },

    async lastPosition(db, courseId) {
        const row = await db.prepare('SELECT COALESCE(MAX(position), 0) AS last FROM lessons WHERE course_id = ?').bind(courseId).first();
        return row.last;
    },

    async videoKeysForCourse(db, courseId) {
        const { results } = await db.prepare('SELECT video_key FROM lessons WHERE course_id = ?').bind(courseId).all();
        return results.map((row) => row.video_key);
    },

    // Clases con y sin video de los cursos publicados (panel).
    publishedVideoStats: (db) => db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN l.video_key IS NOT NULL THEN 1 ELSE 0 END), 0) AS withVideo FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published'").first(),

    create: (db, id, courseId, position, data) => db.prepare('INSERT INTO lessons (id, course_id, position, title_es, title_en, summary_es, summary_en, guide_es, guide_en, is_preview, duration_s) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, courseId, position, data.title_es, data.title_en, data.summary_es, data.summary_en, data.guide_es ?? '', data.guide_en ?? '', data.is_preview, data.duration_s).run(),

    async update(db, id, data) {
        const result = await db.prepare('UPDATE lessons SET title_es = ?, title_en = ?, summary_es = ?, summary_en = ?, guide_es = ?, guide_en = ?, is_preview = ?, duration_s = COALESCE(?, duration_s), updated_at = ? WHERE id = ?')
            .bind(data.title_es, data.title_en, data.summary_es, data.summary_en, data.guide_es ?? '', data.guide_en ?? '', data.is_preview, data.duration_s, new Date().toISOString(), id).run();
        return result.meta.changes;
    },

    delete: (db, id) => db.prepare('DELETE FROM lessons WHERE id = ?').bind(id).run(),

    setVideoStatement: (db, id, key, duration) => db.prepare('UPDATE lessons SET video_key = ?, duration_s = COALESCE(?, duration_s), updated_at = ? WHERE id = ?')
        .bind(key, duration, new Date().toISOString(), id),

    clearVideo: (db, id) => db.prepare('UPDATE lessons SET video_key = NULL, updated_at = ? WHERE id = ?').bind(new Date().toISOString(), id).run(),

    // Renumera en el orden dado (1, 2, 3…) en un solo lote atómico. Primero se usan posiciones
    // negativas para no chocar con el índice único (curso, posición).
    renumber(db, courseId, orderedIds) {
        const statements = orderedIds.map((lessonId, index) => db.prepare('UPDATE lessons SET position = ? WHERE id = ? AND course_id = ?').bind(-(index + 1), lessonId, courseId));
        statements.push(db.prepare('UPDATE lessons SET position = -position WHERE course_id = ? AND position < 0').bind(courseId));
        return db.batch(statements);
    }
};
