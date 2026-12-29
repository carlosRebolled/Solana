-- Organizaciones (campamentos): su plan y sus asientos, su equipo y las invitaciones. Solo agrega.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE organizations (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    contact     TEXT,
    plan        TEXT NOT NULL CHECK (plan IN ('pilot', 'essential', 'professional', 'institutional', 'enterprise')),
    seats       INTEGER NOT NULL CHECK (seats > 0),
    active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    ends_at     TEXT,                      -- vacío: sin fecha de fin
    notes       TEXT,                      -- solo las ve la administración de Solara
    join_code   TEXT NOT NULL UNIQUE,      -- el enlace para compartir con el equipo; se puede cambiar por otro
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL
);

-- El equipo. Al salir, la fila queda con `left_at`: la organización conserva su historial y el asiento se libera.
CREATE TABLE organization_members (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('director', 'staff')),
    seat            INTEGER NOT NULL DEFAULT 1 CHECK (seat IN (0, 1)), -- toma cursos; un director puede no gastar asiento
    joined_at       TEXT NOT NULL,
    left_at         TEXT,
    removed_by      TEXT REFERENCES users(id) ON DELETE SET NULL,      -- si lo sacó un director, no vuelve con el enlace compartido
    PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX idx_organization_members_user ON organization_members(user_id);

-- Invitaciones por correo: sirven una sola vez. Del enlace se guarda solo la huella.
CREATE TABLE organization_invitations (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email           TEXT NOT NULL COLLATE NOCASE,
    role            TEXT NOT NULL CHECK (role IN ('director', 'staff')),
    token_hash      TEXT NOT NULL UNIQUE,
    invited_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    expires_at      TEXT NOT NULL,
    accepted_at     TEXT,
    accepted_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (organization_id, email)
);
