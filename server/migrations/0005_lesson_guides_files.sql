-- Guía para practicar y archivos de cada clase (pestaña «Descripción y guía» del campus).
--   guide_es / guide_en  Pasos para practicar, uno por línea. Vacío = el campus muestra los pasos de siempre.
--   lesson_files         Archivos que acompañan la clase (PDF, hojas, presentaciones, imágenes…). Se guardan
--                        en R2 (files/<clase>/<id>-<nombre>) y solo los descarga quien puede ver esa clase.
ALTER TABLE lessons ADD COLUMN guide_es TEXT NOT NULL DEFAULT '';
ALTER TABLE lessons ADD COLUMN guide_en TEXT NOT NULL DEFAULT '';

CREATE TABLE lesson_files (
    id            TEXT PRIMARY KEY,
    lesson_id     TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    key           TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    content_type  TEXT NOT NULL,
    size          INTEGER NOT NULL CHECK (size > 0),
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_lesson_files_lesson ON lesson_files(lesson_id, created_at);
