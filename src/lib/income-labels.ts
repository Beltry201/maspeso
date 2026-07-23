import type { IncomeCertainty, IncomeFrequency, IncomeKind } from "./types";

export const INCOME_KIND_LABEL: Record<IncomeKind, string> = {
  salary: "Salario / nómina",
  freelance: "Proyectos / freelance",
  assets: "Activos / rentas",
  bonus: "Bonos / extras",
  other: "Otro",
};

export const INCOME_CERTAINTY_LABEL: Record<IncomeCertainty, string> = {
  certain: "Fijo",
  likely: "Bastante seguro",
  variable: "Variable",
};

export const INCOME_FREQ_LABEL: Record<IncomeFrequency, string> = {
  weekly: "Semanal",
  biweekly: "Quincenal",
  monthly: "Mensual",
  irregular: "Irregular",
};
