import { todayIso } from "./agent/environment";
import {
  monthlyFromCycle,
  monthlyFromFrequency,
  toBaseMinor,
} from "./money";
import type {
  BankAccountWithInstruments,
  Currency,
  Debt,
  Goal,
  HeroGoal,
  IncomeLine,
  IncomeStream,
  Investment,
  InvestmentsSummary,
  LiquidityAccount,
  LiquiditySummary,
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

/** Cajitas líquidas + CDTs con candado (docs/domains/investments.md). */
function computeInvestments(
  investments: Investment[],
  base: Currency,
  rates: Rates,
): InvestmentsSummary {
  const pockets = investments.filter((i) => i.kind === "savings_pocket");
  const cdts = investments.filter((i) => i.kind === "cdt");

  const pocketsCopMinor = pockets.reduce(
    (sum, i) => sum + toBaseMinor(i.principalMinor, i.currency, base, rates),
    0,
  );
  const lockedCopMinor = cdts.reduce(
    (sum, i) => sum + toBaseMinor(i.principalMinor, i.currency, base, rates),
    0,
  );

  const next = cdts
    .filter((i) => i.maturesAt != null)
    .sort((a, b) => (a.maturesAt as string).localeCompare(b.maturesAt as string))[0];

  return {
    pocketsCopMinor,
    pocketsCount: pockets.length,
    lockedCopMinor,
    cdtCount: cdts.length,
    nextMaturity: next
      ? {
          id: next.id,
          label: next.label,
          maturesAt: next.maturesAt as string,
          principalMinor: next.principalMinor,
          currency: next.currency,
          autoRenew: next.autoRenew,
        }
      : null,
    items: investments,
  };
}

/** Liquidez: saldos declarados de débito/wallet + efectivo residual + cajitas. */
function computeLiquidity(
  profile: Profile,
  accounts: BankAccountWithInstruments[],
  pockets: Investment[],
  rates: Rates,
): LiquiditySummary {
  const base = profile.baseCurrency;
  const rows: LiquidityAccount[] = [];
  for (const acc of accounts) {
    for (const inst of acc.instruments) {
      if (inst.kind === "credit") continue;
      rows.push({
        instrumentId: inst.id,
        institution: acc.institution,
        label: inst.label,
        kind: inst.kind,
        currency: acc.currency,
        balanceMinor: inst.balanceMinor,
        balanceCopMinor:
          inst.balanceMinor == null
            ? null
            : toBaseMinor(inst.balanceMinor, acc.currency, base, rates),
        balanceUpdatedAt: inst.balanceUpdatedAt,
      });
    }
  }

  const known = rows.filter((r) => r.balanceMinor != null);
  const byCurrency: Partial<Record<Currency, number>> = {};
  let totalCop = 0;
  for (const r of known) {
    byCurrency[r.currency] = (byCurrency[r.currency] ?? 0) + r.balanceMinor!;
    totalCop += r.balanceCopMinor!;
  }

  const cashExtraMinor = profile.cashOnHandMinor;
  const cashExtraCurrency = profile.cashOnHandCurrency;
  if (cashExtraMinor != null && cashExtraCurrency != null) {
    byCurrency[cashExtraCurrency] =
      (byCurrency[cashExtraCurrency] ?? 0) + cashExtraMinor;
    totalCop += toBaseMinor(cashExtraMinor, cashExtraCurrency, base, rates);
  }

  // Cajitas remuneradas: líquidas de inmediato, cuentan como plata disponible.
  for (const p of pockets) {
    byCurrency[p.currency] = (byCurrency[p.currency] ?? 0) + p.principalMinor;
    totalCop += toBaseMinor(p.principalMinor, p.currency, base, rates);
  }

  const hasAny =
    known.length > 0 || cashExtraMinor != null || pockets.length > 0;
  // Saldos conocidos primero (mayor → menor), luego las que faltan por declarar.
  rows.sort(
    (a, b) => (b.balanceCopMinor ?? -1) - (a.balanceCopMinor ?? -1),
  );

  return {
    totalCopMinor: hasAny ? totalCop : null,
    accounts: rows,
    byCurrency,
    cashExtraMinor,
    cashExtraCurrency,
    unknownBalances: rows.length - known.length,
  };
}

export function computeMoneyPicture(input: {
  profile: Profile;
  incomes: IncomeStream[];
  debts: Debt[];
  subscriptions: Subscription[];
  goals?: Goal[];
  accounts?: BankAccountWithInstruments[];
  investments?: Investment[];
  rates?: Rates;
}): MoneyPicture {
  const rates = input.rates ?? DEFAULT_RATES;
  const { profile, incomes, debts, subscriptions } = input;
  const goals = input.goals ?? [];
  const accounts = input.accounts ?? [];
  const investments = input.investments ?? [];
  const base = profile.baseCurrency;

  const baseIncomes = incomes.filter(
    (i) => i.certainty === "certain" || i.certainty === "likely",
  );

  const incomeMonthCop = baseIncomes.reduce((sum, i) => {
    const monthly = monthlyFromFrequency(i.amountMinor, i.frequency);
    return sum + toBaseMinor(monthly, i.currency, base, rates);
  }, 0);

  const incomeLines: IncomeLine[] = incomes
    .map((i) => {
      const monthly = monthlyFromFrequency(i.amountMinor, i.frequency);
      const amountMinorCop = toBaseMinor(monthly, i.currency, base, rates);
      const countsForFree =
        i.certainty === "certain" || i.certainty === "likely";
      return {
        id: i.id,
        label: i.label,
        kind: i.kind,
        amountMinorCop,
        certainty: i.certainty,
        dueDay: i.dueDay,
        dueLabel: dueDayLabel(i.dueDay),
        countsForFree,
      };
    })
    .sort(
      (a, b) =>
        (a.dueDay ?? 99) - (b.dueDay ?? 99) ||
        b.amountMinorCop - a.amountMinorCop,
    );

  const debtObligations = debts.map((d) => {
    // Sin cuota declarada no se inventa: contribuye 0 y el agente la captura.
    const payment = d.minPaymentMinor ?? 0;
    const amountMinorCop = toBaseMinor(payment, d.currency, base, rates);
    return {
      id: d.id,
      label: d.label,
      amountMinorCop,
      kind: "debt" as const,
      dueLabel: dueDayLabel(d.dueDay),
      dueDay: d.dueDay,
      sortKey: d.dueDay ?? 99,
      pending: isPendingThisMonth(d.satisfiedMonth),
    };
  });

  const subObligations = subscriptions.map((s) => {
    const monthly = monthlyFromCycle(s.amountMinor, s.cycle);
    const amountMinorCop = toBaseMinor(monthly, s.currency, base, rates);
    return {
      id: s.id,
      label: s.label,
      amountMinorCop,
      kind: "subscription" as const,
      dueLabel: s.cycle === "yearly" ? "Equiv. mensual" : "Este mes",
      dueDay: null,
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

  const debtsMissingMinPayment = debts
    .filter((d) => d.minPaymentMinor == null)
    .map((d) => d.label);
  const freeIncomplete = hasIncome && debtsMissingMinPayment.length > 0;

  // Liquidez: saldos por cuenta (+ efectivo + cajitas) → runway derivado.
  const investmentsSummary = computeInvestments(investments, base, rates);
  const pockets = investments.filter((i) => i.kind === "savings_pocket");
  const liquidity = computeLiquidity(profile, accounts, pockets, rates);

  let runwayMonths: number | null = null;
  let runwayIncomplete = true;
  if (liquidity.totalCopMinor != null && obligationsMonthCop > 0) {
    runwayMonths =
      Math.round((liquidity.totalCopMinor / obligationsMonthCop) * 10) / 10;
    runwayIncomplete = false;
  }

  // Preview de la foto: solo pendientes (no pagadas / no actualizadas este mes).
  const pendingObligations: UpcomingObligation[] = [
    ...debtObligations,
    ...subObligations,
  ]
    .filter((o) => o.pending)
    .sort((a, b) => a.sortKey - b.sortKey || b.amountMinorCop - a.amountMinorCop)
    .map(({ sortKey: _s, pending: _p, ...rest }) => rest);
  const upcoming = pendingObligations.slice(0, 3);

  const hasObligations = debts.length > 0 || subscriptions.length > 0;

  const hasAnyData =
    incomes.length > 0 ||
    debts.length > 0 ||
    subscriptions.length > 0 ||
    goals.length > 0 ||
    investments.length > 0;

  return {
    freeThisMonthCop,
    freeIncomplete,
    debtsMissingMinPayment,
    incomeMonthCop,
    obligationsMonthCop,
    runwayMonths,
    runwayIncomplete,
    upcoming,
    pendingObligations,
    incomeLines,
    liquidity,
    investments: investmentsSummary,
    hasObligations,
    heroGoal: pickHeroGoal(goals),
    activeGoals: listActiveHeroGoals(goals),
    hasIncome,
    hasAnyData,
    baseCurrency: profile.baseCurrency,
  };
}
