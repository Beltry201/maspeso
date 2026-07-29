/**
 * Ciclos de obligaciones — fechas de vencimiento, estado del periodo,
 * ocurrencias en un mes y ventanas corte→pago de tarjetas.
 * Puro y testeable; no importa ledger/db.
 */

import {
  addDaysYmd,
  compareYmd,
  dueDateInMonth,
  parseYmd,
} from "@/lib/alerts/dates";
import type { SubscriptionCycle } from "@/lib/types";

export type PeriodStatus = "paid" | "upcoming" | "due_soon" | "overdue";

export type CycleDebtLike = {
  dueDay: number | null;
  satisfiedMonth: string | null;
};

export type CycleSubLike = {
  cycle: SubscriptionCycle;
  nextCharge: string | null;
  satisfiedMonth: string | null;
};

const DUE_SOON_DAYS = 7;

/** Avanza una fecha de cobro un ciclo (semana / mes / año). */
export function advanceChargeDate(
  ymd: string,
  cycle: SubscriptionCycle,
): string {
  const { year, month, day } = parseYmd(ymd);
  if (cycle === "weekly") return addDaysYmd(ymd, 7);
  if (cycle === "yearly") return dueDateInMonth(year + 1, month, day);
  let y = year;
  let m = month + 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return dueDateInMonth(y, m, day);
}

/** Retrocede una fecha de cobro un ciclo. */
export function rollbackChargeDate(
  ymd: string,
  cycle: SubscriptionCycle,
): string {
  const { year, month, day } = parseYmd(ymd);
  if (cycle === "weekly") return addDaysYmd(ymd, -7);
  if (cycle === "yearly") return dueDateInMonth(year - 1, month, day);
  let y = year;
  let m = month - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return dueDateInMonth(y, m, day);
}

function addMonths(year: number, month: number, delta: number): {
  year: number;
  month: number;
} {
  let y = year;
  let m = month + delta;
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  return { year: y, month: m };
}

/** Próxima fecha de vencimiento de una deuda (due_day mensual). */
export function nextDueDateDebt(
  debt: CycleDebtLike,
  todayYmd: string,
): string | null {
  if (debt.dueDay == null) return null;
  const { year, month } = parseYmd(todayYmd);
  const period = todayYmd.slice(0, 7);
  if (debt.satisfiedMonth === period) {
    const next = addMonths(year, month, 1);
    return dueDateInMonth(next.year, next.month, debt.dueDay);
  }
  return dueDateInMonth(year, month, debt.dueDay);
}

/**
 * Próxima fecha de cobro de una suscripción.
 * Tras marcar pagada, next_charge ya apunta al siguiente ciclo.
 */
export function nextDueDateSub(
  sub: CycleSubLike,
  _todayYmd?: string,
): string | null {
  return sub.nextCharge;
}

export function nextDueDate(
  kind: "debt" | "subscription",
  entity: CycleDebtLike | CycleSubLike,
  todayYmd: string,
): string | null {
  if (kind === "debt") return nextDueDateDebt(entity as CycleDebtLike, todayYmd);
  return nextDueDateSub(entity as CycleSubLike, todayYmd);
}

/** Días entre a y b (b - a). */
export function daysBetween(aYmd: string, bYmd: string): number {
  const a = parseYmd(aYmd);
  const b = parseYmd(bYmd);
  const ms =
    Date.UTC(b.year, b.month - 1, b.day) -
    Date.UTC(a.year, a.month - 1, a.day);
  return Math.round(ms / 86_400_000);
}

export function periodStatus(
  opts: {
    satisfiedMonth: string | null;
    dueYmd: string | null;
    todayYmd: string;
  },
): PeriodStatus {
  const period = opts.todayYmd.slice(0, 7);
  if (opts.satisfiedMonth === period) return "paid";
  if (opts.dueYmd == null) return "upcoming";
  const delta = daysBetween(opts.todayYmd, opts.dueYmd);
  if (delta < 0) return "overdue";
  if (delta <= DUE_SOON_DAYS) return "due_soon";
  return "upcoming";
}

/**
 * Ocurrencias proyectadas de una deuda en un mes (YYYY-MM).
 * Una por mes si hay dueDay. Si el mes está satisfied y es el mes visto, se marca paid.
 */
export function occurrencesInMonthDebt(
  debt: CycleDebtLike,
  year: number,
  month: number,
): { ymd: string; paid: boolean }[] {
  if (debt.dueDay == null) return [];
  const ymd = dueDateInMonth(year, month, debt.dueDay);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  return [{ ymd, paid: debt.satisfiedMonth === period }];
}

/**
 * Ocurrencias de una suscripción en un mes.
 * weekly → varias; monthly → una si cae en el mes; yearly → solo su mes.
 */
export function occurrencesInMonthSub(
  sub: CycleSubLike,
  year: number,
  month: number,
): { ymd: string; paid: boolean }[] {
  if (sub.nextCharge == null) return [];
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const monthStart = `${period}-01`;
  const dim = dueDateInMonth(year, month, 31).slice(-2);
  const monthEnd = `${period}-${dim}`;
  const paid = sub.satisfiedMonth === period;

  if (sub.cycle === "yearly") {
    const charge = parseYmd(sub.nextCharge);
    // Proyectar: si next_charge es de un año distinto, igual puede caer el mismo mes/día.
    const projected = dueDateInMonth(year, charge.month, charge.day);
    if (projected.slice(0, 7) !== period) return [];
    // Solo si el ancla es este año o ya pasó / viene (misma fecha anual).
    return [{ ymd: projected, paid }];
  }

  if (sub.cycle === "monthly") {
    const charge = parseYmd(sub.nextCharge);
    const projected = dueDateInMonth(year, month, charge.day);
    return [{ ymd: projected, paid }];
  }

  // weekly: caminar desde next_charge hacia atrás/adelante para cubrir el mes.
  const out: { ymd: string; paid: boolean }[] = [];
  let cursor = sub.nextCharge;
  // Retroceder hasta antes del mes
  while (compareYmd(cursor, monthStart) > 0) {
    cursor = addDaysYmd(cursor, -7);
  }
  while (compareYmd(cursor, monthStart) < 0) {
    cursor = addDaysYmd(cursor, 7);
  }
  while (compareYmd(cursor, monthEnd) <= 0) {
    out.push({ ymd: cursor, paid });
    cursor = addDaysYmd(cursor, 7);
  }
  return out;
}

export type CardWindow = {
  closeYmd: string;
  dueYmd: string;
  /** Días YYYY-MM-DD inclusivos entre corte y pago. */
  days: string[];
};

/**
 * Ventana corte→pago cuyo pago cae en (year, month).
 * Si corte > pago → el corte es del mes anterior.
 */
export function cardWindow(
  statementCloseDay: number,
  paymentDueDay: number,
  year: number,
  month: number,
): CardWindow {
  const dueYmd = dueDateInMonth(year, month, paymentDueDay);
  let closeYmd: string;
  if (statementCloseDay <= paymentDueDay) {
    closeYmd = dueDateInMonth(year, month, statementCloseDay);
  } else {
    const prev = addMonths(year, month, -1);
    closeYmd = dueDateInMonth(prev.year, prev.month, statementCloseDay);
  }
  const days: string[] = [];
  let cursor = closeYmd;
  while (compareYmd(cursor, dueYmd) <= 0) {
    days.push(cursor);
    cursor = addDaysYmd(cursor, 1);
  }
  return { closeYmd, dueYmd, days };
}

/**
 * Ventanas que intersectan el mes visto: la que paga este mes
 * y, si el corte es este mes y el pago el siguiente, esa franja parcial.
 */
export function cardWindowsForMonth(
  statementCloseDay: number,
  paymentDueDay: number,
  year: number,
  month: number,
): CardWindow[] {
  const windows: CardWindow[] = [cardWindow(statementCloseDay, paymentDueDay, year, month)];
  // Si corte > pago, también hay una ventana que abre este mes y cierra el siguiente.
  if (statementCloseDay > paymentDueDay) {
    const next = addMonths(year, month, 1);
    windows.push(
      cardWindow(statementCloseDay, paymentDueDay, next.year, next.month),
    );
  }
  return windows;
}

/** Formatea YYYY-MM-DD → "12 jul" en es-CO. */
export function formatShortDay(ymd: string): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

/** Label relativo: "en 4 días" / "hoy" / "venció hace 3 días". */
export function relativeDueLabel(dueYmd: string, todayYmd: string): string {
  const delta = daysBetween(todayYmd, dueYmd);
  if (delta === 0) return "hoy";
  if (delta === 1) return "mañana";
  if (delta > 1) return `en ${delta} días`;
  if (delta === -1) return "venció ayer";
  return `venció hace ${Math.abs(delta)} días`;
}
