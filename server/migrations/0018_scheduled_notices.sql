-- Avisos para una parte del curso (quien no ha empezado, quien se detuvo…) y avisos que salen en una fecha. Solo agrega, y vale igual en una
-- base que ya tiene las migraciones 0019 a 0021. Para revertirla, ver server/README.md → «Respaldo y reversión».

-- A qué parte del curso le llegó. Las claves están en site/js/schedule-rules.js → SEGMENTS.
ALTER TABLE notifications ADD COLUMN segment TEXT CHECK (segment IS NULL OR segment IN ('not_started', 'active', 'stalled', 'finished'));
ALTER TABLE notifications ADD COLUMN idle_days INTEGER;  -- «hace 14 días»: solo con active y stalled
-- Un recordatorio por persona y curso cada semana: así se sabe a quién ya se le recordó.
CREATE INDEX idx_notifications_reminders ON notifications(course_id, created_at) WHERE segment IS NOT NULL;

-- Los que esperan su hora. Salen en la primera consulta después de `send_at` (ScheduledNoticeService), y entonces se cuenta a quién les llega.
CREATE TABLE scheduled_notices (
    id              TEXT PRIMARY KEY,
    form_key        TEXT NOT NULL UNIQUE,      -- la pone el formulario: un doble clic no lo programa dos veces
    kind            TEXT NOT NULL CHECK (kind IN ('notice', 'news')),
    audience        TEXT NOT NULL CHECK (audience IN ('all', 'course', 'user')),
    user_id         TEXT REFERENCES users(id) ON DELETE CASCADE,
    course_id       TEXT REFERENCES courses(id) ON DELETE CASCADE,
    segment         TEXT CHECK (segment IS NULL OR segment IN ('not_started', 'active', 'stalled', 'finished')),
    idle_days       INTEGER,
    title_es        TEXT NOT NULL,
    title_en        TEXT NOT NULL,
    body_es         TEXT NOT NULL DEFAULT '',
    body_en         TEXT NOT NULL DEFAULT '',
    link            TEXT CHECK (link IS NULL OR link GLOB './[a-z]*.html*'),
    event_on        TEXT,
    event_time      TEXT,
    send_at         TEXT NOT NULL,             -- UTC con milisegundos («2027-01-05T14:00:00.000Z»): se compara como texto
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    sent_at         TEXT,
    notification_id TEXT REFERENCES notifications(id) ON DELETE SET NULL, -- vacío si, al salir, no había a quién
    canceled_at     TEXT,
    canceled_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    CHECK ((audience = 'user') = (user_id IS NOT NULL))
);
-- Lo que falta por salir: se consulta cada vez que alguien abre su campana.
CREATE INDEX idx_scheduled_notices_due ON scheduled_notices(send_at) WHERE sent_at IS NULL AND canceled_at IS NULL;
