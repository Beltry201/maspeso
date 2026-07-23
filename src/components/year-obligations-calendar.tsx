import { formatMoney, monthlyFromCycle, toBaseMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Currency, Debt, HeroGoal, Subscription } from "@/lib/types";

type Rates = { USDCOP?: number; MXNCOP?: number };

type MonthCell = {
  periodMonth: string;
  label: string;
  totalBase: number;
  /** Mes con cargo anual grande (suscripción yearly). */
  yearlyHit: boolean;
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
  const payment =
    d.minPaymentMinor ??
    Math.max(
      Math.round(d.balanceMinor * 0.03),
      d.currency === "COP" ? 50_000 : 500,
    );
  return toBaseMinor(payment, d.currency, base, rates);
}

function buildCells(
  debts: Debt[],
  subscriptions: Subscription[],
  goals: HeroGoal[],
  base: Currency,
  rates: Rates,
): MonthCell[] {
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

  const yearlySubs = subscriptions.filter(
    (s) => s.cycle === "yearly" && s.nextCharge,
  );

  return months.map((periodMonth) => {
    const monthOfYear = periodMonth.slice(5);
    let total = debtBase + monthlySubsBase;
    let yearlyHit = false;
    for (const s of yearlySubs) {
      if (s.nextCharge!.slice(5, 7) === monthOfYear) {
        total += toBaseMinor(s.amountMinor, s.currency, base, rates);
        yearlyHit = true;
      }
    }
    const goalDeadlines = goals
      .filter((g) => g.deadline?.slice(0, 7) === periodMonth)
      .map((g) => g.title);
    return {
      periodMonth,
      label: monthLabel(periodMonth),
      totalBase: total,
      yearlyHit,
      goalDeadlines,
    };
  });
}

type Props = {
  debts: Debt[];
  subscriptions: Subscription[];
  goals: HeroGoal[];
  rates: Rates;
  baseCurrency: Currency;
};

/** Carga de obligaciones mes a mes (12 meses) + hitos de metas. */
export function YearObligationsCalendar({
  debts,
  subscriptions,
  goals,
  rates,
  baseCurrency,
}: Props) {
  if (debts.length === 0 && subscriptions.length === 0) return null;

  const cells = buildCells(debts, subscriptions, goals, baseCurrency, rates);
  const max = Math.max(...cells.map((c) => c.totalBase), 1);
  const current = cells[0]?.periodMonth;

  return (
    <section aria-label="Calendario del año" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-foreground">El año por delante</p>
        <p className="text-xs text-muted-foreground">
          carga de obligaciones · eq. {baseCurrency}
        </p>
      </div>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
        {cells.map((c) => {
          const h = Math.max(Math.round((c.totalBase / max) * 48), 4);
          const isNow = c.periodMonth === current;
          return (
            <div
              key={c.periodMonth}
              title={`${c.label} · ${formatMoney(c.totalBase, baseCurrency)}${
                c.goalDeadlines.length > 0
                  ? ` · meta: ${c.goalDeadlines.join(", ")}`
                  : ""
              }`}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg px-1 pb-1.5 pt-2",
                isNow && "bg-card",
              )}
            >
              <div className="flex h-12 w-full items-end justify-center">
                <div
                  className={cn(
                    "w-3/5 rounded-sm",
                    c.yearlyHit
                      ? "bg-warning/70"
                      : isNow
                        ? "bg-primary"
                        : "bg-primary/35",
                  )}
                  style={{ height: h }}
                />
              </div>
              <span
                className={cn(
                  "text-[10px]",
                  isNow
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {c.label}
              </span>
              <span
                aria-hidden
                className={cn(
                  "size-1 rounded-full",
                  c.goalDeadlines.length > 0 ? "bg-warning" : "bg-transparent",
                )}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-4 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-warning/70" />
          mes con cargo anual
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-1.5 rounded-full bg-warning" />
          deadline de meta
        </span>
      </div>
    </section>
  );
}
