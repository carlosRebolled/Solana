-- Correos que el equipo escribe desde el panel («Correos», responder un mensaje o avisar a un interesado).
-- A diferencia de mail_log, guarda a quién y qué se escribió, para que el equipo sepa qué se contestó.
-- Al borrar un mensaje se borran sus respuestas.
CREATE TABLE sent_mails (
    id          TEXT PRIMARY KEY,
    user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    feedback_id TEXT REFERENCES feedback(id) ON DELETE CASCADE,
    to_email    TEXT NOT NULL,
    to_name     TEXT,
    subject     TEXT NOT NULL,
    body        TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_sent_mails_created ON sent_mails(created_at);
CREATE INDEX idx_sent_mails_feedback ON sent_mails(feedback_id);
