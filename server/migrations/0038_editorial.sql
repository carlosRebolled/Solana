-- Ficha editorial de cada artículo y quién lo aprobó. Solo agrega columnas: lo ya publicado sigue publicado.
ALTER TABLE posts ADD COLUMN keyword TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN keywords TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN problem TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN stage TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN kind TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN cta TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN evidence TEXT NOT NULL DEFAULT '';
-- Vacíos en lo que se publicó antes de pedir aprobación.
ALTER TABLE posts ADD COLUMN approved_at TEXT;
ALTER TABLE posts ADD COLUMN approved_by TEXT;
