-- Plano B: recomendaciones tipadas del agente (docs/domain-model/03-entity-catalog.md)

CREATE TABLE recommendation (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT REFERENCES conversation(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN (
    'debt_priority',
    'cut_subscription',
    'goal_plan',
    'cash_warning',
    'fx_note',
    'general'
  )),
  summary TEXT NOT NULL,
  rationale TEXT NOT NULL,
  payload_json TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'dismissed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_recommendation_conversation ON recommendation(conversation_id, created_at);
CREATE INDEX idx_recommendation_status ON recommendation(status);
