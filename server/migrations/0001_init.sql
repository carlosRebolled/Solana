-- Base de datos de Solara (Cloudflare D1 / SQLite). Aplicar con:
--   wrangler d1 migrations apply solara --config server/wrangler.jsonc --local    (en tu computadora)
--   wrangler d1 migrations apply solara --config server/wrangler.jsonc --remote   (en producción)
-- Las contraseñas nunca se guardan: solo su hash PBKDF2-SHA256 con sal. Las sesiones guardan el
-- hash del token, no el token. Los precios se guardan en centavos y siempre los calcula el servidor.

PRAGMA foreign_keys = ON;

-- Cuentas
CREATE TABLE users (
    id              TEXT PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash   TEXT NOT NULL,
    full_name       TEXT NOT NULL,
    role            TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'editor', 'admin')),
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    country         TEXT,
    language        TEXT NOT NULL DEFAULT 'es' CHECK (language IN ('es', 'en')),
    email_verified  INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_login_at   TEXT
);

CREATE TABLE sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at  TEXT NOT NULL,
    last_seen_at TEXT,
    user_agent  TEXT,
    ip          TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Intentos de acceso (límite de intentos por correo e IP).
CREATE TABLE auth_attempts (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    bucket  TEXT NOT NULL,
    at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_attempts_bucket ON auth_attempts(bucket, at);

-- Enlaces de restablecimiento de contraseña (los genera el administrador).
CREATE TABLE password_resets (
    token_hash  TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by  TEXT REFERENCES users(id),
    expires_at  TEXT NOT NULL,
    used_at     TEXT
);

-- Catálogo
CREATE TABLE schools (
    id              TEXT PRIMARY KEY,
    topic           TEXT NOT NULL UNIQUE,
    title_es        TEXT NOT NULL,
    title_en        TEXT NOT NULL,
    description_es  TEXT NOT NULL DEFAULT '',
    description_en  TEXT NOT NULL DEFAULT '',
    image           TEXT NOT NULL DEFAULT 'forest',
    color           TEXT NOT NULL DEFAULT 'lime',
    shape           TEXT NOT NULL DEFAULT 'compass',
    position        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE courses (
    id              TEXT PRIMARY KEY CHECK (id GLOB '[a-z0-9]*' AND id NOT GLOB '*[^a-z0-9-]*'),
    topic           TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'coming_soon', 'published', 'archived')),
    level           TEXT CHECK (level IS NULL OR level IN ('Inicial', 'Intermedio', 'Avanzado')),
    price_cents     INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
    currency        TEXT NOT NULL DEFAULT 'USD',
    image           TEXT NOT NULL DEFAULT 'forest',
    title_es        TEXT NOT NULL,
    title_en        TEXT NOT NULL,
    description_es  TEXT NOT NULL DEFAULT '',
    description_en  TEXT NOT NULL DEFAULT '',
    audience_es     TEXT NOT NULL DEFAULT '',
    audience_en     TEXT NOT NULL DEFAULT '',
    wave            TEXT CHECK (wave IS NULL OR wave IN ('A', 'B', 'C')),
    position        INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_courses_status ON courses(status, position);

CREATE TABLE lessons (
    id          TEXT PRIMARY KEY,
    course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    title_es    TEXT NOT NULL,
    title_en    TEXT NOT NULL,
    summary_es  TEXT NOT NULL DEFAULT '',
    summary_en  TEXT NOT NULL DEFAULT '',
    video_key   TEXT,
    duration_s  INTEGER,
    is_preview  INTEGER NOT NULL DEFAULT 0,
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE UNIQUE INDEX idx_lessons_position ON lessons(course_id, position);

CREATE TABLE paths (
    id              TEXT PRIMARY KEY,
    school_id       TEXT,
    title_es        TEXT NOT NULL,
    title_en        TEXT NOT NULL,
    description_es  TEXT NOT NULL DEFAULT '',
    description_en  TEXT NOT NULL DEFAULT '',
    requires        TEXT NOT NULL DEFAULT '[]',
    course_ids      TEXT NOT NULL DEFAULT '[]',
    position        INTEGER NOT NULL DEFAULT 0
);

-- Archivos subidos a R2 (imágenes y videos).
CREATE TABLE media (
    key            TEXT PRIMARY KEY,
    kind           TEXT NOT NULL CHECK (kind IN ('image', 'video')),
    content_type   TEXT NOT NULL,
    size           INTEGER NOT NULL DEFAULT 0,
    original_name  TEXT,
    uploaded_by    TEXT REFERENCES users(id),
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Ventas
CREATE TABLE coupons (
    code        TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('percent', 'amount')),
    value       INTEGER NOT NULL CHECK (value > 0),
    label_es    TEXT NOT NULL DEFAULT '',
    label_en    TEXT NOT NULL DEFAULT '',
    active      INTEGER NOT NULL DEFAULT 1,
    max_uses    INTEGER,
    used        INTEGER NOT NULL DEFAULT 0,
    expires_at  TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE orders (
    id                   TEXT PRIMARY KEY,
    user_id              TEXT NOT NULL REFERENCES users(id),
    status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
    subtotal_cents       INTEGER NOT NULL,
    discount_cents       INTEGER NOT NULL DEFAULT 0,
    total_cents          INTEGER NOT NULL,
    currency             TEXT NOT NULL DEFAULT 'USD',
    coupon_code          TEXT,
    provider             TEXT NOT NULL CHECK (provider IN ('paypal', 'demo', 'manual', 'free')),
    provider_order_id    TEXT UNIQUE,
    provider_capture_id  TEXT,
    buyer_name           TEXT,
    buyer_email          TEXT,
    buyer_country        TEXT,
    note                 TEXT,
    created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    paid_at              TEXT,
    refunded_at          TEXT
);
CREATE INDEX idx_orders_user ON orders(user_id, created_at);
CREATE INDEX idx_orders_status ON orders(status, created_at);

CREATE TABLE order_items (
    order_id     TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    course_id    TEXT NOT NULL REFERENCES courses(id),
    title        TEXT NOT NULL,
    price_cents  INTEGER NOT NULL,
    PRIMARY KEY (order_id, course_id)
);

-- Acceso a cursos.
CREATE TABLE enrollments (
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    source      TEXT NOT NULL CHECK (source IN ('purchase', 'admin', 'free', 'scholarship')),
    order_id    TEXT REFERENCES orders(id),
    granted_by  TEXT REFERENCES users(id),
    granted_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (user_id, course_id)
);
CREATE INDEX idx_enrollments_course ON enrollments(course_id);

-- Estado del campus de cada persona (progreso, notas, marcas, perfil…), guardado como JSON.
CREATE TABLE user_state (
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key         TEXT NOT NULL,
    value       TEXT NOT NULL,
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (user_id, key)
);

-- Clases completadas (se deriva del progreso; alimenta las estadísticas del panel).
CREATE TABLE lesson_progress (
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id      TEXT NOT NULL,
    position       INTEGER NOT NULL,
    completed_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (user_id, course_id, position)
);
CREATE INDEX idx_progress_course ON lesson_progress(course_id);

-- Mensajes del formulario «Escríbenos».
CREATE TABLE feedback (
    id          TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('pregunta', 'comentario', 'queja', 'ayuda')),
    topic       TEXT,
    reference   TEXT,
    message     TEXT NOT NULL,
    name        TEXT,
    email       TEXT,
    page        TEXT,
    language    TEXT,
    user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'resolved')),
    admin_note  TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_feedback_status ON feedback(status, created_at);

-- Ajustes del sitio editables desde el panel (contacto, vista previa, portada…).
CREATE TABLE settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_by  TEXT REFERENCES users(id)
);

-- Registro de acciones del panel.
CREATE TABLE audit_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    user_id     TEXT,
    action      TEXT NOT NULL,
    target      TEXT,
    detail      TEXT,
    ip          TEXT
);
CREATE INDEX idx_audit_at ON audit_log(at);
