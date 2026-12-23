import { mediaUses } from '../../../site/js/media-uses.js';

// Modelo Media (tabla media): registro de los archivos subidos a R2 (el archivo en sí está en el bucket).
// Sección del panel y dirección pública de cada archivo, según su clave en R2.
export function describe(row) {
    if (row.key.startsWith('logos/')) return { section: 'logo', url: `/media/${row.key}` };
    if (row.key.startsWith('images/')) return { section: 'image', url: `/media/${row.key.slice(7)}` };
    return { section: 'video', url: row.course_id && row.lesson_position ? `/media/${row.course_id}-${row.lesson_position}.mp4` : null };
}

export const Media = {
    // Los videos traen el curso y la clase a la que pertenecen: su «carpeta» es el curso. Son los 1000 más recientes y,
    // siempre, los de `always` (los que vienen con el sitio).
    async all(db, always = []) {
        const { results } = await db.prepare(`SELECT m.*, u.full_name AS uploader, l.course_id, l.position AS lesson_position, l.title_es AS lesson_title, l.title_en AS lesson_title_en, c.title_es AS course_title, c.title_en AS course_title_en
            FROM media m LEFT JOIN users u ON u.id = m.uploaded_by LEFT JOIN lessons l ON l.video_key = m.key LEFT JOIN courses c ON c.id = l.course_id
            WHERE m.key IN (SELECT value FROM json_each(?)) OR m.key IN (SELECT key FROM media ORDER BY created_at DESC LIMIT 1000)
            ORDER BY m.created_at DESC`).bind(JSON.stringify(always)).all();
        return results.map((row) => ({ ...row, ...describe(row), folder: row.key.startsWith('videos/') ? (row.course_title ?? '') : row.folder }));
    },

    async count(db) {
        const row = await db.prepare('SELECT COUNT(*) AS total FROM media').first();
        return row.total;
    },

    // Videos que vienen con el sitio (video_key = 'static:<archivo>'): no están en R2 ni en la tabla media.
    async siteVideos(db) {
        const { results } = await db.prepare("SELECT l.video_key AS key, l.course_id, l.position AS lesson_position, l.title_es AS lesson_title, l.title_en AS lesson_title_en, c.title_es AS course_title, c.title_en AS course_title_en, l.updated_at AS created_at FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.video_key LIKE 'static:%' ORDER BY c.title_es, l.position").all();
        return results;
    },

    // De entre estas claves, las que están registradas.
    async existing(db, keys) {
        const { results } = await db.prepare('SELECT key FROM media WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).all();
        return new Set(results.map((row) => row.key));
    },

    // Nombre original de cada uno de esos archivos que exista.
    async originalNames(db, keys) {
        const { results } = await db.prepare('SELECT original_name FROM media WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).all();
        return results.map((row) => row.original_name);
    },

    find: (db, key) => db.prepare('SELECT * FROM media WHERE key = ?').bind(key).first(),

    // Portadas y logos. Si ya existe con ese nombre se reemplaza (y se mueve a la carpeta elegida).
    saveImage: (db, image) => Media.saveImageStatement(db, image).run(),
    saveImageStatement: (db, { key, contentType, size, originalName, userId, folder = '' }) => db.prepare(`INSERT INTO media (key, kind, content_type, size, original_name, uploaded_by, folder) VALUES (?, 'image', ?, ?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET content_type = excluded.content_type, size = excluded.size, original_name = excluded.original_name, uploaded_by = excluded.uploaded_by, created_at = excluded.created_at, folder = excluded.folder`)
        .bind(key, contentType, size, originalName, userId, folder),

    // Otros logos con el mismo nombre y otra extensión (se reemplazan al subir uno nuevo).
    async logoTwins(db, name, keep) {
        const { results } = await db.prepare("SELECT key FROM media WHERE key IN (?, ?, ?) AND key <> ?").bind(`logos/${name}.png`, `logos/${name}.jpg`, `logos/${name}.webp`, keep).all();
        return results.map((row) => row.key);
    },

    // Claves de imágenes y logos que existen, de entre las pedidas (los videos no se mueven de carpeta).
    async imageKeys(db, keys) {
        const { results } = await db.prepare("SELECT key FROM media WHERE kind = 'image' AND key IN (SELECT value FROM json_each(?))").bind(JSON.stringify(keys)).all();
        return results.map((row) => row.key);
    },
    setFolderStatement: (db, key, folder) => db.prepare("UPDATE media SET folder = ? WHERE key = ? AND kind = 'image'").bind(folder, key),
    // Al borrar una carpeta, sus archivos de esa sección quedan sin carpeta.
    clearFolderStatement: (db, section, name) => db.prepare("UPDATE media SET folder = '' WHERE kind = 'image' AND folder = ? AND key LIKE ?").bind(name, section === 'logo' ? 'logos/%' : 'images/%'),

    saveVideoStatement: (db, { key, size, originalName, userId }) => db.prepare("INSERT OR REPLACE INTO media (key, kind, content_type, size, original_name, uploaded_by) VALUES (?, 'video', 'video/mp4', ?, ?, ?)")
        .bind(key, size, originalName, userId),

    deleteMany: (db, keys) => db.batch(keys.map((key) => db.prepare('DELETE FROM media WHERE key = ?').bind(key))),

    // Dónde se usa cada imagen o logo (ver site/js/media-uses.js). De los artículos solo se lee el texto que lleva imágenes.
    async uses(db) {
        const body = (field) => `CASE WHEN ${field} LIKE '%[ima%' THEN ${field} ELSE '' END AS ${field}`;
        const [courses, schools, posts] = await db.batch([
            db.prepare('SELECT id, title_es, title_en, image FROM courses ORDER BY position, title_es'),
            db.prepare('SELECT id, title_es, title_en, image, shape FROM schools ORDER BY position, title_es'),
            db.prepare(`SELECT id, title_es, title_en, image, ${body('body_es')}, ${body('body_en')} FROM posts ORDER BY title_es`)
        ]);
        return mediaUses({ courses: courses.results, schools: schools.results, posts: posts.results });
    }
};
