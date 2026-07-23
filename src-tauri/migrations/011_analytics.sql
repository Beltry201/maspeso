-- Behavior analytics local (beta). Sin montos ni contenido de chat.

CREATE TABLE analytics_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  install_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE analytics_session (
  id TEXT PRIMARY KEY NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  last_active_at TEXT NOT NULL,
  click_count INTEGER NOT NULL DEFAULT 0,
  end_reason TEXT CHECK (end_reason IS NULL OR end_reason IN ('idle', 'app_close'))
);

CREATE INDEX idx_analytics_session_started ON analytics_session(started_at);

CREATE TABLE analytics_event (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES analytics_session(id) ON DELETE CASCADE,
  ts TEXT NOT NULL,
  name TEXT NOT NULL,
  props_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX idx_analytics_event_session ON analytics_event(session_id, ts);
CREATE INDEX idx_analytics_event_ts ON analytics_event(ts);
