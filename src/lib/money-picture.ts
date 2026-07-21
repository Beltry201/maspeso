import { todayIso } from "./agent/environment";
import {
  monthlyFromCycle,
  monthlyFromFrequency,
  toCopMinor,
} from "./money";
import type {
  Debt,
  Goal,
  HeroGoal,
  IncomeStream,
  MoneyPicture,
  Profile,
  Subscription,
  UpcomingObligation,
} from "./types";

type Rates = { USDCOP?: number; MXNCOP?: number };

const DEFAULT_RATES: Rates = { USDCOP: 4000, MXNCOP: 220 };

function currentPeriodMonth(): string {
  return todayIso().slice(0, 7);
}

function isPendingThisMonth(satisfiedMonth: string | null): boolean {
  return satisfiedMonth !== currentPeriodMonth();
}

function dueDayLabel(dueDay: number | null): string {
  if (dueDay == null) return "Este mes";
  return `Día ${dueDay}`;
}

function toHeroGoal(g: Goal): HeroGoal {
  return {
    id: g.id,
    title: g.title,
    targetAmountMinor: g.targetAmountMinor,
    savedMinor: g.savedMinor,
    currency: g.currency,
    progress:
      g.targetAmountMinor > 0 ? g.savedMinor / g.targetAmountMinor : 0,
    planMonthlyMinor: g.planMonthlyMinor,
    deadline: g.deadline,
  };
}

/** Activas ordenadas: con deadline primero (más cercana), luego sin fecha (más recientes). */
export function listActiveHeroGoals(goals: Goal[]): HeroGoal[] {
  const active = goals.filter((g) => g.status === "active");
  const withDeadline = active
    .filter((g) => g.deadline != null)
    .sort((a, b) => (a.deadline as string).localeCompare(b.deadline as string));
  const without = active
    .filter((g) => g.deadline == null)
    .slice()
    .reverse();
  return [...withDeadline, ...without].map(toHeroGoal);
}

/** Meta hero: la primera de listActiveHeroGoals. */
export function pickHeroGoal(goals: Goal[]): HeroGoal | null {
  return listActiveHeroGoals(goals)[0] ?? null;
}

export function computeMoneyPicture(input: {
  profile: Profile;
  incomes: IncomeStream[];
  debts: Debt[];
  subscriptions: Subscription[];
  goals?: Goal[];
  rates?: Rates;
}): MoneyPicture {
  const rates = input.rates ?? DEFAULT_RATES;
  const { profile, incomes, debts, subscriptions } = input;
  const goals = input.goals ?? [];

  const baseIncomes = incomes.filter(
    (i) => i.certainty === "certain" || i.certainty === "likely",
  );

  const incomeMonthCop = baseIncomes.reduce((sum, i) => {
    const monthly = monthlyFromFrequency(i.amountMinor, i.frequency);
    return sum + toCopMinor(monthly, i.currency, rates);
  }, 0);

  const debtObligations = debts.map((d) => {
    const payment =
      d.minPaymentMinor ??
      Math.max(Math.round(d.balanceMinor * 0.03), d.currency === "COP" ? 50_000 : 500);
    const amountMinorCop = toCopMinor(payment, d.currency, rates);
    return {
      id: d.id,
      label: d.label,
      amountMinorCop,
      kind: "debt" as const,
      dueLabel: dueDayLabel(d.dueDay),
      sortKey: d.dueDay ?? 99,
      pending: isPendingThisMonth(d.satisfiedMonth),
    };
  });

  const subObligations = subscriptions.map((s) => {
    const monthly = monthlyFromCycle(s.amountMinor, s.cycle);
    const amountMinorCop = toCopMinor(monthly, s.currency, rates);
    return {
      id: s.id,
      label: s.label,
      amountMinorCop,
      kind: "subscription" as const,
      dueLabel: s.cycle === "yearly" ? "Equiv. mensual" : "Este mes",
      sortKey: 50,
      pending: isPendingThisMonth(s.satisfiedMonth),
    };
  });

  // Totales del mes: todas las activas (el presupuesto no desaparece al marcar pagada).
  const obligationsMonthCop =
    debtObligations.reduce((s, o) => s + o.amountMinorCop, 0) +
    subObligations.reduce((s, o) => s + o.amountMinorCop, 0);

  const hasIncome = baseIncomes.length > 0;
  const freeThisMonthCop = hasIncome
    ? incomeMonthCop - obligationsMonthCop
    : null;

  let runwayMonths: number | null = null;
  let runwayIncomplete = true;
  if (
    profile.cashOnHandMinor != null &&
    profile.cashOnHandCurrency != null &&
    obligationsMonthCop > 0
  ) {
    const cashCop = toCopMinor(
      profile.cashOnHandMinor,
      profile.cashOnHandCurrency,
      rates,
    );
    runwayMonths = Math.round((cashCop / obligationsMonthCop) * 10) / 10;
    runwayIncomplete = false;
  } else if (profile.cashOnHandMinor == null) {
    runwayIncomplete = true;
  }

  // Preview de la foto: solo pendientes (no pagadas / no actualizadas este mes).
  const upcoming: UpcomingObligation[] = [...debtObligations, ...subObligations]
    .filter((o) => o.pending)
    .sort((a, b) => a.sortKey - b.sortKey || b.amountMinorCop - a.amountMinorCop)
    .slice(0, 3)
    .map(({ sortKey: _s, pending: _p, ...rest }) => rest);

  const hasObligations = debts.length > 0 || subscriptions.length > 0;

  const hasAnyData =
    incomes.length > 0 ||
    debts.length > 0 ||
    subscriptions.length > 0 ||
    goals.length > 0;

  return {
    freeThisMonthCop,
    incomeMonthCop,
    obligationsMonthCop,
    runwayMonths,
    runwayIncomplete,
    upcoming,
    hasObligations,
    heroGoal: pickHeroGoal(goals),
    activeGoals: listActiveHeroGoals(goals),
    hasIncome,
    hasAnyData,
    baseCurrency: profile.baseCurrency,
  };
}
