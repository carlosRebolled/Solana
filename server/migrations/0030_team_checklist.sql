-- La lista de preparación de un equipo: lo que hay que tener listo antes de la temporada y quién ya lo marcó.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE organization_tasks (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    due_on          TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    team_group      TEXT,                  -- vacío: para todo el equipo
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX idx_organization_tasks ON organization_tasks(organization_id, created_at);
CREATE TABLE organization_task_marks (
    task_id TEXT NOT NULL REFERENCES organization_tasks(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    done_at TEXT NOT NULL,
    PRIMARY KEY (task_id, user_id)
) WITHOUT ROWID;
