-- Asesoría: las consultas de quien dirige una organización y los trabajos a la medida que Solara le propone.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organizations ADD COLUMN support_minutes INTEGER;  -- minutos de consulta al mes; vacío: sin medidor
CREATE TABLE organization_cases (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    state           TEXT NOT NULL DEFAULT 'question' CHECK (state IN ('question', 'proposed', 'accepted', 'done')),
    waiting         INTEGER NOT NULL DEFAULT 1 CHECK (waiting IN (0, 1)),  -- 1: le toca responder a Solara
    due_on          TEXT,                  -- el plazo de la que se atiende; vacío: espera su turno
    accepted_at     TEXT,                  -- cuándo se confirmó como trabajo a la medida
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);
CREATE INDEX idx_organization_cases ON organization_cases(organization_id, updated_at);
CREATE TABLE organization_case_messages (
    id          TEXT PRIMARY KEY,
    case_id     TEXT NOT NULL REFERENCES organization_cases(id) ON DELETE CASCADE,
    author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
    from_solara INTEGER NOT NULL CHECK (from_solara IN (0, 1)),
    body        TEXT NOT NULL,
    minutes     INTEGER NOT NULL DEFAULT 0 CHECK (minutes >= 0),  -- lo que tomó responder; solo lo ve Solara
    created_at  TEXT NOT NULL
);
CREATE INDEX idx_organization_case_messages ON organization_case_messages(case_id, created_at);
