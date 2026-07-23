-- Registro de pagos de deuda (cuotas, pasadas y presentes) + saldo original

ALTER TABLE debt ADD COLUMN original_balance_minor INTEGER;
UPDATE debt SET original_balance_minor = balance_minor;

CREATE TABLE debt_payment (
  id TEXT PRIMARY KEY NOT NULL,
  debt_id TEXT NOT NULL REFERENCES debt(id) ON DELETE CASCADE,
  -- NULL = cuota registrada sin monto conocido
  amount_minor INTEGER,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  -- YYYY-MM de la cuota que cubre este pago
  period_month TEXT NOT NULL,
  -- YYYY-MM-DD
  paid_at TEXT NOT NULL,
  note TEXT,
  -- quick = botón "Marcar pagada"; agent = propuesta aplicada; manual = editor
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('quick', 'agent', 'manual')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_debt_payment_debt ON debt_payment(debt_id, period_month);
