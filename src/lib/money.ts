import type { Currency } from "./types";

/** Formatea montos en unidades menores → display (COP sin decimales). */
export function formatMoney(
  amountMinor: number,
  currency: Currency = "COP",
): string {
  const decimals = currency === "COP" ? 0 : 2;
  const amount = amountMinor / (currency === "COP" ? 1 : 100);

  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency,
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(amount);
}

/** Convierte a COP. USD/MXN: amount_minor está en centavos; rate = COP por 1 unidad. */
export function toCopMinor(
  amountMinor: number,
  currency: Currency,
  rates: { USDCOP?: number; MXNCOP?: number },
): number {
  if (currency === "COP") return amountMinor;

  const major = amountMinor / 100;
  if (currency === "USD") {
    const rate = rates.USDCOP ?? 4000;
    return Math.round(major * rate);
  }
  const rate = rates.MXNCOP ?? 220;
  return Math.round(major * rate);
}

export function monthlyFromFrequency(
  amountMinor: number,
  frequency: "weekly" | "biweekly" | "monthly" | "irregular",
): number {
  switch (frequency) {
    case "weekly":
      return Math.round((amountMinor * 52) / 12);
    case "biweekly":
      return Math.round((amountMinor * 26) / 12);
    case "monthly":
      return amountMinor;
    case "irregular":
      return 0;
  }
}

export function monthlyFromCycle(
  amountMinor: number,
  cycle: "weekly" | "monthly" | "yearly",
): number {
  switch (cycle) {
    case "weekly":
      return Math.round((amountMinor * 52) / 12);
    case "monthly":
      return amountMinor;
    case "yearly":
      return Math.round(amountMinor / 12);
  }
}
