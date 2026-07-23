-- Crédito: deuda a la fecha + calendario de pago + ficha del producto

ALTER TABLE instrument ADD COLUMN payment_due_day INTEGER;
ALTER TABLE instrument ADD COLUMN statement_close_day INTEGER;
ALTER TABLE instrument ADD COLUMN product_label TEXT;
ALTER TABLE instrument ADD COLUMN product_context TEXT;
