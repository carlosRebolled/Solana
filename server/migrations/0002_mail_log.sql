-- Registro de correos enviados por el sitio, para mostrar en el panel cuántos se enviaron en las
-- últimas 24 horas frente al límite diario del servicio (Gmail de Workspace: unos 2,000).
-- No guarda destinatarios ni contenido: solo qué tipo de correo fue y si el servicio lo aceptó.
CREATE TABLE mail_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sent_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    kind        TEXT NOT NULL,
    provider    TEXT NOT NULL,
    ok          INTEGER NOT NULL CHECK (ok IN (0, 1))
);
CREATE INDEX idx_mail_log_sent ON mail_log(sent_at);
