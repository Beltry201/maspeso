import {
  monthlyFromCycle,
  monthlyFromFrequency,
  toCopMinor,
} from "./money";
import type {
  Debt,
  IncomeStream,
  MoneyPicture,
  Profile,
  Subscription,
  UpcomingObligation,
} from "./types";

type Rates = { USDCOP?: number; MXNCOP?: number };

const DEFAULT_RATES: Rates = { USDCOP: 4000, MXNCOP: 220 };

function dueDayLabel(dueDay: number | null): string {
  if (dueDay == null) return "Este mes";
  return `Día ${dueDay}`;
}

export function computeMoneyPicture(input: {
  profile: Profile;
  incomes: IncomeStream[];
  debts: Debt[];
  subscriptions: Subscription[];
  rates?: Rates;
}): MoneyPicture {
  const rates = input.rates ?? DEFAULT_RATES;
  const { profile, incomes, debts, subscriptions } = input;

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
    };
  });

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

  const upcoming: UpcomingObligation[] = [...debtObligations, ...subObligations]
    .sort((a, b) => a.sortKey - b.sortKey || b.amountMinorCop - a.amountMinorCop)
    .slice(0, 3)
    .map(({ sortKey: _, ...rest }) => rest);

  const hasAnyData =
    incomes.length > 0 || debts.length > 0 || subscriptions.length > 0;

  return {
    freeThisMonthCop,
    incomeMonthCop,
    obligationsMonthCop,
    runwayMonths,
    runwayIncomplete,
    upcoming,
    hasIncome,
    hasAnyData,
    baseCurrency: profile.baseCurrency,
  };
}
