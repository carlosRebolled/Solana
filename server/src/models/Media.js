// Modelo Media (tabla media): registro de los archivos subidos a R2 (el archivo en sí está en el bucket).
// Sección del panel y dirección pública de cada archivo, según su clave en R2.
export function describe(row) {
    if (row.key.startsWith('logos/')) return { section: 'logo', url: `/media/${row.key}` };
    if (row.key.startsWith('images/')) return { section: 'image', url: `/media/${row.key.slice(7)}` };
    return { section: 'video', url: row.course_id && row.lesson_position ? `/media/${row.course_id}-${row.lesson_position}.mp4` : null };
}

export const Media = {
    // Los videos traen el curso y la clase a la que pertenecen: su «carpeta» es el curso.
    async all(db) {
        const { results } = await db.prepare(`SELECT m.*, u.full_name AS uploader, l.course_id, l.position AS lesson_position, l.title_es AS lesson_title, c.title_es AS course_title
            FROM media m LEFT JOIN users u ON u.id = m.uploaded_by LEFT JOIN lessons l ON l.video_key = m.key LEFT JOIN courses c ON c.id = l.course_id
            ORDER BY m.created_at DESC LIMIT 1000`).all();
        return results.map((row) => ({ ...row, ...describe(row), folder: row.key.startsWith('videos/') ? (row.course_title ?? '') : row.folder }));
    },

    // Videos que vienen con el sitio (video_key = 'static:<archivo>'): no están en R2 ni en la tabla media.
    async siteVideos(db) {
        const { results } = await db.prepare("SELECT l.video_key AS key, l.course_id, l.position AS lesson_position, l.title_es AS lesson_title, c.title_es AS course_title, l.updated_at AS created_at FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.video_key LIKE 'static:%' ORDER BY c.title_es, l.position").all();
        return results;
    },

    find: (db, key) => db.prepare('SELECT * FROM media WHERE key = ?').bind(key).first(),

    // Portadas y logos. Si ya existe con ese nombre se reemplaza (y se mueve a la carpeta elegida).
    saveImage: (db, { key, contentType, size, originalName, userId, folder = '' }) => db.prepare(`INSERT INTO media (key, kind, content_type, size, original_name, uploaded_by, folder) VALUES (?, 'image', ?, ?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET content_type = excluded.content_type, size = excluded.size, original_name = excluded.original_name, uploaded_by = excluded.uploaded_by, created_at = excluded.created_at, folder = excluded.folder`)
        .bind(key, contentType, size, originalName, userId, folder).run(),

    // Otros logos con el mismo nombre y otra extensión (se reemplazan al subir uno nuevo).
    async logoTwins(db, name, keep) {
        const { results } = await db.prepare("SELECT key FROM media WHERE key IN (?, ?, ?) AND key <> ?").bind(`logos/${name}.png`, `logos/${name}.jpg`, `logos/${name}.webp`, keep).all();
        return results.map((row) => row.key);
    },

    // Claves de imágenes y logos que existen, de entre las pedidas (los videos no se mueven de carpeta).
    async imageKeys(db, keys) {
        const { results } = await db.prepare(`SELECT key FROM media WHERE kind = 'image' AND key IN (${keys.map(() => '?').join(', ')})`).bind(...keys).all();
        return results.map((row) => row.key);
    },
    setFolderStatement: (db, key, folder) => db.prepare("UPDATE media SET folder = ? WHERE key = ? AND kind = 'image'").bind(folder, key),
    // Al borrar una carpeta, sus archivos de esa sección quedan sin carpeta.
    clearFolderStatement: (db, section, name) => db.prepare("UPDATE media SET folder = '' WHERE kind = 'image' AND folder = ? AND key LIKE ?").bind(name, section === 'logo' ? 'logos/%' : 'images/%'),

    saveVideoStatement: (db, { key, size, originalName, userId }) => db.prepare("INSERT OR REPLACE INTO media (key, kind, content_type, size, original_name, uploaded_by) VALUES (?, 'video', 'video/mp4', ?, ?, ?)")
        .bind(key, size, originalName, userId),

    deleteMany: (db, keys) => db.batch(keys.map((key) => db.prepare('DELETE FROM media WHERE key = ?').bind(key))),

    // Cuántos cursos o escuelas usan una imagen de portada (por nombre, sin «images/» ni «.jpg»).
    async imageUsage(db, name) {
        const row = await db.prepare('SELECT (SELECT COUNT(*) FROM courses WHERE image = ?) + (SELECT COUNT(*) FROM schools WHERE image = ?) AS total').bind(name, name).first();
        return row.total;
    }
};
