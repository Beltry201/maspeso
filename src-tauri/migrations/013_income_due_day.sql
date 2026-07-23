-- Día del mes en que suele entrar el ingreso (1–31), espejo de debt.due_day.
ALTER TABLE income_stream ADD COLUMN due_day INTEGER;
