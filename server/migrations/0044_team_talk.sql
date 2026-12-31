-- El chat de cada persona del equipo con quienes dirigen y la lluvia de ideas: lo que publica quien dirige y los comentarios del equipo.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE organization_messages (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- la persona del equipo de quien es la conversación
    author_id       TEXT REFERENCES users(id) ON DELETE SET NULL,          -- quien escribió: esa persona o alguien que dirige
    from_director   INTEGER NOT NULL CHECK (from_director IN (0, 1)),
    body            TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX idx_organization_messages ON organization_messages(organization_id, user_id, created_at);

CREATE TABLE organization_ideas (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    body            TEXT NOT NULL DEFAULT '',
    closed          INTEGER NOT NULL DEFAULT 0 CHECK (closed IN (0, 1)),   -- cerrada: se lee, pero ya no se comenta
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    updated_at      TEXT
);
CREATE INDEX idx_organization_ideas ON organization_ideas(organization_id, created_at);
CREATE TABLE organization_idea_comments (
    id         TEXT PRIMARY KEY,
    idea_id    TEXT NOT NULL REFERENCES organization_ideas(id) ON DELETE CASCADE,
    author_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT
);
CREATE INDEX idx_organization_idea_comments ON organization_idea_comments(idea_id, created_at);

-- Hasta cuándo leyó cada quien. `place`: 'ideas' o la persona de quien es la conversación.
CREATE TABLE organization_talk_reads (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    place           TEXT NOT NULL,
    read_at         TEXT NOT NULL,
    PRIMARY KEY (organization_id, user_id, place)
) WITHOUT ROWID;
