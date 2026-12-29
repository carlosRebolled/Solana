-- Envíos del boletín: lo que escribe el equipo y el aviso automático de cada artículo nuevo. Solo agrega.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE newsletter_issues (
    id          TEXT PRIMARY KEY,
    form_key    TEXT NOT NULL UNIQUE,      -- la pone el formulario (un doble clic no lo envía dos veces) o «post:<artículo>»
    kind        TEXT NOT NULL CHECK (kind IN ('message', 'post')),
    post_id     TEXT REFERENCES posts(id) ON DELETE SET NULL,
    topic       TEXT NOT NULL DEFAULT '',  -- solo a quien le interesa ese tema; vacío: a todos
    subject_es  TEXT NOT NULL,
    subject_en  TEXT NOT NULL,
    body_es     TEXT NOT NULL,
    body_en     TEXT NOT NULL,
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL,
    canceled_at TEXT
);
CREATE INDEX idx_newsletter_issues_created ON newsletter_issues(created_at);

-- A quién ya le salió. Se anota antes de enviar: nadie recibe dos veces lo mismo. Lo que falla se intenta hasta tres veces.
CREATE TABLE newsletter_sends (
    issue_id      TEXT NOT NULL REFERENCES newsletter_issues(id) ON DELETE CASCADE,
    subscriber_id TEXT NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
    ok            INTEGER NOT NULL DEFAULT 1 CHECK (ok IN (0, 1)),
    tries         INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    PRIMARY KEY (issue_id, subscriber_id)
);
CREATE INDEX idx_newsletter_sends_subscriber ON newsletter_sends(subscriber_id);
