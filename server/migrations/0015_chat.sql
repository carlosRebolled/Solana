-- Chat del campus con el equipo, respuestas guardadas y mensajes que un colaborador le pasa a la administración. Solo agrega.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».

-- Chat del campus: una conversación por estudiante, que atiende cualquiera del equipo.
CREATE TABLE chats (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    assigned_to       TEXT REFERENCES users(id) ON DELETE SET NULL,
    last_message_id   INTEGER NOT NULL DEFAULT 0,
    last_from_team    INTEGER NOT NULL DEFAULT 0 CHECK (last_from_team IN (0, 1)),
    last_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    student_read_id   INTEGER NOT NULL DEFAULT 0, -- último mensaje que vio cada lado
    team_read_id      INTEGER NOT NULL DEFAULT 0,
    student_seen_at   TEXT, -- última vez con el chat abierto
    student_typing_at TEXT,
    team_typing_at    TEXT,
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_chats_status ON chats(status, last_at);

CREATE TABLE chat_messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id     TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    from_team   INTEGER NOT NULL DEFAULT 0 CHECK (from_team IN (0, 1)),
    user_id     TEXT REFERENCES users(id) ON DELETE SET NULL, -- quién lo escribió
    body        TEXT NOT NULL,
    context     TEXT NOT NULL DEFAULT '', -- de qué se pregunta: «course:id», «lesson:id:2», «order:id» o «feedback:id»
    client_id   TEXT NOT NULL, -- lo pone el navegador: reintentar un envío no repite el mensaje
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (chat_id, client_id)
);
CREATE INDEX idx_chat_messages_chat ON chat_messages(chat_id, id);

-- Quién del equipo tiene el panel abierto y disponible: con eso el campus dice si hay alguien conectado.
CREATE TABLE chat_presence (
    user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    seen_at     TEXT NOT NULL
);

-- Respuestas guardadas del equipo. Tabla propia y no un ajuste: los ajustes son públicos.
CREATE TABLE reply_templates (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    language    TEXT NOT NULL DEFAULT 'es' CHECK (language IN ('es', 'en')),
    body        TEXT NOT NULL,
    updated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Mensaje que un colaborador le pasó a la administración.
ALTER TABLE feedback ADD COLUMN escalated_at TEXT;

-- Los últimos cambios de una persona del equipo, sin recorrer todo el registro.
CREATE INDEX idx_audit_user ON audit_log(user_id, id);
