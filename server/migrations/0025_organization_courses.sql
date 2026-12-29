-- La ruta de cursos de cada organización y a quién de su equipo se le asignó cada curso. Solo agrega.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE organization_courses (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    course_id       TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL DEFAULT 0,
    everyone        INTEGER NOT NULL DEFAULT 0 CHECK (everyone IN (0, 1)), -- todo el equipo, también quien entre después
    due_on          TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), -- día de Costa Rica
    PRIMARY KEY (organization_id, course_id)
);

-- A quién se le asignó. La fila queda aunque la persona salga del equipo: si vuelve, retoma lo suyo.
CREATE TABLE organization_assignments (
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id       TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    assigned_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
    assigned_at     TEXT NOT NULL,
    PRIMARY KEY (organization_id, user_id, course_id)
);
CREATE INDEX idx_organization_assignments_user ON organization_assignments(user_id);

-- El acceso que da una organización. Vacío: es de la persona (compra, beca o dado por Solara) y no se toca al salir del equipo.
ALTER TABLE enrollments ADD COLUMN organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE;
CREATE INDEX idx_enrollments_organization ON enrollments(organization_id) WHERE organization_id IS NOT NULL;

-- Los accesos que hoy abren clases. El de una organización se pausa si se desactiva o 14 días después de terminar su plan.
CREATE VIEW open_enrollments AS
    SELECT e.user_id, e.course_id, e.source, e.order_id, e.granted_by, e.granted_at, e.organization_id
    FROM enrollments e LEFT JOIN organizations o ON o.id = e.organization_id
    WHERE e.organization_id IS NULL OR (o.active = 1 AND (o.ends_at IS NULL OR o.ends_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-14 days')));
