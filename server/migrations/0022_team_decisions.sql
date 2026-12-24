-- Boletín del blog, correos automáticos, notas sobre una persona, archivos del chat, borradores de clases y ejercicio de cuaderno.
-- Solo agrega, menos el último cambio: los quizzes que mostraban las respuestas al entregar pasan a mostrarlas al terminar los intentos.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».

-- Quien se suscribe al boletín. `status` = 'left' cuando se da de baja: se conserva la fila para no volver a escribirle.
CREATE TABLE subscribers (
    id          TEXT PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name        TEXT NOT NULL,
    country     TEXT NOT NULL DEFAULT '',
    profession  TEXT NOT NULL DEFAULT '',
    interest    TEXT NOT NULL DEFAULT '',
    language    TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('es', 'en')),
    source      TEXT NOT NULL DEFAULT 'blog' CHECK (source IN ('blog', 'syllabus')),
    status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left')),
    consent_at  TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_subscribers_created ON subscribers(created_at);

-- Quien pidió el programa de un curso en PDF.
CREATE TABLE syllabus_requests (
    id          TEXT PRIMARY KEY,
    course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL COLLATE NOCASE,
    language    TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('es', 'en')),
    marketing   INTEGER NOT NULL DEFAULT 0 CHECK (marketing IN (0, 1)),
    created_at  TEXT NOT NULL,
    UNIQUE (course_id, email)
);

-- Avisos del campus que además salieron por correo, uno por persona. Se anota antes de enviar: nadie recibe dos veces el mismo.
CREATE TABLE notice_mails (
    notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TEXT NOT NULL,
    PRIMARY KEY (notification_id, user_id)
);

-- Notas internas sobre una persona: las lee el equipo, nunca la persona.
CREATE TABLE person_notes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body        TEXT NOT NULL,
    author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL
);
CREATE INDEX idx_person_notes_user ON person_notes(user_id, id);

-- Archivo de un mensaje del chat, en R2 (chat/<chat>/<id>.<extensión>).
CREATE TABLE chat_files (
    id           TEXT PRIMARY KEY,
    message_id   INTEGER NOT NULL UNIQUE REFERENCES chat_messages(id) ON DELETE CASCADE,
    chat_id      TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size         INTEGER NOT NULL,
    storage_key  TEXT NOT NULL UNIQUE,
    created_at   TEXT NOT NULL
);

-- Una clase en borrador la ve solo el equipo. Las que ya existían siguen publicadas.
ALTER TABLE lessons ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft'));
-- Ejercicio para el cuaderno de campo con el que termina cada clase.
ALTER TABLE lessons ADD COLUMN exercise_es TEXT NOT NULL DEFAULT '';
ALTER TABLE lessons ADD COLUMN exercise_en TEXT NOT NULL DEFAULT '';

-- Las respuestas correctas salen solo al final. Sin límite de intentos no hay final: no se muestran.
UPDATE assignments SET show_answers = CASE WHEN attempts IS NULL THEN 'never' ELSE 'exhausted' END WHERE kind = 'quiz' AND show_answers = 'submit';

-- Seis temas en el blog (antes tres). Se cambia la columna, no la tabla: borrar la tabla borraría también las notas del equipo.
ALTER TABLE posts ADD COLUMN new_topic TEXT NOT NULL DEFAULT 'educacion' CHECK (new_topic IN ('campo', 'biodiversidad', 'educacion', 'habilidades', 'liderazgo', 'campamentos'));
UPDATE posts SET new_topic = topic;
ALTER TABLE posts DROP COLUMN topic;
ALTER TABLE posts RENAME COLUMN new_topic TO topic;
UPDATE posts SET topic = 'habilidades' WHERE id = 'salida-de-campo-segura' AND topic = 'campo';

-- Los avisos del equipo salen a nombre de quien los envía, también si su cuenta ya no existe cuando salen.
ALTER TABLE notifications ADD COLUMN sender_name TEXT;
ALTER TABLE scheduled_notices ADD COLUMN sender_name TEXT;
UPDATE notifications SET sender_name = (SELECT full_name FROM users WHERE id = created_by) WHERE kind IN ('notice', 'news');
UPDATE scheduled_notices SET sender_name = (SELECT full_name FROM users WHERE id = created_by);

-- Los archivos del chat se borran de R2 igual que los de las entregas (ver file_trash en 0020).
CREATE TRIGGER chat_files_trash AFTER DELETE ON chat_files
BEGIN
    INSERT OR REPLACE INTO file_trash (key, held_until) VALUES (OLD.storage_key, NULL);
END;
