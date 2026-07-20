import type { Currency } from "./types";

/**
 * Parsea montos en español CO: "2.500.000", "2500000", "2,5M", "$1.200.000".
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

  // 2.500.000 or 2,5
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");

  if (hasDot && hasComma) {
    // 1.234,56 → EU
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma && !hasDot) {
    s = s.replace(",", ".");
  } else if (hasDot) {
    const parts = s.split(".");
    const last = parts[parts.length - 1] ?? "";
    if (parts.length > 2 || (parts.length === 2 && last.length === 3)) {
      // thousands separators: 2.500.000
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
