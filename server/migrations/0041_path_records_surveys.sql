-- Evaluación final de una ruta: una tarea de uno de sus cursos. Vacía, la ruta solo agrupa cursos, como hasta ahora.
ALTER TABLE paths ADD COLUMN final_assignment_id TEXT;
-- Constancia de competencias de una ruta, con folio verificable. Guarda una copia de lo que certifica: cambiar la ruta después no la altera.
CREATE TABLE path_records (
    id            TEXT PRIMARY KEY,                -- folio, con la misma forma que el de un certificado
    user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    path_id       TEXT NOT NULL,
    holder_name   TEXT NOT NULL,
    title_es      TEXT NOT NULL,
    title_en      TEXT NOT NULL,
    courses       TEXT NOT NULL,                   -- [{ title_es, title_en, skills_es, skills_en }]
    evaluation_es TEXT NOT NULL,
    evaluation_en TEXT NOT NULL,
    grade         INTEGER NOT NULL,
    issued_at     TEXT NOT NULL,
    revoked_at    TEXT,
    UNIQUE (user_id, path_id)
);
-- Encuesta al terminar un curso: tres preguntas del 1 al 5 y un comentario. El equipo la ve sin el nombre.
CREATE TABLE course_surveys (
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id  TEXT NOT NULL,
    clarity    INTEGER NOT NULL CHECK (clarity BETWEEN 1 AND 5),
    useful     INTEGER NOT NULL CHECK (useful BETWEEN 1 AND 5),
    recommend  INTEGER NOT NULL CHECK (recommend BETWEEN 1 AND 5),
    comment    TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, course_id)
);
CREATE INDEX course_surveys_course ON course_surveys (course_id, created_at);
