-- Teléfono, profesión y grado de interés de quien descarga el programa de un curso. Solo agrega columnas.
ALTER TABLE syllabus_requests ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE syllabus_requests ADD COLUMN profession TEXT NOT NULL DEFAULT '';
-- Vacío: lo pidió antes de que se preguntara.
ALTER TABLE syllabus_requests ADD COLUMN interest TEXT NOT NULL DEFAULT '' CHECK (interest IN ('', 'high', 'medium', 'low'));
