-- Prioridad de ataque del usuario (ids de deuda en orden).
-- Vacío = solo avalanche por interés.
ALTER TABLE payment_plan ADD COLUMN priority_debt_ids_json TEXT NOT NULL DEFAULT '[]';
