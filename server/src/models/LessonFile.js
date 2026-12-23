// Modelo LessonFile (tabla lesson_files): archivos que acompañan una clase.
export const MAX_FILES_PER_LESSON = 10;

export const LessonFile = {
    find: (db, id) => db.prepare(`SELECT f.*, l.course_id, l.position FROM lesson_files f JOIN lessons l ON l.id = f.lesson_id WHERE f.id = ?`).bind(id).first(),

    async forLesson(db, lessonId) {
        const { results } = await db.prepare('SELECT id, name, content_type, size, created_at FROM lesson_files WHERE lesson_id = ? ORDER BY created_at, id').bind(lessonId).all();
        return results;
    },

    // Archivos de varias clases, agrupados por clase (para el catálogo y el panel).
    async forLessons(db, lessonIds) {
        const byLesson = new Map(lessonIds.map((id) => [id, []]));
        if (!lessonIds.length) return byLesson;
        // La lista va en un solo dato (JSON): D1 acepta como máximo 100 por consulta y el catálogo puede tener más clases.
        const { results } = await db.prepare('SELECT id, lesson_id, name, content_type, size FROM lesson_files WHERE lesson_id IN (SELECT value FROM json_each(?)) ORDER BY created_at, id').bind(JSON.stringify(lessonIds)).all();
        for (const file of results) byLesson.get(file.lesson_id)?.push({ id: file.id, name: file.name, content_type: file.content_type, size: file.size });
        return byLesson;
    },

    async countForLesson(db, lessonId) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM lesson_files WHERE lesson_id = ?').bind(lessonId).first();
        return row.total;
    },

    async keysForLesson(db, lessonId) {
        const { results } = await db.prepare('SELECT key FROM lesson_files WHERE lesson_id = ?').bind(lessonId).all();
        return results.map((row) => row.key);
    },

    async keysForCourse(db, courseId) {
        const { results } = await db.prepare('SELECT f.key FROM lesson_files f JOIN lessons l ON l.id = f.lesson_id WHERE l.course_id = ?').bind(courseId).all();
        return results.map((row) => row.key);
    },

    create: (db, file) => db.prepare('INSERT INTO lesson_files (id, lesson_id, key, name, content_type, size) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(file.id, file.lesson_id, file.key, file.name, file.content_type, file.size).run(),

    delete: (db, id) => db.prepare('DELETE FROM lesson_files WHERE id = ?').bind(id).run()
};
