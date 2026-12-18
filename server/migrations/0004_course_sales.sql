-- Estados comerciales de los cursos y lista de interesados («Avísame»).
--
-- Un curso puede estar:
--   Próximamente  status = 'coming_soon' sin early_price_cents. No se muestra el precio; launch_date,
--                 si existe, es solo una fecha estimada.
--   Early Bird    status = 'coming_soon' con early_price_cents y launch_date. Se vende a precio
--                 anticipado hasta el día del lanzamiento (incluido). Ese día el curso se abre solo y
--                 al día siguiente vuelve al precio regular (price_cents). Quien compró en preventa
--                 obtiene acceso el día del lanzamiento.
--   Disponible    status = 'published'. Precio regular y acceso inmediato.
-- La regla está en server/src/lib/courseSale.js.
ALTER TABLE courses ADD COLUMN early_price_cents INTEGER CHECK (early_price_cents IS NULL OR early_price_cents >= 0);
ALTER TABLE courses ADD COLUMN launch_date TEXT CHECK (launch_date IS NULL OR launch_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');

-- Personas que tocaron «Avísame» en un curso Próximamente. No hace falta tener cuenta. Un mismo
-- correo aparece una sola vez por curso (si lo vuelve a enviar, se actualizan sus datos).
CREATE TABLE course_leads (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL,
    phone       TEXT NOT NULL DEFAULT '',
    language    TEXT NOT NULL DEFAULT 'es',
    user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    consent_at  TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (course_id, email)
);
CREATE INDEX idx_course_leads_created ON course_leads(created_at);
