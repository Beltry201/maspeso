-- Tipo de ingreso: salario, freelance/proyectos, activos, bonos, otro.
ALTER TABLE income_stream ADD COLUMN kind TEXT NOT NULL DEFAULT 'other';
