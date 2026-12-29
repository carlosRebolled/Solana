-- Más días para una persona: su propia fecha límite en un curso asignado. Vacía: la del curso. Solo cuenta si es después de la del curso.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organization_assignments ADD COLUMN due_on TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
