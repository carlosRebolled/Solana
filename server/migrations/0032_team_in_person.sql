-- La lista de preparación también lleva lo que se comprueba en persona: lo marca quien dirige, no cada persona.
-- Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organization_tasks ADD COLUMN checked_by TEXT NOT NULL DEFAULT 'self' CHECK (checked_by IN ('self', 'director'));
ALTER TABLE organization_task_marks ADD COLUMN marked_by TEXT REFERENCES users(id) ON DELETE SET NULL;  -- quién lo vio; vacío: la propia persona
