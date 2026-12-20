-- Carpetas de «Imágenes, videos y logos» que existen aunque estén vacías: se crean con «Nueva
-- carpeta» y se borran desde el panel. Al borrar una, sus archivos quedan en «Sin carpeta».
--   section  image (pestaña Imágenes) o logo (pestaña Logos). Los videos no usan carpetas: se
--            agrupan solos por el curso de su clase.
--   name     Nombre de la carpeta: el mismo texto que guarda media.folder en cada archivo.
CREATE TABLE media_folders (
    section    TEXT NOT NULL CHECK (section IN ('image', 'logo')),
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (section, name)
);

-- Las carpetas que ya usan los archivos pasan a la lista.
INSERT OR IGNORE INTO media_folders (section, name)
    SELECT DISTINCT CASE WHEN key LIKE 'logos/%' THEN 'logo' ELSE 'image' END, folder
    FROM media WHERE kind = 'image' AND folder <> '';
