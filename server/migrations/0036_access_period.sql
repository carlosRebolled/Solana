-- Acceso de 12 meses a los cursos comprados y su extensión, como dicen las condiciones publicadas (punto 6).
-- Solo agrega dos columnas y rehace la vista; no borra ni cambia ningún acceso. Para revertirla, ver server/README.md.

-- Hasta cuándo llega la última extensión pagada (vacío: no ha extendido).
ALTER TABLE enrollments ADD COLUMN extended_until TEXT;
-- El artículo de un pedido que extiende un acceso vencido, en vez de dar uno nuevo.
ALTER TABLE order_items ADD COLUMN extension INTEGER NOT NULL DEFAULT 0 CHECK (extension IN (0, 1));

-- Cuándo vence cada acceso: 12 meses desde la compra o desde que abre el curso, lo que sea después, o lo que diga su extensión.
-- Se calcula: si cambia la fecha de apertura, el vencimiento también. Las becas, los cursos dados por Solara y los de una
-- organización no vencen por esta regla.
CREATE VIEW enrollment_periods AS
    SELECT e.*, CASE WHEN e.source = 'purchase' AND e.organization_id IS NULL THEN max(
            strftime('%Y-%m-%dT%H:%M:%SZ', max(e.granted_at, coalesce(c.launch_date || 'T06:00:00Z', e.granted_at)), '+12 months'),
            coalesce(e.extended_until, '')) END AS expires_at
    FROM enrollments e JOIN courses c ON c.id = e.course_id;

DROP VIEW open_enrollments;
CREATE VIEW open_enrollments AS
    SELECT e.user_id, e.course_id, e.source, e.order_id, e.granted_by, e.granted_at, e.organization_id, e.expires_at
    FROM enrollment_periods e LEFT JOIN organizations o ON o.id = e.organization_id
    WHERE (e.organization_id IS NULL OR (o.active = 1 AND (o.ends_at IS NULL OR o.ends_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-14 days'))))
        AND (e.expires_at IS NULL OR e.expires_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
