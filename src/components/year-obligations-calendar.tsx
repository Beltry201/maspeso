import { formatMoney, monthlyFromCycle, toBaseMinor } from "@/lib/money";
import type { Currency, Debt, HeroGoal, Subscription } from "@/lib/types";

type Rates = { USDCOP?: number; MXNCOP?: number };

type MonthCell = {
  periodMonth: string;
  label: string;
  totalBase: number;
  /** Mes con cargo anual grande (suscripción yearly). */
  yearlyHit: boolean;
  yearlyLabels: string[];
  goalDeadlines: string[];
};

function rollingMonths(count = 12): string[] {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

function monthLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", { month: "short" }).format(
    new Date(y, m - 1, 1),
  );
}

function debtMonthlyBase(d: Debt, base: Currency, rates: Rates): number {
  // Sin cuota declarada no se inventa: contribuye 0 y el agente la captura.
  const payment = d.minPaymentMinor ?? 0;
  return toBaseMinor(payment, d.currency, base, rates);
}

function buildCells(
  debts: Debt[],
  subscriptions: Subscription[],
  goals: HeroGoal[],
  base: Currency,
  rates: Rates,
): { cells: MonthCell[]; baselineBase: number } {
  const months = rollingMonths();
  const debtBase = debts.reduce(
    (s, d) => s + debtMonthlyBase(d, base, rates),
    0,
  );

  const monthlySubsBase = subscriptions
    .filter((s) => s.cycle !== "yearly" || !s.nextCharge)
    .reduce(
      (sum, s) =>
        sum +
        toBaseMinor(
          monthlyFromCycle(s.amountMinor, s.cycle),
          s.currency,
          base,
          rates,
        ),
      0,
    );

  const baselineBase = debtBase + monthlySubsBase;

  const yearlySubs = subscriptions.filter(
    (s) => s.cycle === "yearly" && s.nextCharge,
  );

  const cells = months.map((periodMonth) => {
    const monthOfYear = periodMonth.slice(5);
    let total = baselineBase;
    const yearlyLabels: string[] = [];
    for (const s of yearlySubs) {
      if (s.nextCharge!.slice(5, 7) === monthOfYear) {
        total += toBaseMinor(s.amountMinor, s.currency, base, rates);
        yearlyLabels.push(s.label);
      }
    }
    const goalDeadlines = goals
      .filter((g) => g.deadline?.slice(0, 7) === periodMonth)
      .map((g) => g.title);
    return {
      periodMonth,
      label: monthLabel(periodMonth),
      totalBase: total,
      yearlyHit: yearlyLabels.length > 0,
      yearlyLabels,
      goalDeadlines,
    };
  });

  return { cells, baselineBase };
}

type Props = {
  debts: Debt[];
  subscriptions: Subscription[];
  goals: HeroGoal[];
  rates: Rates;
  baseCurrency: Currency;
};

/** Carga de obligaciones a 12 meses: baseline + meses que se salen. */
export function YearObligationsCalendar({
  debts,
  subscriptions,
  goals,
  rates,
  baseCurrency,
}: Props) {
  if (debts.length === 0 && subscriptions.length === 0) return null;

  const { cells, baselineBase } = buildCells(
    debts,
    subscriptions,
    goals,
    baseCurrency,
    rates,
  );

  const notable = cells.filter(
    (c) => c.yearlyHit || c.goalDeadlines.length > 0 || c.totalBase !== baselineBase,
  );

  return (
    <section aria-label="El año por delante" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-foreground">El año por delante</p>
        <p className="text-xs text-muted-foreground">
          deudas y fijos · eq. {baseCurrency}
        </p>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-2xl font-medium tabular-nums tracking-tight text-foreground">
          {formatMoney(baselineBase, baseCurrency)}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            /mes
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          {notable.length === 0
            ? "misma carga los próximos 12 meses"
            : "casi todos los meses; abajo los que cambian"}
        </p>
      </div>

      {notable.length > 0 && (
        <ul className="divide-y divide-border/60 border-t border-border/60">
          {notable.map((c) => {
            const reasons = [
              ...c.yearlyLabels.map((l) => `cargo anual · ${l}`),
              ...c.goalDeadlines.map((g) => `deadline · ${g}`),
            ];
            return (
              <li
                key={c.periodMonth}
                className="flex items-baseline justify-between gap-4 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-medium capitalize text-foreground">
                    {c.label}
                  </span>
                  {reasons.length > 0 && (
                    <p className="truncate text-xs text-muted-foreground">
                      {reasons.join(" · ")}
                    </p>
                  )}
                </div>
                <span className="shrink-0 tabular-nums text-foreground">
                  {formatMoney(c.totalBase, baseCurrency)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
