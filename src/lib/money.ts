/** Formatea montos en unidades menores → display (COP sin decimales). */
export function formatMoney(
  amountMinor: number,
  currency: "COP" | "USD" | "MXN" = "COP",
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
