-- El enlace de una invitación sin usar, para que la administración lo pueda copiar otra vez en el panel. Se borra al aceptarla.
-- Las de antes quedan vacías: solo se guardó su huella. Para revertirla, ver server/README.md → «Respaldo y reversión».
ALTER TABLE organization_invitations ADD COLUMN token TEXT;
