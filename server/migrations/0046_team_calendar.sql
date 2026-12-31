-- La lista de preparación pasa al calendario del equipo: además de tareas, quien dirige pone notas, eventos y llamadas, con hora, detalle y
-- enlace, o algo solo para sí. Lo que ya había queda como tarea. Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organization_tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task' CHECK (kind IN ('task', 'note', 'event', 'call'));
ALTER TABLE organization_tasks ADD COLUMN starts_at TEXT;  -- «HH:MM», la hora del lugar del equipo; vacía: todo el día
ALTER TABLE organization_tasks ADD COLUMN ends_at TEXT;
ALTER TABLE organization_tasks ADD COLUMN detail TEXT;
ALTER TABLE organization_tasks ADD COLUMN link TEXT;       -- de la videollamada; siempre https
ALTER TABLE organization_tasks ADD COLUMN private INTEGER NOT NULL DEFAULT 0 CHECK (private IN (0, 1)); -- 1: solo la ve quien la escribió
