-- Seguimiento de instituciones interesadas: en qué etapa va cada una, quién la atiende y qué sigue.
CREATE TABLE prospects (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    contact     TEXT NOT NULL DEFAULT '',
    email       TEXT NOT NULL DEFAULT '',
    people      INTEGER,
    stage       TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'contacted', 'call', 'proposal', 'won', 'lost')),
    owner_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    next_step   TEXT NOT NULL DEFAULT '',
    next_on     TEXT,
    note        TEXT NOT NULL DEFAULT '',
    feedback_id TEXT UNIQUE REFERENCES feedback(id) ON DELETE SET NULL,   -- el mensaje de «Organizaciones» del que salió
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
-- Metas de ingresos de cada mes, en centavos de dólar. Las escribe la administración; sin meta, la cifra se muestra sola.
CREATE TABLE income_goals (
    month         TEXT PRIMARY KEY,
    courses_cents INTEGER,
    paths_cents   INTEGER,
    total_cents   INTEGER,
    updated_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at    TEXT NOT NULL
);
