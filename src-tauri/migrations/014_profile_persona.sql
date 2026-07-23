-- Perfil de persona: contexto de vida + carta al agente (settings).

ALTER TABLE profile ADD COLUMN age INTEGER CHECK (age IS NULL OR (age >= 13 AND age <= 120));
ALTER TABLE profile ADD COLUMN activity TEXT CHECK (
  activity IS NULL OR activity IN (
    'study', 'first_job', 'stable_job', 'freelance', 'other'
  )
);
ALTER TABLE profile ADD COLUMN profession TEXT;
ALTER TABLE profile ADD COLUMN intention TEXT;
ALTER TABLE profile ADD COLUMN agent_tone TEXT CHECK (
  agent_tone IS NULL OR agent_tone IN ('direct', 'balanced', 'soft')
);
