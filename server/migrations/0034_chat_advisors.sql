-- Asesores del chat de las organizaciones: cuántas sesiones lleva quien dirige (de ahí sale a quién le toca) y con qué
-- nombre salió cada respuesta. Solo agrega. Para revertirla, ver server/README.md → «Respaldo y reversión».
CREATE TABLE chat_visits (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    visits  INTEGER NOT NULL DEFAULT 1,
    seen_at TEXT NOT NULL              -- la última señal del chat abierto
);
ALTER TABLE chat_messages ADD COLUMN advisor TEXT;  -- 'jose' o 'carlos'; vacío: el nombre de siempre
