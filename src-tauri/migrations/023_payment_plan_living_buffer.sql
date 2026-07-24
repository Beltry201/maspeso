-- Reserva mensual para vivir (comida, transporte, salidas) antes de abonos extra.
-- NULL = usar default (mitad de lo libre tras obligaciones).
ALTER TABLE payment_plan ADD COLUMN living_buffer_cop INTEGER;
