-- Estrategia de pago de un instrumento crédito:
--   minimum = paga la cuota mínima
--   full    = la deja en 0 cada mes (transactor)
--   agent   = el agente sugiere cuánto pagar
-- NULL = aún no se ha preguntado.
ALTER TABLE instrument ADD COLUMN payment_strategy TEXT
  CHECK (payment_strategy IS NULL OR payment_strategy IN ('minimum', 'full', 'agent'));
