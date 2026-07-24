-- Plan de pagos (modo vivo/fijo + allocations congeladas).
-- Fila única id=1. mode NULL = el usuario aún no eligió.
CREATE TABLE IF NOT EXISTS payment_plan (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT CHECK (mode IS NULL OR mode IN ('live', 'fixed')),
  locked_at TEXT,
  -- JSON: [{ "debtId", "amountMinor", "currency" }, ...]
  allocations_json TEXT NOT NULL DEFAULT '[]',
  goal_id TEXT,
  goal_amount_minor INTEGER,
  income_anchor_cop INTEGER,
  free_anchor_cop INTEGER,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO payment_plan (id, mode, allocations_json)
VALUES (1, NULL, '[]');
