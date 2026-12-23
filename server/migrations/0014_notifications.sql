-- Bandeja de notificaciones del campus. Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
--
-- El texto se guarda una sola vez, en los dos idiomas, y cada persona a la que le llega tiene su propia fila: así quien
-- se registra después no recibe avisos viejos y se sabe a cuántas personas les llegó y cuántas la leyeron.
CREATE TABLE notifications (
    id           TEXT PRIMARY KEY,          -- empieza por la fecha (lib/crypto.js → timedId): ordenar por id es ordenar por llegada
    event_key    TEXT NOT NULL UNIQUE,      -- hecho que la creó («purchase:<pedido>»): el mismo hecho nunca avisa dos veces
    kind         TEXT NOT NULL,             -- lista en src/models/Notification.js
    audience     TEXT NOT NULL CHECK (audience IN ('all', 'course', 'leads', 'user')),
    user_id      TEXT REFERENCES users(id) ON DELETE CASCADE,       -- solo si es para una persona: se borra con su cuenta
    course_id    TEXT REFERENCES courses(id) ON DELETE SET NULL,
    feedback_id  TEXT REFERENCES feedback(id) ON DELETE SET NULL,   -- mensaje de «Escríbenos» que responde
    title_es     TEXT NOT NULL,
    title_en     TEXT NOT NULL,
    body_es      TEXT NOT NULL DEFAULT '',
    body_en      TEXT NOT NULL DEFAULT '',
    link         TEXT CHECK (link IS NULL OR link GLOB './[a-z]*.html*'),
    event_on     TEXT CHECK (event_on IS NULL OR event_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),  -- día que sale en el calendario del campus
    event_time   TEXT CHECK (event_time IS NULL OR event_time GLOB '[0-2][0-9]:[0-5][0-9]'),                   -- hora de Costa Rica
    created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,      -- quién del equipo la envió; vacío en los avisos automáticos
    created_at   TEXT NOT NULL,
    withdrawn_at TEXT,
    withdrawn_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    CHECK ((audience = 'user') = (user_id IS NOT NULL))
);
CREATE INDEX idx_notifications_feedback ON notifications(feedback_id) WHERE feedback_id IS NOT NULL;
-- Historial del panel: sin esto, contar los envíos del equipo leería también cada aviso automático. La lista debe ser igual
-- a TEAM_KINDS (src/models/Notification.js); si no, SQLite no usa el índice.
CREATE INDEX idx_notifications_team ON notifications(id) WHERE kind IN ('notice', 'news', 'answer');

CREATE TABLE notification_recipients (
    notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at         TEXT,
    hidden_at       TEXT,                   -- la persona la borró de su bandeja, o el equipo la retiró
    PRIMARY KEY (notification_id, user_id)
) WITHOUT ROWID;
-- La bandeja y el número de sin leer salen solo de este índice.
CREATE INDEX idx_notification_recipients_user ON notification_recipients(user_id, hidden_at, read_at);

-- Clases y cursos ya avisados. Lo que hoy se puede ver cuenta como avisado, para no anunciarlo todo el primer día. Una clase
-- sin video queda pendiente: se avisa cuando lo tenga.
ALTER TABLE lessons ADD COLUMN announced_at TEXT;
UPDATE lessons SET announced_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE video_key IS NOT NULL
    AND course_id IN (SELECT id FROM courses WHERE status IN ('published', 'archived')
        OR (status = 'coming_soon' AND price_cents IS NOT NULL AND early_price_cents IS NOT NULL AND launch_date <= date('now', '-6 hours')));
ALTER TABLE courses ADD COLUMN open_notice_at TEXT;
UPDATE courses SET open_notice_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE status IN ('published', 'archived')
    OR (status = 'coming_soon' AND price_cents IS NOT NULL AND early_price_cents IS NOT NULL AND launch_date <= date('now', '-6 hours'));
