-- Créditos de Solara (no se pueden pasar a otra persona) y programa de referidos.
-- Cada movimiento queda en credit_ledger: lo que se gana es positivo y lo que se usa, negativo.
-- (user_id, reason, reference) es único, así la misma tarea nunca da créditos dos veces.
CREATE TABLE credit_ledger (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount      INTEGER NOT NULL,
    reason      TEXT NOT NULL,
    reference   TEXT NOT NULL DEFAULT '',
    order_id    TEXT,
    note        TEXT,
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (user_id, reason, reference)
);
CREATE INDEX idx_credit_ledger_user ON credit_ledger(user_id, created_at);
CREATE INDEX idx_credit_ledger_order ON credit_ledger(order_id);

-- Código de invitación de cada persona y quién la invitó.
ALTER TABLE users ADD COLUMN referral_code TEXT;
ALTER TABLE users ADD COLUMN referred_by TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX idx_users_referral_code ON users(referral_code);

-- Créditos que se usan en un pedido. Mientras el pedido está pendiente quedan apartados.
ALTER TABLE orders ADD COLUMN credits_used INTEGER NOT NULL DEFAULT 0;
