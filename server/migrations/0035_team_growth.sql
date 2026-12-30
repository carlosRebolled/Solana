-- El equipo de una organización por puestos, sedes y temporadas; consultas con categoría y archivo; pilotos y medidas del servicio.

-- Consultas: de qué son, y un archivo en cada mensaje.
ALTER TABLE organization_cases ADD COLUMN category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('platform', 'courses', 'program', 'other'));
ALTER TABLE organization_case_messages ADD COLUMN file_key TEXT;
ALTER TABLE organization_case_messages ADD COLUMN file_name TEXT;
ALTER TABLE organization_case_messages ADD COLUMN file_type TEXT;
ALTER TABLE organization_case_messages ADD COLUMN file_size INTEGER;

-- Puestos: qué cursos lleva cada uno y cada cuántos meses se repasan (vacío: no se repasan).
CREATE TABLE organization_positions (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name            TEXT NOT NULL COLLATE NOCASE,
    refresh_months  INTEGER CHECK (refresh_months IS NULL OR refresh_months BETWEEN 1 AND 60),
    created_at      TEXT NOT NULL,
    UNIQUE (organization_id, name)
);
CREATE TABLE organization_position_courses (
    position_id TEXT NOT NULL REFERENCES organization_positions(id) ON DELETE CASCADE,
    course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    who         TEXT NOT NULL DEFAULT 'all' CHECK (who IN ('all', 'new', 'returning')), -- personal nuevo o que regresa
    PRIMARY KEY (position_id, course_id)
) WITHOUT ROWID;

-- Sedes o departamentos.
CREATE TABLE organization_sites (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name            TEXT NOT NULL COLLATE NOCASE,
    created_at      TEXT NOT NULL,
    UNIQUE (organization_id, name)
);
ALTER TABLE organization_members ADD COLUMN position_id TEXT REFERENCES organization_positions(id) ON DELETE SET NULL;
ALTER TABLE organization_members ADD COLUMN site_id TEXT REFERENCES organization_sites(id) ON DELETE SET NULL;
ALTER TABLE organization_members ADD COLUMN ends_on TEXT CHECK (ends_on IS NULL OR ends_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'); -- último día en el equipo

ALTER TABLE organization_members ADD COLUMN returned INTEGER NOT NULL DEFAULT 0 CHECK (returned IN (0, 1)); -- volvió al equipo, o ya estaba la temporada anterior

ALTER TABLE organizations ADD COLUMN auto_remind INTEGER NOT NULL DEFAULT 1 CHECK (auto_remind IN (0, 1)); -- recordatorios automáticos en el campus
ALTER TABLE organizations ADD COLUMN course_quota INTEGER CHECK (course_quota IS NULL OR course_quota > 0);  -- cursos por persona y trimestre; vacío: no se cuentan
ALTER TABLE organizations ADD COLUMN monthly_cents INTEGER CHECK (monthly_cents IS NULL OR monthly_cents >= 0); -- lo acordado al mes; solo lo ve Solara

-- El plan de formación del año, por trimestre (2027-1).
CREATE TABLE organization_goals (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    quarter         TEXT NOT NULL CHECK (quarter GLOB '[0-9][0-9][0-9][0-9]-[1-4]'),
    title           TEXT NOT NULL,
    done_at         TEXT,
    created_at      TEXT NOT NULL
);
CREATE INDEX idx_organization_goals ON organization_goals(organization_id, quarter);

-- Manuales del campamento: un enlace, el curso con el que va y quién lo leyó.
CREATE TABLE organization_manuals (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    url             TEXT NOT NULL,
    course_id       TEXT REFERENCES courses(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL
);
CREATE TABLE organization_manual_reads (
    manual_id TEXT NOT NULL REFERENCES organization_manuals(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at   TEXT NOT NULL,
    PRIMARY KEY (manual_id, user_id)
) WITHOUT ROWID;

-- El piloto: qué pasos ya se hicieron y lo que respondió quien dirige al empezar y al terminar.
CREATE TABLE organization_steps (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    step            TEXT NOT NULL,
    done_at         TEXT NOT NULL,
    done_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
    PRIMARY KEY (organization_id, step)
) WITHOUT ROWID;
CREATE TABLE organization_surveys (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    moment          TEXT NOT NULL CHECK (moment IN ('start', 'end')),
    hours           INTEGER NOT NULL CHECK (hours >= 0),            -- horas al mes coordinando la formación
    reports         INTEGER CHECK (reports BETWEEN 1 AND 5),        -- utilidad de los reportes; solo al terminar
    satisfaction    INTEGER CHECK (satisfaction BETWEEN 1 AND 5),
    renew           TEXT CHECK (renew IN ('yes', 'maybe', 'no')),
    comment         TEXT NOT NULL DEFAULT '',
    answered_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    answered_at     TEXT NOT NULL,
    PRIMARY KEY (organization_id, moment)
) WITHOUT ROWID;

-- Lo que pasó con cada cliente: empezó, pasó del piloto a un plan, renovó o se fue. De aquí salen las medidas del negocio.
CREATE TABLE organization_events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    kind            TEXT NOT NULL CHECK (kind IN ('started', 'converted', 'renewed', 'ended')),
    plan            TEXT NOT NULL,
    at              TEXT NOT NULL
);
CREATE INDEX idx_organization_events ON organization_events(at);
INSERT INTO organization_events (organization_id, kind, plan, at) SELECT id, 'started', plan, created_at FROM organizations;

-- Pagos recibidos de una organización, por PayPal o por fuera. Uno mal anotado se anula, no se borra: su recibo pudo salir.
CREATE TABLE organization_payments (
    id              TEXT PRIMARY KEY,                -- número de recibo
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    plan            TEXT NOT NULL,
    seats           INTEGER NOT NULL,
    amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
    method          TEXT NOT NULL CHECK (method IN ('paypal', 'transfer', 'other')),
    reference       TEXT NOT NULL DEFAULT '',
    paid_on         TEXT NOT NULL,
    period_from     TEXT NOT NULL,
    period_to       TEXT NOT NULL CHECK (period_to >= period_from),
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    voided_at       TEXT
);
CREATE INDEX idx_organization_payments ON organization_payments(organization_id, paid_on);

-- La suscripción de una organización en PayPal, y el plan de PayPal que corresponde a cada plan y período (se crea la primera vez).
CREATE TABLE paypal_plans (
    environment TEXT NOT NULL,          -- sandbox | live
    plan        TEXT NOT NULL,
    every       TEXT NOT NULL CHECK (every IN ('quarter', 'year')),
    cents       INTEGER NOT NULL,
    paypal_id   TEXT NOT NULL,
    PRIMARY KEY (environment, plan, every, cents)
) WITHOUT ROWID;
CREATE TABLE organization_subscriptions (
    id              TEXT PRIMARY KEY,   -- el de PayPal
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    plan            TEXT NOT NULL,
    every           TEXT NOT NULL CHECK (every IN ('quarter', 'year')),
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'failed', 'cancelled')),
    next_on         TEXT,               -- próximo cobro; al cancelar, hasta cuándo está pagado
    failed_at       TEXT,               -- primer cobro que no pasó
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX idx_organization_subscriptions ON organization_subscriptions(organization_id, created_at);
CREATE UNIQUE INDEX idx_organization_payments_paypal ON organization_payments(reference) WHERE method = 'paypal' AND reference <> '';
