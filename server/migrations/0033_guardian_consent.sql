-- Personal de 16 y 17 años: el permiso firmado de su madre, padre o tutor. Solo agrega.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».

-- El día en que cumple 18, solo en las cuentas de menores. Vacío: confirmó ser mayor de edad o todavía no dijo su edad.
ALTER TABLE users ADD COLUMN adult_on TEXT CHECK (adult_on IS NULL OR adult_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
-- Si la organización recibe a personas de 16 y 17 años. Apagado hasta que Solara lo active en el panel.
ALTER TABLE organizations ADD COLUMN minors INTEGER NOT NULL DEFAULT 0 CHECK (minors IN (0, 1));
-- 1: ocupa su asiento, pero espera el permiso y no recibe cursos ni avisos.
ALTER TABLE organization_members ADD COLUMN waiting INTEGER NOT NULL DEFAULT 0 CHECK (waiting IN (0, 1));

-- Cada permiso que se pidió. Uno que ya se firmó o se rechazó no se borra ni se cambia: al pedirlo otra vez se crea otro.
CREATE TABLE organization_consents (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    state           TEXT NOT NULL DEFAULT 'sent' CHECK (state IN ('sent', 'signed', 'approved', 'rejected', 'declined', 'revoked', 'canceled')),
    guardian_name   TEXT NOT NULL,
    guardian_email  TEXT NOT NULL COLLATE NOCASE,
    language        TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('es', 'en')),
    token           TEXT,                      -- para que Solara copie el enlace si el correo no salió; se borra al firmar
    token_hash      TEXT NOT NULL UNIQUE,      -- el mismo enlace sirve después para ver el permiso y retirarlo
    mailed          INTEGER NOT NULL DEFAULT 0 CHECK (mailed IN (0, 1)),
    created_at      TEXT NOT NULL,
    sent_at         TEXT NOT NULL,
    expires_at      TEXT NOT NULL,             -- hasta cuándo se puede firmar
    signed_at       TEXT,
    signed_name     TEXT,
    relation        TEXT CHECK (relation IS NULL OR relation IN ('mother', 'father', 'guardian')),
    text_version    TEXT,
    document        TEXT,                      -- lo que firmó, tal como lo leyó
    reviewed_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at     TEXT,
    reason          TEXT,                      -- por qué Solara no lo aprobó o lo retiró
    ended_at        TEXT                       -- cuándo se negó o se retiró
);
CREATE INDEX idx_organization_consents_member ON organization_consents(organization_id, user_id, created_at);
CREATE INDEX idx_organization_consents_user ON organization_consents(user_id, state);
