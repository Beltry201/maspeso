export const ENTRY_CATEGORIES = [
  "salary",
  "freelance",
  "transfer_in",
  "other_income",
  "housing",
  "utilities",
  "food",
  "transport",
  "subscriptions",
  "debt_payment",
  "entertainment",
  "health",
  "education",
  "shopping",
  "fees",
  "transfer_out",
  "other",
] as const;

export type EntryCategory = (typeof ENTRY_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<EntryCategory, string> = {
  salary: "Salario",
  freelance: "Freelance / honorarios",
  transfer_in: "Transferencia recibida",
  other_income: "Otro ingreso",
  housing: "Vivienda / arriendo",
  utilities: "Servicios públicos / telco",
  food: "Comida",
  transport: "Transporte",
  subscriptions: "Suscripciones",
  debt_payment: "Pago de deuda",
  entertainment: "Ocio",
  health: "Salud",
  education: "Educación",
  shopping: "Compras",
  fees: "Comisiones / cuotas",
  transfer_out: "Transferencia enviada",
  other: "Otro",
};

export function isIncomeCategory(cat: EntryCategory): boolean {
  return (
    cat === "salary" ||
    cat === "freelance" ||
    cat === "transfer_in" ||
    cat === "other_income"
  );
}

export function categoryLabel(cat: string): string {
  if ((ENTRY_CATEGORIES as readonly string[]).includes(cat)) {
    return CATEGORY_LABELS[cat as EntryCategory];
  }
  return cat;
}
