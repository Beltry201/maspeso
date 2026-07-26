import type { Currency } from "./types";

/**
 * Parsea montos en pesos (y USD/MXN) con separadores mixtos.
 * Bancolombia escribe COP de dos formas en el mismo buzón:
 * - estilo CO: "6.400,00", "2.500.000"
 * - estilo anglosajón (sigue siendo COP): "307,433.91", "17,000.00"
 * COP → enteros (pesos). USD/MXN → enteros en centavos.
 */
export function parseAmountToMinor(
  raw: string,
  currency: Currency = "COP",
): number | null {
  let s = raw.trim().toLowerCase().replace(/\$/g, "").replace(/\s/g, "");
  if (!s) return null;

  let multiplier = 1;
  if (s.endsWith("m")) {
    multiplier = 1_000_000;
    s = s.slice(0, -1);
  } else if (s.endsWith("k")) {
    multiplier = 1_000;
    s = s.slice(0, -1);
  }

  const hasDot = s.includes(".");
  const hasComma = s.includes(",");

  if (hasDot && hasComma) {
    // El último separador es el decimal.
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      // CO: 1.234,56
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      // Anglosajón (COP en alertas Bancolombia): 1,234.56
      s = s.replace(/,/g, "");
    }
  } else if (hasComma && !hasDot) {
    const parts = s.split(",");
    const last = parts[parts.length - 1] ?? "";
    if (parts.length > 2 || (parts.length === 2 && last.length === 3)) {
      // miles anglosajones: 17,000 o 1,000,000
      s = parts.join("");
    } else {
      // decimal CO: 2,5 o 2,50
      s = s.replace(",", ".");
    }
  } else if (hasDot) {
    const parts = s.split(".");
    const last = parts[parts.length - 1] ?? "";
    if (parts.length > 2 || (parts.length === 2 && last.length === 3)) {
      // miles CO: 2.500.000 o 6.400
      s = parts.join("");
    }
    // else decimal: 2.5
  }

  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;

  const major = n * multiplier;
  if (currency === "COP") {
    return Math.round(major);
  }
  return Math.round(major * 100);
}
