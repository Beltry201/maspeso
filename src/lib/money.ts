import type { Currency } from "./types";

export type FxRates = {
  USDCOP?: number;
  MXNCOP?: number;
  /** Unidades de MXN por 1 USD (si existe). */
  USDMXN?: number;
};

export const DEFAULT_FX_RATES: Required<Pick<FxRates, "USDCOP" | "MXNCOP">> = {
  USDCOP: 4000,
  MXNCOP: 220,
};

const moneyFormats = new Map<Currency, Intl.NumberFormat>();

function moneyFormat(currency: Currency): Intl.NumberFormat {
  let format = moneyFormats.get(currency);
  if (!format) {
    const decimals = currency === "COP" ? 0 : 2;
    format = new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: decimals,
      minimumFractionDigits: decimals,
    });
    moneyFormats.set(currency, format);
  }
  return format;
}

/**
 * Formatea montos en unidades menores → display (COP sin decimales).
 * Siempre con código de divisa: "$ 5.973.828 COP" — el símbolo $ solo es ambiguo
 * entre COP/USD/MXN.
 */
export function formatMoney(
  amountMinor: number,
  currency: Currency = "COP",
): string {
  const amount = amountMinor / (currency === "COP" ? 1 : 100);
  return `${moneyFormat(currency).format(amount)} ${currency}`;
}

/** Convierte a COP. USD/MXN: amount_minor está en centavos; rate = COP por 1 unidad. */
export function toCopMinor(
  amountMinor: number,
  currency: Currency,
  rates: FxRates,
): number {
  if (currency === "COP") return amountMinor;

  const major = amountMinor / 100;
  if (currency === "USD") {
    const rate = rates.USDCOP ?? DEFAULT_FX_RATES.USDCOP;
    return Math.round(major * rate);
  }
  const rate = rates.MXNCOP ?? DEFAULT_FX_RATES.MXNCOP;
  return Math.round(major * rate);
}

/** Convierte a la moneda base del perfil (COP pesos; USD/MXN centavos). */
export function toBaseMinor(
  amountMinor: number,
  currency: Currency,
  base: Currency,
  rates: FxRates,
): number {
  return convertMinor(amountMinor, currency, base, rates);
}

/** Convierte amount_minor entre divisas (COP = pesos; USD/MXN = centavos). */
export function convertMinor(
  amountMinor: number,
  from: Currency,
  to: Currency,
  rates: FxRates,
): number {
  if (from === to) return amountMinor;
  const cop = toCopMinor(amountMinor, from, rates);
  if (to === "COP") return cop;
  if (to === "USD") {
    const rate = rates.USDCOP ?? DEFAULT_FX_RATES.USDCOP;
    return Math.round((cop / rate) * 100);
  }
  const rate = rates.MXNCOP ?? DEFAULT_FX_RATES.MXNCOP;
  return Math.round((cop / rate) * 100);
}

/**
 * Convierte a centavos de USD (base de consolidación de extractos).
 * COP: amount_minor = pesos; USD/MXN: amount_minor = centavos.
 */
export function toUsdCents(
  amountMinor: number,
  currency: Currency,
  rates: FxRates,
): number {
  if (currency === "USD") return amountMinor;

  const usdCop = rates.USDCOP ?? DEFAULT_FX_RATES.USDCOP;
  if (currency === "COP") {
    return Math.round((amountMinor / usdCop) * 100);
  }

  // MXN → USD
  if (rates.USDMXN && rates.USDMXN > 0) {
    return Math.round(amountMinor / rates.USDMXN);
  }
  const mxnCop = rates.MXNCOP ?? DEFAULT_FX_RATES.MXNCOP;
  const mxnMajor = amountMinor / 100;
  return Math.round(((mxnMajor * mxnCop) / usdCop) * 100);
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
