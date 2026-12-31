-- Los manuales ya no son un enlace: quien dirige sube el PDF o el Word y elige qué día le aparece a su equipo. Los enlaces de antes siguen
-- sirviendo (sin archivo y sin fecha: publicados). `course_id` se deja, sin uso. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organization_manuals ADD COLUMN file_key TEXT;
ALTER TABLE organization_manuals ADD COLUMN file_name TEXT;
ALTER TABLE organization_manuals ADD COLUMN file_type TEXT;
ALTER TABLE organization_manuals ADD COLUMN file_size INTEGER;
ALTER TABLE organization_manuals ADD COLUMN publish_on TEXT; -- «AAAA-MM-DD», hora de Costa Rica

-- Al borrar un manual (o su organización), su archivo queda por borrar de R2.
CREATE TRIGGER organization_manuals_trash AFTER DELETE ON organization_manuals
WHEN OLD.file_key IS NOT NULL
BEGIN
    INSERT OR REPLACE INTO file_trash (key, held_until) VALUES (OLD.file_key, NULL);
END;
