-- Pedidos de ayuda: una persona del equipo le escribe a quien dirige, desde un curso asignado o en general, y recibe su respuesta.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE organization_requests (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id       TEXT,                  -- vacío: no es de un curso
    message         TEXT NOT NULL,
    created_at      TEXT NOT NULL,
    reply           TEXT NOT NULL DEFAULT '',
    answered_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    answered_at     TEXT                   -- vacío: sigue pendiente
);
CREATE INDEX idx_organization_requests ON organization_requests(organization_id, answered_at, created_at);
