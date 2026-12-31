-- La fecha de inicio de cada curso para un equipo. La pone quien dirige; vacía, el curso está abierto desde que se asigna. La fecha de fin
-- es la que ya había (due_on) y desde ahora cierra el curso. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organization_courses ADD COLUMN opens_on TEXT; -- día de Costa Rica: antes, nadie del equipo ve sus clases

-- Además de lo de antes (12 meses de una compra y plan vigente), el acceso que da una organización respeta esos días. A quien le
-- dieron más días para terminar, el curso le cierra en esa fecha.
DROP VIEW open_enrollments;
CREATE VIEW open_enrollments AS
    SELECT e.user_id, e.course_id, e.source, e.order_id, e.granted_by, e.granted_at, e.organization_id, e.expires_at
    FROM enrollment_periods e LEFT JOIN organizations o ON o.id = e.organization_id
    WHERE (e.organization_id IS NULL OR (o.active = 1 AND (o.ends_at IS NULL OR o.ends_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-14 days'))))
        AND (e.expires_at IS NULL OR e.expires_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        AND NOT EXISTS (SELECT 1 FROM organization_courses t LEFT JOIN organization_assignments a ON a.organization_id = t.organization_id AND a.course_id = t.course_id AND a.user_id = e.user_id
            WHERE t.organization_id = e.organization_id AND t.course_id = e.course_id
                AND (t.opens_on > date('now', '-6 hours') OR max(t.due_on, coalesce(a.due_on, t.due_on)) < date('now', '-6 hours')));
