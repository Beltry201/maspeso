import type { Debt } from "@/lib/types";

/**
 * Fecha "libre de deudas" (ADR 004, amarre 2).
 *
 * Derivación determinística, no simulador: cada deuda se proyecta en su propia
 * moneda al ritmo de su cuota actual (mínima/fija) y la fecha es el máximo.
 * Si falta cuota o tasa, se dice qué falta en vez de inventar.
 */

export type DebtFreeNeed = "cuota" | "tasa";

export type DebtFreeMissing = {
  id: string;
  label: string;
  needs: DebtFreeNeed[];
};

export type DebtFreeProjection =
  | { status: "no_debts" }
  | { status: "incomplete"; missing: DebtFreeMissing[] }
  /** La cuota de alguna deuda no cubre sus intereses: el saldo nunca baja. */
  | { status: "stalled"; labels: string[] }
  | {
      status: "ok";
      /** Meses hasta el último pago (a ritmo de cuotas actuales). */
      months: number;
      /** YYYY-MM del mes en que cae el último pago. */
      month: string;
      perDebt: Array<{ id: string; label: string; months: number }>;
    };

const MAX_MONTHS = 600;

/**
 * Tarjeta transactor: el usuario paga el saldo total cada mes ("la dejo en 0").
 * No genera intereses ni necesita cuota: se liquida con el próximo pago.
 * Se declara en `interestNote`, ej. "paga el total cada mes".
 */
export function paysInFull(note: string | null): boolean {
  if (!note) return false;
  return /pag[ao]r?\s+(?:el\s+|al\s+)?(?:total|100\s*%|completo)|la\s+dej[ao]\s+en\s+0|transactor/i.test(
    note,
  );
}

/**
 * Tasa mensual (fracción) desde `interestNote` (texto libre).
 * "2,5% mensual" → 0.025 · "28.75% anual / E.A." → efectiva mensual ·
 * sin unidad: ≤5% se lee mensual (tarjetas CO ~2–3% m.v.), más alto anual.
 * Sin número ni "sin interés" → null (desconocida).
 */
export function parseMonthlyRate(note: string | null): number | null {
  if (!note || !note.trim()) return null;
  const match = note.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (!match) {
    return /sin inter[eé]s|no (?:genera|cobra|tiene) inter[eé]s/i.test(note)
      ? 0
      : null;
  }
  const pct = Number(match[1].replace(",", "."));
  if (!Number.isFinite(pct)) return null;
  if (pct === 0) return 0;
  const isMonthly = /mensual|al mes|\bm\.?\s?v\.?\b/i.test(note);
  const isAnnual = /anual|a[ñn]o|\be\.?\s?a\.?\b/i.test(note);
  if (isMonthly) return pct / 100;
  if (isAnnual || pct > 5) return Math.pow(1 + pct / 100, 1 / 12) - 1;
  return pct / 100;
}

function monthsToPayoff(
  balanceMinor: number,
  paymentMinor: number,
  monthlyRate: number,
): number | "never" {
  let balance = balanceMinor;
  for (let month = 1; month <= MAX_MONTHS; month++) {
    balance = balance * (1 + monthlyRate) - paymentMinor;
    if (balance <= 0) return month;
  }
  return "never";
}

export function projectDebtFree(
  debts: Debt[],
  now: Date = new Date(),
): DebtFreeProjection {
  const open = debts.filter((d) => !d.archivedAt && d.balanceMinor > 0);
  if (open.length === 0) return { status: "no_debts" };

  const missing: DebtFreeMissing[] = [];
  for (const d of open) {
    if (paysInFull(d.interestNote)) continue;
    const needs: DebtFreeNeed[] = [];
    if (d.minPaymentMinor == null || d.minPaymentMinor <= 0)
      needs.push("cuota");
    if (parseMonthlyRate(d.interestNote) == null) needs.push("tasa");
    if (needs.length > 0) missing.push({ id: d.id, label: d.label, needs });
  }
  if (missing.length > 0) return { status: "incomplete", missing };

  const stalled: string[] = [];
  const perDebt: Array<{ id: string; label: string; months: number }> = [];
  for (const d of open) {
    if (paysInFull(d.interestNote)) {
      perDebt.push({ id: d.id, label: d.label, months: 1 });
      continue;
    }
    const months = monthsToPayoff(
      d.balanceMinor,
      d.minPaymentMinor!,
      parseMonthlyRate(d.interestNote)!,
    );
    if (months === "never") stalled.push(d.label);
    else perDebt.push({ id: d.id, label: d.label, months });
  }
  if (stalled.length > 0) return { status: "stalled", labels: stalled };

  const months = Math.max(...perDebt.map((p) => p.months));
  const last = new Date(now.getFullYear(), now.getMonth() + months, 1);
  const month = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}`;
  return { status: "ok", months, month, perDebt };
}

/** "2028-06" → "junio de 2028". */
export function formatDebtFreeMonth(month: string): string {
  const [year, mm] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, mm - 1, 1));
}
