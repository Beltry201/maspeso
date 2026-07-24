-- Interceptor de movimientos por email (Fase 5)

CREATE TABLE email_mailbox (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  imap_host TEXT,
  imap_port INTEGER NOT NULL DEFAULT 993,
  imap_user TEXT,
  folder_path TEXT NOT NULL DEFAULT 'INBOX',
  instrument_id TEXT REFERENCES instrument(id) ON DELETE SET NULL,
  last_uid INTEGER,
  poll_interval_sec INTEGER NOT NULL DEFAULT 300,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_message (
  id TEXT PRIMARY KEY NOT NULL,
  mailbox_id TEXT NOT NULL REFERENCES email_mailbox(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  uid INTEGER,
  received_at TEXT NOT NULL,
  from_address TEXT,
  subject TEXT,
  body_text TEXT,
  parse_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (parse_status IN ('pending', 'parsed', 'ignored', 'failed')),
  parser_key TEXT,
  raw_stored_relpath TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (mailbox_id, message_id)
);

CREATE TABLE intercept_proposal (
  id TEXT PRIMARY KEY NOT NULL,
  email_message_id TEXT NOT NULL REFERENCES email_message(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'auto_confirmed', 'confirmed', 'dismissed', 'duplicate')),
  instrument_id TEXT REFERENCES instrument(id) ON DELETE SET NULL,
  booked_at TEXT NOT NULL,
  period_month TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'USD', 'MXN')),
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  raw_description TEXT,
  merchant_key TEXT,
  is_subscription INTEGER NOT NULL DEFAULT 0 CHECK (is_subscription IN (0, 1)),
  confidence REAL NOT NULL DEFAULT 0,
  dedupe_key TEXT NOT NULL,
  ledger_entry_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE INDEX idx_email_message_status ON email_message(parse_status, created_at);
CREATE INDEX idx_intercept_proposal_status ON intercept_proposal(status, booked_at);
CREATE INDEX idx_intercept_proposal_dedupe ON intercept_proposal(dedupe_key, status);
CREATE UNIQUE INDEX idx_intercept_proposal_ledger ON intercept_proposal(ledger_entry_id)
  WHERE ledger_entry_id IS NOT NULL;

ALTER TABLE ledger_entry ADD COLUMN source_kind TEXT
  CHECK (source_kind IN ('import', 'manual', 'email'));
ALTER TABLE ledger_entry ADD COLUMN proposal_id TEXT
  REFERENCES intercept_proposal(id) ON DELETE SET NULL;

UPDATE ledger_entry SET source_kind = 'import' WHERE batch_id IS NOT NULL AND source_kind IS NULL;
UPDATE ledger_entry SET source_kind = 'manual' WHERE batch_id IS NULL AND source_kind IS NULL;

CREATE INDEX idx_ledger_entry_source ON ledger_entry(source_kind, period_month);
