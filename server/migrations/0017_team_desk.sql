-- Trabajo en equipo entre administración y colaboradores: tareas, notas con autor y fecha, y lo que se pasa a la
-- administración con su motivo y su respuesta. Solo agrega. Nada de esto sale hacia el campus.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».

-- Tareas. Sin responsable (o si su cuenta se borró), son de cualquiera del equipo. El enlace es libre: si se borra el curso o
-- la conversación, la tarea sigue y el panel dice que ya no existe.
CREATE TABLE team_tasks (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    detail      TEXT NOT NULL DEFAULT '',
    due_on      TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), -- día de Costa Rica
    assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
    link_type   TEXT CHECK (link_type IN ('course', 'post', 'feedback', 'chat')),
    link_id     TEXT,
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    done_at     TEXT,
    done_by     TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_team_tasks_open ON team_tasks(done_at, due_on);
CREATE INDEX idx_team_tasks_link ON team_tasks(link_type, link_id);

-- Notas del equipo sobre un mensaje, una conversación, un curso o un artículo (una sola de las cuatro). Se borran con él.
CREATE TABLE team_notes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    feedback_id TEXT REFERENCES feedback(id) ON DELETE CASCADE,
    chat_id     TEXT REFERENCES chats(id) ON DELETE CASCADE,
    course_id   TEXT REFERENCES courses(id) ON DELETE CASCADE,
    post_id     TEXT REFERENCES posts(id) ON DELETE CASCADE,
    body        TEXT NOT NULL,
    author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL,
    CHECK ((feedback_id IS NOT NULL) + (chat_id IS NOT NULL) + (course_id IS NOT NULL) + (post_id IS NOT NULL) = 1)
);
CREATE INDEX idx_team_notes_feedback ON team_notes(feedback_id) WHERE feedback_id IS NOT NULL;
CREATE INDEX idx_team_notes_chat ON team_notes(chat_id) WHERE chat_id IS NOT NULL;
CREATE INDEX idx_team_notes_course ON team_notes(course_id) WHERE course_id IS NOT NULL;
CREATE INDEX idx_team_notes_post ON team_notes(post_id) WHERE post_id IS NOT NULL;

-- Lo que alguien del equipo pasa a la administración: por qué, y qué le contestaron. Sin answered_at, todavía espera.
CREATE TABLE team_handoffs (
    id          TEXT PRIMARY KEY,
    feedback_id TEXT REFERENCES feedback(id) ON DELETE CASCADE,
    chat_id     TEXT REFERENCES chats(id) ON DELETE CASCADE,
    reason      TEXT CHECK (reason IN ('payment', 'price', 'personal', 'other')), -- vacío: se pasó antes de que se preguntara
    note        TEXT NOT NULL DEFAULT '',
    from_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL,
    answer      TEXT NOT NULL DEFAULT '',
    answered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    answered_at TEXT,
    seen_at     TEXT, -- cuándo vio la respuesta quien lo pasó
    CHECK ((feedback_id IS NOT NULL) + (chat_id IS NOT NULL) = 1)
);
-- Una conversación o un mensaje no puede estar pasado dos veces a la vez.
CREATE UNIQUE INDEX idx_team_handoffs_feedback ON team_handoffs(feedback_id) WHERE answered_at IS NULL AND feedback_id IS NOT NULL;
CREATE UNIQUE INDEX idx_team_handoffs_chat ON team_handoffs(chat_id) WHERE answered_at IS NULL AND chat_id IS NOT NULL;
CREATE INDEX idx_team_handoffs_from ON team_handoffs(from_id, answered_at);

-- Conversación que alguien del equipo le pasó a la administración, como ya se hace con los mensajes (feedback.escalated_at).
ALTER TABLE chats ADD COLUMN escalated_at TEXT;

-- Los mensajes que ya estaban pasados conservan su fecha y, si el registro lo sabe, quién los pasó.
INSERT INTO team_handoffs (id, feedback_id, from_id, created_at)
SELECT lower(hex(randomblob(16))), f.id, (SELECT u.id FROM audit_log a JOIN users u ON u.id = a.user_id WHERE a.action = 'feedback.escalate' AND a.target = f.id ORDER BY a.id DESC LIMIT 1), f.escalated_at
FROM feedback f WHERE f.escalated_at IS NOT NULL AND f.status <> 'resolved';
