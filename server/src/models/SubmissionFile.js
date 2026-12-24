// Modelo SubmissionFile (tablas submission_files y file_trash): los archivos de cada entrega y las claves de R2 por borrar.
export const SubmissionFile = {
    // Con de quién es y si ya se entregó (para saber quién lo puede descargar).
    find: (db, id) => db.prepare('SELECT f.*, s.user_id, s.status, s.assignment_id FROM submission_files f JOIN submissions s ON s.id = f.submission_id WHERE f.id = ?').bind(id).first(),

    // { id de la entrega: [archivos] }
    async forSubmissions(db, ids) {
        const files = new Map(ids.map((id) => [id, []]));
        if (!ids.length) return files;
        const { results } = await db.prepare('SELECT * FROM submission_files WHERE submission_id IN (SELECT value FROM json_each(?)) ORDER BY created_at, id').bind(JSON.stringify(ids)).all();
        for (const file of results) files.get(file.submission_id)?.push(file);
        return files;
    },

    // Solo si la entrega sigue en borrador y no llegó al máximo: se revisa al guardar, por si se suben varios a la vez.
    createStatement: (db, file, max) => db.prepare(`INSERT INTO submission_files (id, submission_id, key, name, content_type, size, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
        WHERE EXISTS (SELECT 1 FROM submissions WHERE id = ?2 AND status = 'draft') AND (SELECT COUNT(*) FROM submission_files WHERE submission_id = ?2) < ?8`)
        .bind(file.id, file.submission_id, file.key, file.name, file.content_type, file.size, file.at, max),

    // Del borrador, por su clave: quien mira la entrega de antes tiene el id de aquella fila, no el de la copia.
    async deleteFromDraft(db, submissionId, key) {
        const result = await db.prepare("DELETE FROM submission_files WHERE submission_id = ?1 AND key = ?2 AND EXISTS (SELECT 1 FROM submissions WHERE id = ?1 AND status = 'draft')").bind(submissionId, key).run();
        return result.meta.changes > 0;
    },

    // ---------- Claves por borrar ----------

    // Antes de subir: si la subida se corta, la tarea diaria encuentra la clave y borra lo que haya quedado.
    hold: (db, key, until) => db.prepare('INSERT INTO file_trash (key, held_until) VALUES (?, ?)').bind(key, until).run(),
    // Ya tiene su fila: se conserva. Si la fila no quedó, sigue por borrar.
    keepStatement: (db, key) => db.prepare('DELETE FROM file_trash WHERE key = ?1 AND EXISTS (SELECT 1 FROM submission_files WHERE key = ?1)').bind(key),
    release: (db, key) => db.prepare('UPDATE file_trash SET held_until = NULL WHERE key = ?').bind(key).run(),
    async trash(db, now, limit) {
        const { results } = await db.prepare('SELECT key FROM file_trash t WHERE (held_until IS NULL OR held_until < ?) AND NOT EXISTS (SELECT 1 FROM submission_files f WHERE f.key = t.key) AND NOT EXISTS (SELECT 1 FROM chat_files c WHERE c.storage_key = t.key) LIMIT ?').bind(now, limit).all();
        return results.map((row) => row.key);
    },
    forget: (db, keys) => db.prepare('DELETE FROM file_trash WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).run()
};
