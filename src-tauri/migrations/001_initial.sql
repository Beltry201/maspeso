-- Plano A: verdad local (docs/domain-model/03-entity-catalog.md)
-- Montos en unidades menores (centavos / pesos enteros según moneda). COP usa enteros.

CREATE TABLE profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  base_currency TEXT NOT NULL DEFAULT 'COP' CHECK (base_currency IN ('COP', 'USD', 'MXN')),
  timezone TEXT NOT NULL DEFAULT 'America/Bogota',
  display_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE income_stream (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'irregular')),
  certainty TEXT NOT NULL DEFAULT 'certain' CHECK (certainty IN ('certain', 'likely', 'variable')),
  next_date TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE receivable (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'written_off')),
  counterparty TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE debt (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('credit_card', 'student', 'consumer', 'other')),
  balance_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  min_payment_minor INTEGER,
  interest_note TEXT,
  due_day INTEGER CHECK (due_day IS NULL OR (due_day >= 1 AND due_day <= 31)),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE subscription (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('weekly', 'monthly', 'yearly')),
  next_charge TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE goal (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  target_amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  deadline TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE goal_contribution (
  id TEXT PRIMARY KEY NOT NULL,
  goal_id TEXT NOT NULL REFERENCES goal(id) ON DELETE CASCADE,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  contributed_at TEXT NOT NULL DEFAULT (datetime('now')),
  note TEXT
);

CREATE TABLE exchange_rate (
  pair TEXT PRIMARY KEY NOT NULL CHECK (pair IN ('USDCOP', 'MXNCOP', 'USDMXN')),
  rate REAL NOT NULL,
  as_of TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Plano B: agente (persistencia mínima)
CREATE TABLE conversation (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);

CREATE TABLE message (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  body TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_message_conversation ON message(conversation_id, created_at);
CREATE INDEX idx_goal_contribution_goal ON goal_contribution(goal_id);

INSERT INTO profile (id, base_currency, timezone) VALUES (1, 'COP', 'America/Bogota');
