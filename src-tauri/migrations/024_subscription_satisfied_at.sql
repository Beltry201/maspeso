-- Fecha real (YYYY-MM-DD) en que se marcó pagada la suscripción.
ALTER TABLE subscription ADD COLUMN satisfied_at TEXT;
