-- Universo: cuenta de banco → instrumento (débito/crédito/wallet) → extractos

CREATE TABLE bank_account (
  id TEXT PRIMARY KEY NOT NULL,
  institution TEXT NOT NULL,
  label TEXT,
  currency TEXT NOT NULL DEFAULT 'COP' CHECK (currency IN ('COP', 'USD', 'MXN')),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE instrument (
  id TEXT PRIMARY KEY NOT NULL,
  bank_account_id TEXT NOT NULL REFERENCES bank_account(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('debit', 'credit', 'wallet')),
  label TEXT NOT NULL,
  last4 TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE import_batch ADD COLUMN instrument_id TEXT REFERENCES instrument(id) ON DELETE SET NULL;
ALTER TABLE import_batch ADD COLUMN file_hash TEXT;
ALTER TABLE ledger_entry ADD COLUMN instrument_id TEXT REFERENCES instrument(id) ON DELETE SET NULL;

CREATE INDEX idx_instrument_account ON instrument(bank_account_id);
CREATE INDEX idx_import_batch_instrument ON import_batch(instrument_id, period_month);
CREATE INDEX idx_ledger_entry_instrument ON ledger_entry(instrument_id, period_month);
-- Dedupe de archivo idéntico ya confirmado
CREATE INDEX idx_import_batch_hash ON import_batch(file_hash);
