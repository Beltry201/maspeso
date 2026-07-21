-- Extractos mensuales: lote de import + movimientos categorizados (Fase 4)

CREATE TABLE import_batch (
  id TEXT PRIMARY KEY NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('csv', 'xlsx', 'image', 'pdf', 'other')),
  source_name TEXT,
  period_month TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'confirmed', 'dismissed')),
  brief_json TEXT,
  currency TEXT NOT NULL DEFAULT 'COP' CHECK (currency IN ('COP', 'USD', 'MXN')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT
);

CREATE TABLE ledger_entry (
  id TEXT PRIMARY KEY NOT NULL,
  batch_id TEXT REFERENCES import_batch(id) ON DELETE SET NULL,
  period_month TEXT NOT NULL,
  booked_at TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  raw_description TEXT,
  merchant_key TEXT,
  is_subscription INTEGER NOT NULL DEFAULT 0 CHECK (is_subscription IN (0, 1)),
  subscription_id TEXT REFERENCES subscription(id) ON DELETE SET NULL,
  excluded INTEGER NOT NULL DEFAULT 0 CHECK (excluded IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_import_batch_month ON import_batch(period_month, status);
CREATE INDEX idx_ledger_entry_month ON ledger_entry(period_month, direction);
CREATE INDEX idx_ledger_entry_batch ON ledger_entry(batch_id);
CREATE INDEX idx_ledger_entry_category ON ledger_entry(category);
