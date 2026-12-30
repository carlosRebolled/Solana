-- Competencias de cada curso (una por línea): las escribe el equipo y se ven en el campus de quien tiene el curso.
ALTER TABLE courses ADD COLUMN skills_es TEXT NOT NULL DEFAULT '';
ALTER TABLE courses ADD COLUMN skills_en TEXT NOT NULL DEFAULT '';
-- Rúbrica de un trabajo escrito o una actividad de campo: [{ id, text_es, text_en, points }]. Los puntos que da el equipo
-- quedan en submissions.marks con una copia del criterio, para que un cambio posterior no altere una nota ya puesta.
ALTER TABLE assignments ADD COLUMN rubric TEXT NOT NULL DEFAULT '[]';
