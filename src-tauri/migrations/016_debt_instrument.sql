-- Vincula deuda de Obligaciones a instrumento crédito (tarjeta)

ALTER TABLE debt ADD COLUMN instrument_id TEXT REFERENCES instrument(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX idx_debt_instrument_active
  ON debt(instrument_id)
  WHERE instrument_id IS NOT NULL AND archived_at IS NULL;
