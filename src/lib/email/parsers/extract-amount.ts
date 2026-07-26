import { parseAmountToMinor } from "../../parse-amount";

/**
 * Captura montos con $ en COP: estilo CO (6.400,00) o anglosajón (307,433.91).
 * Ambos son pesos; Bancolombia mezcla los separadores en alertas.
 */
export const EMAIL_AMOUNT_RE =
  /\$\s*((?:\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{1,2})?)/i;

export function extractEmailAmount(text: string): number | null {
  const m = text.match(EMAIL_AMOUNT_RE);
  if (!m?.[1]) return null;
  return parseAmountToMinor(m[1].replace(/\s/g, ""), "COP");
}
