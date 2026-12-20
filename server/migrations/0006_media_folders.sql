-- Carpetas para ordenar los archivos del panel («Imágenes y videos» y «Logos»).
--   folder  Nombre de la carpeta que eligió el equipo; vacío = «Sin carpeta». Los videos no la usan:
--           se agrupan solos por el curso al que pertenecen.
-- Los logos se guardan como imágenes (kind = 'image') con clave logos/<nombre>.<png|jpg|webp> y se
-- entregan en /media/logos/<nombre>.<ext>. Las portadas siguen en images/<nombre>.jpg.
ALTER TABLE media ADD COLUMN folder TEXT NOT NULL DEFAULT '';
CREATE INDEX idx_media_folder ON media(folder);
