/**
 * Plan de pagos — reparte lo libre con avalanche y proyecta fecha libre de deudas.
 * Spec: docs/domains/payment-plan.md
 */
import {
  formatDebtFreeMonth,
  monthsToPayoff,
  parseMonthlyRate,
  paysInFull,
  projectDebtFree,
  type DebtFreeMissing,
} from "@/lib/debt-free";
import { convertMinor, toBaseMinor, type FxRates } from "@/lib/money";
import { pickHeroGoal } from "@/lib/money-picture";
import type {
  Currency,
  Debt,
  Goal,
  HeroGoal,
  MoneyPicture,
  PaymentPlanMode,
  PaymentPlanRow,
  PaymentStrategy,
} from "@/lib/types";

const MAX_MONTHS = 600;
const DEFAULT_RATES: FxRates = { USDCOP: 4000, MXNCOP: 220 };

export type PlanAttackReason =
  | "priority"
  | "interest"
  | "no_interest"
  | "unknown_rate"
  | "transactor"
  | "minimum_only";

export type PlanAllocationLine = {
  debtId: string;
  label: string;
  amountMinor: number;
  amountCop: number;
  currency: Currency;
  baseMinor: number;
  extraMinor: number;
  monthlyRate: number | null;
  reason: PlanAttackReason;
  reasonLabel: string;
  months: number | null;
};

export type PlanCurvePoint = {
  monthIndex: number;
  /** YYYY-MM */
  month: string;
  balanceCop: number;
  /** Saldo restante por deuda (COP). */
  byDebt: Record<string, number>;
};

/** Colores de serie por orden de ataque (CSS vars en index.css). */
export function planDebtColor(index: number): string {
  return `var(--plan-debt-${(index % 6) + 1})`;
}

export type PaymentPlanComputeInput = {
  debts: Debt[];
  picture: MoneyPicture;
  goals: Goal[];
  strategies?: Record<string, PaymentStrategy | null>;
  stored: PaymentPlanRow | null;
  rates?: FxRates;
  now?: Date;
  /** Gasto real del mes en COP (extractos) — solo contexto híbrido. */
  realExpenseCopThisMonth?: number | null;
};

export type PaymentPlanSnapshot =
  | { status: "no_mode" }
  | { status: "no_debts"; mode: PaymentPlanMode }
  | { status: "no_income"; mode: PaymentPlanMode }
  | {
      status: "incomplete";
      mode: PaymentPlanMode;
      missing: DebtFreeMissing[];
    }
  | {
      status: "stalled";
      mode: PaymentPlanMode;
      labels: string[];
    }
  | {
      status: "ok";
      mode: PaymentPlanMode;
      lockedAt: string | null;
      needsRecalc: boolean;
      /** Ids priorizados por el usuario (antes del avalanche). */
      priorityDebtIds: string[];
      livingBufferCop: number;
      livingBufferIsDefault: boolean;
      incomeCop: number;
      obligationsCop: number;
      committedGoalsCop: number;
      freeAfterObligationsCop: number;
      freeForAttackCop: number;
      attackBudgetCop: number;
      leftoverCop: number;
      allocations: PlanAllocationLine[];
      months: number;
      month: string;
      monthLabel: string;
      monthsSaved: number | null;
      curve: PlanCurvePoint[];
      baselineCurve: PlanCurvePoint[];
      goalSuggestion: { goal: HeroGoal; amountCop: number } | null;
      realDeviation: {
        realExpenseCop: number;
        plannedOutflowCop: number;
        deltaCop: number;
      } | null;
    };

function reasonLabel(reason: PlanAttackReason): string {
  switch (reason) {
    case "priority":
      return "Tu prioridad — primero";
    case "interest":
      return "Interés alto — primero";
    case "no_interest":
      return "Sin interés — después";
    case "unknown_rate":
      return "Sin tasa aún — al final";
    case "transactor":
      return "La dejas en 0 cada mes";
    case "minimum_only":
      return "Cuota mínima";
  }
}

function isTransactor(
  debt: Debt,
  strategies: Record<string, PaymentStrategy | null>,
): boolean {
  if (paysInFull(debt.interestNote)) return true;
  if (debt.instrumentId) return strategies[debt.instrumentId] === "full";
  return false;
}

function basePayment(
  debt: Debt,
  strategies: Record<string, PaymentStrategy | null>,
): number {
  if (isTransactor(debt, strategies)) return debt.balanceMinor;
  return Math.max(0, debt.minPaymentMinor ?? 0);
}

type Ranked = {
  debt: Debt;
  rate: number | null;
  reason: PlanAttackReason;
};

/** Orden: prioridades del usuario primero, luego avalanche por tasa. */
export function rankDebtsForAttack(
  debts: Debt[],
  strategies: Record<string, PaymentStrategy | null> = {},
  priorityDebtIds: string[] = [],
): Ranked[] {
  const open = debts.filter((d) => !d.archivedAt && d.balanceMinor > 0);
  const byId = new Map(open.map((d) => [d.id, d]));

  const classify = (debt: Debt): Ranked => {
    if (isTransactor(debt, strategies)) {
      return { debt, rate: 0, reason: "transactor" };
    }
    const rate = parseMonthlyRate(debt.interestNote);
    if (rate == null) {
      return { debt, rate: null, reason: "unknown_rate" };
    }
    if (rate === 0) {
      return { debt, rate: 0, reason: "no_interest" };
    }
    return { debt, rate, reason: "interest" };
  };

  const priority: Ranked[] = [];
  const seen = new Set<string>();
  for (const id of priorityDebtIds) {
    const debt = byId.get(id);
    if (!debt || seen.has(id)) continue;
    seen.add(id);
    const row = classify(debt);
    priority.push({ ...row, reason: "priority" });
  }

  const rest: Ranked[] = open
    .filter((d) => !seen.has(d.id))
    .map(classify);

  const tier = (r: Ranked): number => {
    if (r.reason === "interest") return 0;
    if (r.reason === "transactor") return 1;
    if (r.reason === "no_interest") return 2;
    return 3;
  };

  rest.sort((a, b) => {
    const ta = tier(a);
    const tb = tier(b);
    if (ta !== tb) return ta - tb;
    if (ta === 0) {
      const ra = a.rate ?? 0;
      const rb = b.rate ?? 0;
      if (rb !== ra) return rb - ra;
    }
    const da = a.debt.dueDay ?? 99;
    const db = b.debt.dueDay ?? 99;
    if (da !== db) return da - db;
    return b.debt.balanceMinor - a.debt.balanceMinor;
  });

  return [...priority, ...rest];
}

function monthKey(now: Date, offset: number): string {
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function projectWithPayments(
  debts: Debt[],
  paymentById: Map<string, number>,
  rates: FxRates,
  base: Currency,
  now: Date,
): {
  months: number | "never" | "stalled";
  stalledLabels: string[];
  curve: PlanCurvePoint[];
  perDebtMonths: Map<string, number>;
} {
  type State = {
    id: string;
    label: string;
    balance: number;
    rate: number;
    payment: number;
    currency: Currency;
  };

  const states: State[] = [];
  for (const d of debts) {
    if (d.archivedAt || d.balanceMinor <= 0) continue;
    const payment = paymentById.get(d.id) ?? 0;
    const rate = paysInFull(d.interestNote)
      ? 0
      : (parseMonthlyRate(d.interestNote) ?? 0);
    states.push({
      id: d.id,
      label: d.label,
      balance: d.balanceMinor,
      rate,
      payment,
      currency: d.currency,
    });
  }

  const byDebtCop = (): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const st of states) {
      out[st.id] = Math.max(
        0,
        Math.round(toBaseMinor(st.balance, st.currency, base, rates)),
      );
    }
    return out;
  };

  const totalCop = (byDebt: Record<string, number>) =>
    Math.max(
      0,
      Object.values(byDebt).reduce((s, v) => s + v, 0),
    );

  const snapshotPoint = (monthIndex: number): PlanCurvePoint => {
    const byDebt = byDebtCop();
    return {
      monthIndex,
      month: monthKey(now, monthIndex),
      balanceCop: totalCop(byDebt),
      byDebt,
    };
  };

  const curve: PlanCurvePoint[] = [snapshotPoint(0)];
  const perDebtMonths = new Map<string, number>();
  const stalledLabels: string[] = [];

  for (const st of states) {
    if (st.payment <= 0) {
      stalledLabels.push(st.label);
      continue;
    }
    if (monthsToPayoff(st.balance, st.payment, st.rate) === "never") {
      stalledLabels.push(st.label);
    }
  }
  if (stalledLabels.length > 0) {
    return { months: "stalled", stalledLabels, curve, perDebtMonths };
  }

  let maxMonths = 0;
  for (let month = 1; month <= MAX_MONTHS; month++) {
    let anyWasOpen = false;
    for (const st of states) {
      if (st.balance <= 0) continue;
      anyWasOpen = true;
      st.balance = st.balance * (1 + st.rate) - st.payment;
      if (st.balance <= 0) {
        st.balance = 0;
        if (!perDebtMonths.has(st.id)) perDebtMonths.set(st.id, month);
      }
    }
    curve.push(snapshotPoint(month));
    if (!anyWasOpen || states.every((st) => st.balance <= 0)) {
      maxMonths = month;
      break;
    }
    maxMonths = month;
  }

  if (states.some((st) => st.balance > 0)) {
    return { months: "never", stalledLabels: [], curve, perDebtMonths };
  }

  return {
    months: Math.max(1, maxMonths),
    stalledLabels: [],
    curve,
    perDebtMonths,
  };
}

/**
 * Reserva para vivir. Si el usuario no fijó una, default = mitad de lo libre
 * (tras obligaciones y metas comprometidas) — no vaciar la vida en abonos extra.
 */
export function resolveLivingBuffer(
  freeForAttackCop: number,
  stored: number | null | undefined,
): { buffer: number; isDefault: boolean } {
  const free = Math.max(0, freeForAttackCop);
  if (stored != null && Number.isFinite(stored) && stored >= 0) {
    return { buffer: Math.min(Math.round(stored), free), isDefault: false };
  }
  return { buffer: Math.round(free * 0.5), isDefault: true };
}

function committedGoalsCop(
  goals: Goal[],
  base: Currency,
  rates: FxRates,
): number {
  return goals
    .filter((g) => g.status === "active" && g.planMonthlyMinor != null)
    .reduce(
      (s, g) =>
        s + toBaseMinor(g.planMonthlyMinor!, g.currency, base, rates),
      0,
    );
}

function allocateLive(
  debts: Debt[],
  strategies: Record<string, PaymentStrategy | null>,
  freeForAttackCop: number,
  rates: FxRates,
  base: Currency,
  priorityDebtIds: string[] = [],
): {
  paymentById: Map<string, number>;
  lines: Omit<PlanAllocationLine, "months">[];
  leftoverCop: number;
} {
  const ranked = rankDebtsForAttack(debts, strategies, priorityDebtIds);
  const paymentById = new Map<string, number>();
  const lines: Omit<PlanAllocationLine, "months">[] = [];

  for (const { debt, rate, reason } of ranked) {
    const basePay = basePayment(debt, strategies);
    paymentById.set(debt.id, basePay);
    const displayReason: PlanAttackReason =
      reason === "priority"
        ? "priority"
        : reason === "transactor"
          ? "transactor"
          : "minimum_only";
    lines.push({
      debtId: debt.id,
      label: debt.label,
      amountMinor: basePay,
      amountCop: toBaseMinor(basePay, debt.currency, base, rates),
      currency: debt.currency,
      baseMinor: basePay,
      extraMinor: 0,
      monthlyRate: rate,
      reason: displayReason,
      reasonLabel: reasonLabel(displayReason),
    });
  }

  let extraPool = Math.max(0, freeForAttackCop);

  for (const { debt, reason } of ranked) {
    if (extraPool <= 0) break;
    if (isTransactor(debt, strategies)) continue;

    const current = paymentById.get(debt.id) ?? 0;
    const remaining = Math.max(0, debt.balanceMinor - current);
    if (remaining <= 0) continue;

    const remainingCop = toBaseMinor(remaining, debt.currency, base, rates);
    const extraCop = Math.min(extraPool, remainingCop);
    if (extraCop <= 0) continue;

    const add = Math.min(
      remaining,
      Math.max(0, convertMinor(extraCop, base, debt.currency, rates)),
    );
    if (add <= 0) continue;

    const newPay = current + add;
    paymentById.set(debt.id, newPay);
    const addCop = toBaseMinor(add, debt.currency, base, rates);
    extraPool -= addCop;

    const line = lines.find((l) => l.debtId === debt.id);
    if (line) {
      line.amountMinor = newPay;
      line.amountCop = toBaseMinor(newPay, debt.currency, base, rates);
      line.extraMinor = add;
      line.reason = reason;
      line.reasonLabel = reasonLabel(reason);
    }
  }

  return {
    paymentById,
    lines,
    leftoverCop: Math.max(0, Math.round(extraPool)),
  };
}

function fixedNeedsRecalc(
  stored: PaymentPlanRow,
  debts: Debt[],
  strategies: Record<string, PaymentStrategy | null>,
): boolean {
  const open = debts.filter((d) => !d.archivedAt && d.balanceMinor > 0);
  const openIds = new Set(open.map((d) => d.id));
  const allocById = new Map(
    stored.allocations.map((a) => [a.debtId, a.amountMinor]),
  );
  for (const id of openIds) {
    if (!allocById.has(id)) return true;
  }
  // Cuota mínima subió por encima de lo congelado → hay que recalcular.
  for (const d of open) {
    const locked = allocById.get(d.id);
    if (locked == null) continue;
    const base = basePayment(d, strategies);
    if (base > locked) return true;
  }
  const pace = projectDebtFree(debts);
  return pace.status === "incomplete";
}

/**
 * Calcula el snapshot del plan. Si mode es null → no_mode.
 * En fixed usa allocations persistidas; en live recalcula avalanche.
 */
export function computePaymentPlan(
  input: PaymentPlanComputeInput,
): PaymentPlanSnapshot {
  const rates = input.rates ?? DEFAULT_RATES;
  const now = input.now ?? new Date();
  const strategies = input.strategies ?? {};
  const mode = input.stored?.mode ?? null;

  if (mode == null) return { status: "no_mode" };

  const open = input.debts.filter((d) => !d.archivedAt && d.balanceMinor > 0);
  if (open.length === 0) return { status: "no_debts", mode };

  const picture = input.picture;
  const base = picture.baseCurrency;

  if (!picture.hasIncome || picture.freeThisMonthCop == null) {
    return { status: "no_income", mode };
  }

  const pace = projectDebtFree(open, now);
  if (pace.status === "incomplete") {
    return { status: "incomplete", mode, missing: pace.missing };
  }

  const goalsCommitted = committedGoalsCop(input.goals, base, rates);
  const freeAfterObligations = picture.freeThisMonthCop;
  const freeForAttack = Math.max(0, freeAfterObligations - goalsCommitted);
  const priorityDebtIds = input.stored?.priorityDebtIds ?? [];
  const { buffer: livingBuffer, isDefault: livingBufferIsDefault } =
    resolveLivingBuffer(freeForAttack, input.stored?.livingBufferCop);
  const attackBudget = Math.max(0, freeForAttack - livingBuffer);

  let paymentById: Map<string, number>;
  let lines: Omit<PlanAllocationLine, "months">[];
  let leftoverCop: number;
  let lockedAt: string | null = null;
  let needsRecalc = false;
  let goalSuggestion: { goal: HeroGoal; amountCop: number } | null = null;

  if (mode === "fixed" && input.stored && input.stored.allocations.length > 0) {
    lockedAt = input.stored.lockedAt;
    needsRecalc = fixedNeedsRecalc(input.stored, open, strategies);
    paymentById = new Map();
    lines = [];
    const ranked = rankDebtsForAttack(open, strategies, priorityDebtIds);
    const reasonById = new Map(ranked.map((r) => [r.debt.id, r]));

    for (const alloc of input.stored.allocations) {
      const debt = open.find((d) => d.id === alloc.debtId);
      if (!debt) continue;
      paymentById.set(debt.id, alloc.amountMinor);
      const rankedHit = reasonById.get(debt.id);
      const basePay = basePayment(debt, strategies);
      const extra = Math.max(0, alloc.amountMinor - basePay);
      const reason: PlanAttackReason =
        rankedHit?.reason === "priority"
          ? "priority"
          : extra > 0
            ? (rankedHit?.reason ?? "interest")
            : isTransactor(debt, strategies)
              ? "transactor"
              : "minimum_only";
      lines.push({
        debtId: debt.id,
        label: debt.label,
        amountMinor: alloc.amountMinor,
        amountCop: toBaseMinor(alloc.amountMinor, debt.currency, base, rates),
        currency: debt.currency,
        baseMinor: basePay,
        extraMinor: extra,
        monthlyRate: rankedHit?.rate ?? parseMonthlyRate(debt.interestNote),
        reason,
        reasonLabel: reasonLabel(reason),
      });
    }

    for (const debt of open) {
      if (paymentById.has(debt.id)) continue;
      const basePay = basePayment(debt, strategies);
      paymentById.set(debt.id, basePay);
      const isPri = priorityDebtIds.includes(debt.id);
      lines.push({
        debtId: debt.id,
        label: debt.label,
        amountMinor: basePay,
        amountCop: toBaseMinor(basePay, debt.currency, base, rates),
        currency: debt.currency,
        baseMinor: basePay,
        extraMinor: 0,
        monthlyRate: parseMonthlyRate(debt.interestNote),
        reason: isPri
          ? "priority"
          : isTransactor(debt, strategies)
            ? "transactor"
            : "minimum_only",
        reasonLabel: reasonLabel(
          isPri
            ? "priority"
            : isTransactor(debt, strategies)
              ? "transactor"
              : "minimum_only",
        ),
      });
      needsRecalc = true;
    }

    const extrasCop = lines.reduce(
      (s, l) =>
        s + toBaseMinor(Math.max(0, l.extraMinor), l.currency, base, rates),
      0,
    );
    leftoverCop = Math.max(0, Math.round(freeForAttack - extrasCop));
    // Plan fijo viejo que metía 100% del libre en extras: pedir recalcular
    // para respetar la reserva de vivir.
    if (extrasCop > attackBudget + 1) {
      needsRecalc = true;
    }

    if (input.stored.goalId && input.stored.goalAmountMinor != null) {
      const g = input.goals.find((x) => x.id === input.stored!.goalId);
      if (g && g.status === "active") {
        const amountCop = toBaseMinor(
          input.stored.goalAmountMinor,
          g.currency,
          base,
          rates,
        );
        goalSuggestion = {
          goal: {
            id: g.id,
            title: g.title,
            targetAmountMinor: g.targetAmountMinor,
            savedMinor: g.savedMinor,
            currency: g.currency,
            progress:
              g.targetAmountMinor > 0
                ? g.savedMinor / g.targetAmountMinor
                : 0,
            planMonthlyMinor: g.planMonthlyMinor,
            deadline: g.deadline,
          },
          amountCop,
        };
        leftoverCop = Math.max(0, leftoverCop - amountCop);
      }
    }
  } else {
    const live = allocateLive(
      open,
      strategies,
      attackBudget,
      rates,
      base,
      priorityDebtIds,
    );
    paymentById = live.paymentById;
    lines = live.lines;
    leftoverCop = livingBuffer + live.leftoverCop;

    const hero = pickHeroGoal(input.goals);
    if (hero && leftoverCop > livingBuffer) {
      const fromAttackSlack = leftoverCop - livingBuffer;
      const want =
        hero.planMonthlyMinor != null
          ? toBaseMinor(hero.planMonthlyMinor, hero.currency, base, rates)
          : fromAttackSlack;
      const amountCop = Math.min(fromAttackSlack, Math.max(0, want));
      if (amountCop > 0) {
        goalSuggestion = { goal: hero, amountCop };
        leftoverCop -= amountCop;
      }
    }
  }

  const projected = projectWithPayments(
    open,
    paymentById,
    rates,
    base,
    now,
  );

  if (projected.months === "stalled") {
    return { status: "stalled", mode, labels: projected.stalledLabels };
  }
  if (projected.months === "never") {
    return {
      status: "stalled",
      mode,
      labels: open.map((d) => d.label),
    };
  }

  const allocations: PlanAllocationLine[] = lines.map((l) => ({
    ...l,
    months: projected.perDebtMonths.get(l.debtId) ?? null,
  }));

  const order = rankDebtsForAttack(open, strategies, priorityDebtIds).map(
    (r) => r.debt.id,
  );
  allocations.sort(
    (a, b) => order.indexOf(a.debtId) - order.indexOf(b.debtId),
  );

  const months = projected.months;
  const last = new Date(now.getFullYear(), now.getMonth() + months, 1);
  const month = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}`;

  let monthsSaved: number | null = null;
  if (pace.status === "ok") {
    monthsSaved = Math.max(0, pace.months - months);
  }

  const baselineCurve =
    pace.status === "ok"
      ? (() => {
          const mins = new Map<string, number>();
          for (const d of open) {
            mins.set(d.id, basePayment(d, strategies));
          }
          const b = projectWithPayments(open, mins, rates, base, now);
          return b.months === "stalled" || b.months === "never" ? [] : b.curve;
        })()
      : [];

  const plannedOutflowCop =
    picture.obligationsMonthCop +
    allocations.reduce((s, l) => s + toBaseMinor(l.extraMinor, l.currency, base, rates), 0) +
    (goalSuggestion?.amountCop ?? 0);

  let realDeviation: PaymentPlanSnapshot & { status: "ok" } extends never
    ? never
    : {
        realExpenseCop: number;
        plannedOutflowCop: number;
        deltaCop: number;
      } | null = null;

  if (
    input.realExpenseCopThisMonth != null &&
    input.realExpenseCopThisMonth > 0
  ) {
    realDeviation = {
      realExpenseCop: input.realExpenseCopThisMonth,
      plannedOutflowCop,
      deltaCop: input.realExpenseCopThisMonth - plannedOutflowCop,
    };
  }

  return {
    status: "ok",
    mode,
    lockedAt,
    needsRecalc,
    priorityDebtIds,
    livingBufferCop: livingBuffer,
    livingBufferIsDefault,
    incomeCop: picture.incomeMonthCop,
    obligationsCop: picture.obligationsMonthCop,
    committedGoalsCop: goalsCommitted,
    freeAfterObligationsCop: freeAfterObligations,
    freeForAttackCop: freeForAttack,
    attackBudgetCop: attackBudget,
    leftoverCop: Math.max(0, Math.round(leftoverCop)),
    allocations,
    months,
    month,
    monthLabel: formatDebtFreeMonth(month),
    monthsSaved,
    curve: projected.curve,
    baselineCurve,
    goalSuggestion,
    realDeviation,
  };
}

/** Snapshot de allocations para persistir modo fijo. */
export function snapshotAllocationsForLock(
  plan: Extract<PaymentPlanSnapshot, { status: "ok" }>,
): {
  allocations: { debtId: string; amountMinor: number; currency: Currency }[];
  goalId: string | null;
  goalAmountMinor: number | null;
  incomeAnchorCop: number;
  freeAnchorCop: number;
} {
  return {
    allocations: plan.allocations.map((a) => ({
      debtId: a.debtId,
      amountMinor: a.amountMinor,
      currency: a.currency,
    })),
    goalId: plan.goalSuggestion?.goal.id ?? null,
    goalAmountMinor: plan.goalSuggestion
      ? Math.round(plan.goalSuggestion.amountCop)
      : null,
    incomeAnchorCop: plan.incomeCop,
    freeAnchorCop: plan.freeAfterObligationsCop,
  };
}
