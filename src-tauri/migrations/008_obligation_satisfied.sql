-- Mes (YYYY-MM) en que la obligación se dio por pagada o actualizada.
-- La foto solo destaca las pendientes del mes corriente.
ALTER TABLE debt ADD COLUMN satisfied_month TEXT;
ALTER TABLE subscription ADD COLUMN satisfied_month TEXT;
