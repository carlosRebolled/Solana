-- Llamadas del campus con el equipo: el horario en que se atiende y lo que pide cada estudiante. Solo agrega.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».

-- El horario, en una sola fila. Tabla propia y no un ajuste: los ajustes son públicos y aquí va el enlace de la sala. Su forma
-- está en site/js/call-rules.js → NO_HOURS. Sin fila, el equipo todavía no lo publica.
CREATE TABLE call_hours (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    data       TEXT NOT NULL,
    updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL
);

-- Las horas van en UTC con milisegundos («2027-01-05T15:00:00.000Z»): se comparan como texto.
CREATE TABLE calls (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('requested', 'proposed', 'confirmed', 'done', 'missed', 'cancelled')),
    active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)), -- 0: terminó, se canceló o su hora pasó y se pidió otra
    starts_at    TEXT,                       -- vacío mientras solo hay fechas propuestas
    ends_at      TEXT,
    duration     INTEGER NOT NULL CHECK (duration BETWEEN 15 AND 60),
    options      TEXT NOT NULL DEFAULT '[]', -- hasta tres fechas (JSON): las propone quien estudia (requested) o el equipo (proposed)
    expires_at   TEXT NOT NULL,              -- cuándo pasa la última hora posible
    topic        TEXT NOT NULL CHECK (topic IN ('course', 'payments', 'certificate', 'account', 'other')),
    channel      TEXT NOT NULL CHECK (channel IN ('video', 'phone')),
    phone        TEXT,                       -- solo si es por teléfono
    note         TEXT NOT NULL DEFAULT '',
    timezone     TEXT,                       -- zona del dispositivo («America/New_York»), para escribirle su hora
    link         TEXT NOT NULL DEFAULT '' CHECK (link = '' OR link LIKE 'https://%'),
    message      TEXT NOT NULL DEFAULT '',   -- del equipo, al confirmar o proponer
    assigned_to  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by   TEXT REFERENCES users(id) ON DELETE SET NULL, -- quién del equipo la propuso; vacío si la pidió quien estudia
    cancelled_by TEXT CHECK (cancelled_by IN ('student', 'team')),
    reason       TEXT NOT NULL DEFAULT '',
    previous_at  TEXT,                       -- la hora que tenía antes de cambiarla
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    confirmed_at TEXT,
    closed_at    TEXT,
    CHECK ((starts_at IS NULL) = (ends_at IS NULL)),
    CHECK (status <> 'confirmed' OR starts_at IS NOT NULL)
);
-- Una llamada activa por estudiante, aunque se pidan dos a la vez.
CREATE UNIQUE INDEX idx_calls_active ON calls(user_id) WHERE active = 1;
-- Qué horas están ocupadas, y la lista del panel.
CREATE INDEX idx_calls_busy ON calls(starts_at, ends_at) WHERE active = 1;
CREATE INDEX idx_calls_user ON calls(user_id, created_at);
