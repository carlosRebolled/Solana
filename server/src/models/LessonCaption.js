// Modelo LessonCaption (tabla lesson_captions): los subtítulos de cada clase, uno por idioma.
export const LessonCaption = {
    find: (db, lessonId, language) => db.prepare('SELECT * FROM lesson_captions WHERE lesson_id = ? AND language = ?').bind(lessonId, language).first(),

    // De varias clases, agrupados por clase y sin el texto (para el catálogo y el panel).
    async forLessons(db, lessonIds) {
        const byLesson = new Map(lessonIds.map((id) => [id, []]));
        if (!lessonIds.length) return byLesson;
        const { results } = await db.prepare('SELECT lesson_id, language, lines, ends_at, updated_at FROM lesson_captions WHERE lesson_id IN (SELECT value FROM json_each(?)) ORDER BY language').bind(JSON.stringify(lessonIds)).all();
        for (const { lesson_id, ...caption } of results) byLesson.get(lesson_id)?.push(caption);
        return byLesson;
    },

    // `version`: la fecha que tenía el texto al abrirlo, o null si no había. Devuelve la nueva, o null si otra persona lo cambió.
    async save(db, lessonId, language, { vtt, lines, ends_at }, version) {
        const now = new Date().toISOString();
        const result = version
            ? await db.prepare('UPDATE lesson_captions SET vtt = ?, lines = ?, ends_at = ?, updated_at = ? WHERE lesson_id = ? AND language = ? AND updated_at = ?').bind(vtt, lines, ends_at, now, lessonId, language, version).run()
            : await db.prepare('INSERT OR IGNORE INTO lesson_captions (vtt, lines, ends_at, updated_at, lesson_id, language) VALUES (?, ?, ?, ?, ?, ?)').bind(vtt, lines, ends_at, now, lessonId, language).run();
        return result.meta.changes ? now : null;
    },

    async remove(db, lessonId, language) {
        const result = await db.prepare('DELETE FROM lesson_captions WHERE lesson_id = ? AND language = ?').bind(lessonId, language).run();
        return result.meta.changes > 0;
    }
};
