// Modelo MediaFolder (tabla media_folders): carpetas de imágenes y de logos, aunque estén vacías.
// Un archivo guarda el nombre de su carpeta en media.folder.
export const MediaFolder = {
    // Carpetas de cada sección con cuántos archivos tiene cada una: las de la lista y las que usa algún
    // archivo (por si alguna quedó fuera de la lista).
    async all(db) {
        const { results } = await db.prepare(`SELECT section, name, SUM(files) AS count FROM (
                SELECT section, name, 0 AS files FROM media_folders
                UNION ALL
                SELECT CASE WHEN key LIKE 'logos/%' THEN 'logo' ELSE 'image' END, folder, 1 FROM media WHERE kind = 'image' AND folder <> ''
            ) GROUP BY section, name ORDER BY section, name`).all();
        return results;
    },

    // Para usar con DB.batch junto al cambio de los archivos.
    ensureStatement: (db, section, name) => db.prepare('INSERT OR IGNORE INTO media_folders (section, name) VALUES (?, ?)').bind(section, name),
    deleteStatement: (db, section, name) => db.prepare('DELETE FROM media_folders WHERE section = ? AND name = ?').bind(section, name)
};
