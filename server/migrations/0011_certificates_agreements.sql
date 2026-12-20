-- Certificados con folio (verificables en /certificado.html) y convenios de becas con colegios.

-- Se emite uno por persona y curso al completar todas las clases. Guarda el nombre y el título tal
-- como se emitieron, para que el certificado no cambie si después se edita el curso o la cuenta.
CREATE TABLE certificates (
    id              TEXT PRIMARY KEY,                -- folio, por ejemplo SFS-7K3Q-X9M2
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id       TEXT NOT NULL,
    holder_name     TEXT NOT NULL,
    course_title_es TEXT NOT NULL,
    course_title_en TEXT NOT NULL,
    lessons         INTEGER NOT NULL,
    issued_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    revoked_at      TEXT,
    UNIQUE (user_id, course_id)
);

-- Convenio con un colegio o institución: un código y un número de becas. Cada beca da acceso gratis
-- a un curso (de la lista del convenio, o cualquiera a la venta si la lista está vacía).
CREATE TABLE agreements (
    id          TEXT PRIMARY KEY,
    institution TEXT NOT NULL,
    contact     TEXT,
    code        TEXT NOT NULL UNIQUE,
    courses     TEXT NOT NULL DEFAULT '[]',
    seats       INTEGER NOT NULL CHECK (seats > 0),
    active      INTEGER NOT NULL DEFAULT 1,
    expires_at  TEXT,
    notes       TEXT,
    created_by  TEXT REFERENCES users(id),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Quién usó cada beca y en qué curso (una por persona en cada convenio).
CREATE TABLE agreement_redemptions (
    agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id    TEXT NOT NULL,
    redeemed_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (agreement_id, user_id)
);
CREATE INDEX idx_redemptions_user ON agreement_redemptions(user_id);
