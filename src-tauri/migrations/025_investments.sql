-- Inversiones: cajitas remuneradas + CDTs (equity reservado, sin implementar).
-- Spec: docs/domains/investments.md

CREATE TABLE investment (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('savings_pocket', 'cdt', 'equity')),
  provider TEXT,
  principal_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'COP' CHECK (currency IN ('COP', 'USD', 'MXN')),
  -- Tasa E.A. en basis points (12.5% E.A. = 1250). NULL = desconocida.
  annual_rate_bp INTEGER,
  opened_at TEXT,
  -- Solo CDT: fecha de vencimiento (YYYY-MM-DD).
  matures_at TEXT,
  auto_renew INTEGER NOT NULL DEFAULT 0 CHECK (auto_renew IN (0, 1)),
  bank_account_id TEXT REFERENCES bank_account(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  closed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_investment_status ON investment(status, matures_at);
