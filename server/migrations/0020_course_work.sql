-- Tareas de los cursos: quizzes, cuestionarios, trabajos escritos y actividades de campo, lo que entrega cada estudiante y sus
-- archivos. Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».

CREATE TABLE assignments (
    id                TEXT PRIMARY KEY,
    course_id         TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    lesson_id         TEXT REFERENCES lessons(id) ON DELETE SET NULL,     -- va después de esta clase; vacío = al final del curso
    kind              TEXT NOT NULL CHECK (kind IN ('quiz', 'questionnaire', 'written', 'field')),
    status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    position          INTEGER NOT NULL DEFAULT 0,
    title_es          TEXT NOT NULL,
    title_en          TEXT NOT NULL,
    instructions_es   TEXT NOT NULL DEFAULT '',
    instructions_en   TEXT NOT NULL DEFAULT '',
    due_kind          TEXT NOT NULL DEFAULT 'none' CHECK (due_kind IN ('none', 'date', 'days')),
    due_on            TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),  -- día de Costa Rica
    due_days          INTEGER CHECK (due_days IS NULL OR due_days BETWEEN 1 AND 365),                           -- después de obtener el curso
    accept_late       INTEGER NOT NULL DEFAULT 1 CHECK (accept_late IN (0, 1)),
    attempts          INTEGER CHECK (attempts IS NULL OR attempts BETWEEN 1 AND 10),                            -- quiz; vacío = sin límite
    pass_grade        INTEGER CHECK (pass_grade IS NULL OR pass_grade BETWEEN 1 AND 100),
    show_answers      TEXT NOT NULL DEFAULT 'submit' CHECK (show_answers IN ('submit', 'exhausted', 'never')),
    allow_text        INTEGER NOT NULL DEFAULT 1 CHECK (allow_text IN (0, 1)),
    allow_files       INTEGER NOT NULL DEFAULT 1 CHECK (allow_files IN (0, 1)),
    file_types        TEXT NOT NULL DEFAULT '[]',                         -- extensiones permitidas (JSON); [] = todas las admitidas
    questions         TEXT NOT NULL DEFAULT '[]',                         -- JSON; su forma está en site/js/coursework-rules.js
    questions_version INTEGER NOT NULL DEFAULT 1,                         -- cambia solo si cambian las preguntas
    published_at      TEXT,                                               -- la primera vez que se publicó
    created_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
);
CREATE INDEX idx_assignments_course ON assignments(course_id, position);

-- Una fila por intento o por versión entregada. El borrador es una fila más: solo hay uno por persona y tarea.
CREATE TABLE submissions (
    id            TEXT PRIMARY KEY,
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    attempt       INTEGER NOT NULL,
    status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'returned', 'graded')),
    answers       TEXT NOT NULL DEFAULT '{}',
    body          TEXT NOT NULL DEFAULT '',
    questions     TEXT,                        -- copia de las preguntas al entregar: cambiarlas después no altera lo entregado
    marks         TEXT NOT NULL DEFAULT '{}',  -- puntos que puso el equipo en cada pregunta abierta
    points        REAL,
    max_points    REAL,
    grade         INTEGER CHECK (grade IS NULL OR grade BETWEEN 0 AND 100),
    feedback      TEXT NOT NULL DEFAULT '',
    number        TEXT UNIQUE,                 -- el del comprobante
    client_id     TEXT,                        -- lo pone el navegador: repetir un envío no entrega dos veces
    late          INTEGER NOT NULL DEFAULT 0 CHECK (late IN (0, 1)),
    submitted_at  TEXT,
    graded_at     TEXT,
    graded_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    UNIQUE (assignment_id, user_id, attempt),
    CHECK ((status = 'draft') = (submitted_at IS NULL))
);
CREATE UNIQUE INDEX idx_submissions_draft ON submissions(assignment_id, user_id) WHERE status = 'draft';
CREATE UNIQUE INDEX idx_submissions_client ON submissions(user_id, client_id) WHERE client_id IS NOT NULL;
-- La cola del equipo y lo de cada persona.
CREATE INDEX idx_submissions_status ON submissions(status, submitted_at);
CREATE INDEX idx_submissions_user ON submissions(user_id, assignment_id);

-- Archivos de una entrega, en R2 (submissions/<tarea>/<id>.<extensión>). Al corregir una entrega devuelta, la versión nueva
-- empieza con los archivos de la anterior: por eso dos filas pueden tener la misma clave.
CREATE TABLE submission_files (
    id            TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    key           TEXT NOT NULL,
    name          TEXT NOT NULL,
    content_type  TEXT NOT NULL,
    size          INTEGER NOT NULL CHECK (size > 0),
    created_at    TEXT NOT NULL,
    UNIQUE (submission_id, key)
);
CREATE INDEX idx_submission_files_key ON submission_files(key);

-- Archivos de R2 por borrar. Una clave entra aquí sola cuando se borra la última fila que la usa, también si fue porque se borró
-- la cuenta, el curso o la tarea. Y entra antes de subir un archivo (con `held_until`), por si la subida se corta a medias. Se
-- vacía después de cada borrado y, si algo falló, en la tarea diaria (services/CourseWorkService.js → sweepFiles).
CREATE TABLE file_trash (
    key        TEXT PRIMARY KEY,
    held_until TEXT -- no se borra antes de esa hora: se está subiendo
);
CREATE TRIGGER submission_files_trash AFTER DELETE ON submission_files
WHEN NOT EXISTS (SELECT 1 FROM submission_files WHERE key = OLD.key)
BEGIN
    INSERT OR REPLACE INTO file_trash (key, held_until) VALUES (OLD.key, NULL);
END;
