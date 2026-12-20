-- Inicio rápido con Google, Microsoft o Apple.
-- user_identities: qué cuenta de cada servicio corresponde a cada persona (el «subject» es el número
-- que ese servicio da a la cuenta y no cambia aunque cambie el correo).
CREATE TABLE user_identities (
    provider     TEXT NOT NULL CHECK (provider IN ('google', 'microsoft', 'apple')),
    subject      TEXT NOT NULL,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email        TEXT,
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_used_at TEXT,
    PRIMARY KEY (provider, subject)
);
CREATE INDEX idx_identities_user ON user_identities(user_id);

-- Inicios en curso: duran 10 minutos y sirven una sola vez. Se guarda solo el hash del «state»;
-- el navegador lo lleva en una cookie temporal para que nadie pueda terminar el inicio por otra persona.
CREATE TABLE oauth_states (
    state_hash  TEXT PRIMARY KEY,
    provider    TEXT NOT NULL,
    verifier    TEXT,
    nonce       TEXT NOT NULL,
    return_to   TEXT NOT NULL,
    ref         TEXT,
    language    TEXT NOT NULL DEFAULT 'es',
    expires_at  TEXT NOT NULL
);
