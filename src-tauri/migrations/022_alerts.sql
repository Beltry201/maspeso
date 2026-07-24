-- Alertas durables + log de entrega (N1). Spec: docs/domains/notifications.md
CREATE TABLE IF NOT EXISTS alert (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  priority TEXT NOT NULL DEFAULT 'normal',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  dedupe_key TEXT NOT NULL,
  fires_at TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_alert_dedupe_active
  ON alert (dedupe_key)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_alert_status_fires
  ON alert (status, fires_at);

CREATE TABLE IF NOT EXISTS notification_delivery (
  id TEXT PRIMARY KEY NOT NULL,
  alert_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  delivered_at TEXT NOT NULL DEFAULT (datetime('now')),
  os_id TEXT,
  FOREIGN KEY (alert_id) REFERENCES alert (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_alert
  ON notification_delivery (alert_id);
