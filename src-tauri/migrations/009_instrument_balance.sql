-- Liquidez por instrumento (débito/wallet) + cache del briefing de la foto

ALTER TABLE instrument ADD COLUMN balance_minor INTEGER;
ALTER TABLE instrument ADD COLUMN balance_updated_at TEXT;

CREATE TABLE foto_briefing (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload_json TEXT NOT NULL,
  ledger_epoch TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
