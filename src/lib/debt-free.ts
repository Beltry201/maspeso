import type { Debt, PaymentStrategy } from "@/lib/types";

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
  return /pag[ao]r?\s+(?:el\s+|al\s+)?(?:total|100\s*%|completo)|pag[ao]\s+completa|siempre\s+la\s+pag[ao]\s+completa|la\s+dej[ao]\s+en\s+0|transactor/i.test(
    note,
  );
}

/**
 * Transactor: nota "paga el total", paymentStrategy full, o tarjeta con
 * pago mínimo $0 declarado (extracto) — se liquida con el próximo pago.
 */
export function isDebtTransactor(
  debt: Pick<Debt, "interestNote" | "instrumentId" | "kind" | "minPaymentMinor">,
  strategies: Record<string, PaymentStrategy | null> = {},
): boolean {
  if (paysInFull(debt.interestNote)) return true;
  if (debt.instrumentId && strategies[debt.instrumentId] === "full") {
    return true;
  }
  if (debt.kind === "credit_card" && debt.minPaymentMinor === 0) return true;
  return false;
}

/**
 * Si ya era transactor y llega una tasa usable sin marca de pago total,
 * conserva ambas en la nota (la tasa no debe borrar el hábito).
 */
export function mergeInterestNote(
  current: string | null,
  incoming: string | null,
): string | null {
  if (incoming == null) return null;
  const next = incoming.trim();
  if (!next) return null;
  if (paysInFull(next)) return next;
  if (paysInFull(current) && parseMonthlyRate(next) != null) {
    return `${next} · paga el total cada mes`;
  }
  return next;
}

/**
 * Tasa mensual (fracción) desde `interestNote` (texto libre).
 * "2,5% mensual" → 0.025 · "28.75% anual / E.A." → efectiva mensual ·
 * sin unidad: ≤5% se lee mensual (tarjetas CO ~2–3% m.v.), más alto anual.
 * "0% mensual" / "sin interés" / "interés fijo incluido" → 0.
 * Interés fijo de contrato: "interés fijo 22494 en 24 meses sobre 80000"
 * → (I/P)/N (tasa plana mensual equivalente, para proyección y avalanche).
 * Sin número ni patrón reconocido → null (desconocida).
 */
export function parseMonthlyRate(note: string | null): number | null {
  if (!note || !note.trim()) return null;
  const n = note.trim();

  // Porcentaje explícito (incluye "0% de interés").
  const match = n.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (match) {
    const pct = Number(match[1].replace(",", "."));
    if (!Number.isFinite(pct)) return null;
    if (pct === 0) return 0;
    const isMonthly = /mensual|al mes|\bm\.?\s?v\.?\b/i.test(n);
    const isAnnual = /anual|a[ñn]o|\be\.?\s?a\.?\b/i.test(n);
    if (isMonthly) return pct / 100;
    if (isAnnual || pct > 5) return Math.pow(1 + pct / 100, 1 / 12) - 1;
    return pct / 100;
  }

  // Cero / sin interés (sin símbolo %).
  if (
    /sin\s+inter[eé]s|no\s+(?:genera|cobra|tiene)\s+inter[eé]s|cero\s+inter[eé]s|inter[eé]s\s*[:=]?\s*0(?:\D|$)|0\s+inter[eé]s|inter[eé]s\s+fijo\s+incluido|incluido\s+en\s+(?:la\s+)?cuota/i.test(
      n,
    )
  ) {
    return 0;
  }

  // Interés fijo de contrato (capital + interés total + plazo) → tasa plana mensual.
  const flat = parseFlatInterest(n);
  if (flat != null) return flat;

  return null;
}

/** Parsea montos tipo 22.494 / 22494 / 22,494.50 (sin asumir decimales de divisa). */
function parseLooseAmount(raw: string): number | null {
  const t = raw.trim();
  // 22.494.00 o 22,494.00 (miles + decimales)
  if (/^\d{1,3}([.,]\d{3})+([.,]\d{1,2})?$/.test(t)) {
    const normalized = t.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * "interés fijo 22494 en 24 meses sobre 80000"
 * "capital 80000 + interés 22494 en 24 meses"
 * Prosa de contrato: "monto de $80,000" + "interés de $22,494" + "24 meses"
 * → (interés/capital)/meses
 */
function parseFlatInterest(note: string): number | null {
  const a = note.match(
    /inter[eé]s\s+(?:fijo\s+)?(?:de\s+)?\$?\s*([\d.,]+)\s*(?:pesos|mxn|cop|usd)?[\s\S]{0,48}?(\d+)\s*meses[\s\S]{0,64}?(?:sobre|capital|monto)\s*(?:de\s+|del\s+)?\$?\s*([\d.,]+)/i,
  );
  if (a) {
    const rate = flatRate(a[1], a[3], a[2]);
    if (rate != null) return rate;
  }

  const b = note.match(
    /(?:capital|monto)\s*(?:de\s+)?\$?\s*([\d.,]+)[\s\S]{0,80}?inter[eé]s\s+(?:fijo\s+)?(?:de\s+)?\$?\s*([\d.,]+)[\s\S]{0,48}?(\d+)\s*meses/i,
  );
  if (b) {
    const rate = flatRate(b[2], b[1], b[3]);
    if (rate != null) return rate;
  }

  // Prosa suelta de contrato (campos en cualquier orden dentro del mismo note).
  const interestHit = note.match(
    /inter[eé]s\s+(?:fijo\s+)?(?:de\s+)?\$?\s*([\d.,]+)/i,
  );
  const principalHit = note.match(
    /(?:monto|capital)\s*(?:de\s+|del\s+)?\$?\s*([\d.,]+)/i,
  );
  const monthsHit = note.match(/(\d+)\s*meses/i);
  if (interestHit && principalHit && monthsHit) {
    const rate = flatRate(interestHit[1], principalHit[1], monthsHit[1]);
    if (rate != null) return rate;
  }

  return null;
}

function flatRate(
  interestRaw: string,
  principalRaw: string,
  monthsRaw: string,
): number | null {
  const interest = parseLooseAmount(interestRaw);
  const principal = parseLooseAmount(principalRaw);
  const months = Number(monthsRaw);
  if (
    interest == null ||
    principal == null ||
    !(principal > 0) ||
    !(months > 0) ||
    !Number.isFinite(months)
  ) {
    return null;
  }
  // Evitar confundir el 3% de mora con el interés total del contrato:
  // si "interés" es un % pequeño ya lo manejó el matcher de %; aquí son montos.
  if (interest > 0 && interest < 100 && principal > 1000) {
    // Podría ser un % mal etiquetado; no inventar.
    return null;
  }
  return interest / principal / months;
}

/**
 * Nota parseable a partir de un contrato con interés fijo total.
 * Ej: capital 80000, interés 22494, 24 meses → "1.17% mensual (interés fijo 22494 en 24 meses sobre 80000)"
 */
export function interestNoteFromFlatContract(input: {
  principalMajor: number;
  interestMajor: number;
  months: number;
}): string | null {
  const { principalMajor, interestMajor, months } = input;
  if (!(principalMajor > 0 && months > 0 && interestMajor >= 0)) return null;
  if (interestMajor === 0) return "0% mensual (sin interés)";
  const pct = (interestMajor / principalMajor / months) * 100;
  const rounded = Math.round(pct * 100) / 100;
  return `${rounded}% mensual (interés fijo ${interestMajor} en ${months} meses sobre ${principalMajor})`;
}

/** True si la nota declara tasa usable (incl. 0 / fijo / transactor). */
export function hasUsableInterestNote(note: string | null): boolean {
  if (paysInFull(note)) return true;
  return parseMonthlyRate(note) != null;
}

export function monthsToPayoff(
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
  strategies: Record<string, PaymentStrategy | null> = {},
): DebtFreeProjection {
  const open = debts.filter((d) => !d.archivedAt && d.balanceMinor > 0);
  if (open.length === 0) return { status: "no_debts" };

  const missing: DebtFreeMissing[] = [];
  for (const d of open) {
    if (isDebtTransactor(d, strategies)) continue;
    const needs: DebtFreeNeed[] = [];
    // null = desconocida. 0 es un valor declarado (pago mínimo $0 / sin cuota fija).
    if (d.minPaymentMinor == null) needs.push("cuota");
    if (!hasUsableInterestNote(d.interestNote)) needs.push("tasa");
    if (needs.length > 0) missing.push({ id: d.id, label: d.label, needs });
  }
  if (missing.length > 0) return { status: "incomplete", missing };

  const stalled: string[] = [];
  const perDebt: Array<{ id: string; label: string; months: number }> = [];
  for (const d of open) {
    if (isDebtTransactor(d, strategies)) {
      perDebt.push({ id: d.id, label: d.label, months: 1 });
      continue;
    }
    // Cuota 0 sin ser transactor: el saldo no baja con tasa > 0.
    const payment = d.minPaymentMinor ?? 0;
    if (payment <= 0) {
      stalled.push(d.label);
      continue;
    }
    const months = monthsToPayoff(
      d.balanceMinor,
      payment,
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
