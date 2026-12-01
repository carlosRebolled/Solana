// Modelo Media (tabla media): registro de los archivos subidos a R2 (el archivo en sí está en el bucket).
export const Media = {
    async all(db) {
        const { results } = await db.prepare('SELECT m.*, u.full_name AS uploader FROM media m LEFT JOIN users u ON u.id = m.uploaded_by ORDER BY m.created_at DESC LIMIT 500').all();
        return results;
    },

    saveImage: (db, { key, contentType, size, originalName, userId }) => db.prepare(`INSERT INTO media (key, kind, content_type, size, original_name, uploaded_by) VALUES (?, 'image', ?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET content_type = excluded.content_type, size = excluded.size, original_name = excluded.original_name, uploaded_by = excluded.uploaded_by, created_at = excluded.created_at`)
        .bind(key, contentType, size, originalName, userId).run(),

    saveVideoStatement: (db, { key, size, originalName, userId }) => db.prepare("INSERT OR REPLACE INTO media (key, kind, content_type, size, original_name, uploaded_by) VALUES (?, 'video', 'video/mp4', ?, ?, ?)")
        .bind(key, size, originalName, userId),

    deleteMany: (db, keys) => db.batch(keys.map((key) => db.prepare('DELETE FROM media WHERE key = ?').bind(key))),

    // Cuántos cursos o escuelas usan una imagen de portada (por nombre, sin «images/» ni «.jpg»).
    async imageUsage(db, name) {
        const row = await db.prepare('SELECT (SELECT COUNT(*) FROM courses WHERE image = ?) + (SELECT COUNT(*) FROM schools WHERE image = ?) AS total').bind(name, name).first();
        return row.total;
    }
};
