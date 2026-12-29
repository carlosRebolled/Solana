-- La vida del equipo de una organización: inicio de temporada, grupos, avisos con «Enterado» y el registro de lo que cada persona hizo.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organizations ADD COLUMN season_on TEXT CHECK (season_on IS NULL OR season_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
ALTER TABLE organization_members ADD COLUMN team_group TEXT; -- cabaña, cocina…; vacío: sin grupo

CREATE TABLE organization_notes (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    body            TEXT NOT NULL DEFAULT '',
    team_group      TEXT,                  -- vacío: para todo el equipo
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX idx_organization_notes ON organization_notes(organization_id, created_at);
CREATE TABLE organization_note_reads (
    note_id TEXT NOT NULL REFERENCES organization_notes(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at TEXT NOT NULL,
    PRIMARY KEY (note_id, user_id)
) WITHOUT ROWID;

-- Cómo iba una persona en un curso al dejar de tenerlo asignado (salió del equipo o se lo quitaron). La organización conserva esa foto;
-- lo que la persona haga después es suyo y no aparece aquí. Se borra con su cuenta.
CREATE TABLE organization_records (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id       TEXT NOT NULL,
    title_es        TEXT NOT NULL,
    title_en        TEXT NOT NULL,
    done            INTEGER NOT NULL,
    lessons         INTEGER NOT NULL,
    state           TEXT NOT NULL CHECK (state IN ('new', 'started', 'finished')),
    grade           INTEGER,
    folio           TEXT,
    finished_at     TEXT,
    closed_at       TEXT NOT NULL,
    PRIMARY KEY (organization_id, user_id, course_id)
);
