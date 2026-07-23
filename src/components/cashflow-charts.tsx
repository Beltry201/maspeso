import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type {
  CashflowByCurrency,
  CashflowCategory,
  CashflowMonth,
  CashflowSnapshot,
} from "@/lib/cashflow";
import type { Currency } from "@/lib/types";

/** Tonos por divisa: COP denso → USD medio → MXN cálido / más claro. */
const INCOME_TONE: Record<Currency, string> = {
  COP: "bg-primary",
  USD: "bg-primary/50",
  MXN: "bg-warning/75",
};
const EXPENSE_TONE: Record<Currency, string> = {
  COP: "bg-foreground/40",
  USD: "bg-foreground/22",
  MXN: "bg-warning/25",
};

const CURRENCY_STACK: Currency[] = ["COP", "USD", "MXN"];

function monthLabel(ym: string, style: "short" | "long" = "short"): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m ?? 1) - 1, 1);
  return new Intl.DateTimeFormat("es-CO", {
    month: style,
    ...(style === "long" ? { year: "numeric" } : {}),
  }).format(d);
}

function formatUsdCompact(cents: number): string {
  const dollars = cents / 100;
  if (Math.abs(dollars) >= 1000) {
    return `US$${Math.round(dollars / 100) / 10}k`;
  }
  return formatMoney(cents, "USD");
}

/** Compacto para ticks del eje Y (sin prefijo; el bloque ya dice “en USD”). */
function formatUsdAxis(cents: number): string {
  const dollars = cents / 100;
  const abs = Math.abs(dollars);
  if (abs >= 1000) {
    const k = abs / 1000;
    const rounded = k >= 10 ? Math.round(k) : Math.round(k * 10) / 10;
    return `${rounded}k`;
  }
  return `${Math.round(abs)}`;
}

/** Ticks “bonitos” desde 0 hasta un techo ≥ max. */
function niceAxisTicks(max: number, target = 4): number[] {
  const span = Math.max(max, 1);
  const raw = span / Math.max(target - 1, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((n) => n >= raw) ?? raw;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= hi + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  return ticks;
}

/** Top visibles; la cola se agrupa en "Resto". */
const MAX_CATEGORIES = 6;

function splitCategories(categories: CashflowCategory[]): {
  visible: CashflowCategory[];
  rest: CashflowCategory | null;
} {
  if (categories.length <= MAX_CATEGORIES) {
    return { visible: categories, rest: null };
  }
  const visible = categories.slice(0, MAX_CATEGORIES);
  const tail = categories.slice(MAX_CATEGORIES);
  return {
    visible,
    rest: {
      category: "__rest",
      label: `Resto (${tail.length} categorías)`,
      direction: tail[0].direction,
      amountUsdCents: tail.reduce((sum, c) => sum + c.amountUsdCents, 0),
      share: tail.reduce((sum, c) => sum + c.share, 0),
    },
  };
}

/** Barras agrupadas: entra vs sale, todos los extractos consolidados en USD. */
export function CashflowCharts({
  cashflow,
  onSortOther,
  onOpenAccounts,
}: {
  cashflow: CashflowSnapshot;
  onSortOther: () => void;
  onOpenAccounts: () => void;
}) {
  const months = cashflow.months.slice(-12);
  if (months.length === 0) return null;

  const maxBar = Math.max(
    ...months.flatMap((m) => [m.incomeUsdCents, m.expenseUsdCents]),
    1,
  );
  const yTicks = niceAxisTicks(maxBar);
  const yMax = Math.max(yTicks[yTicks.length - 1] ?? maxBar, maxBar);
  const { totals, expenseCategories, rates, currenciesPresent } = cashflow;
  const currencies =
    currenciesPresent.length > 0 ? currenciesPresent : (["COP"] as Currency[]);
  const rateHint =
    rates.asOf != null
      ? `1 USD ≈ ${Math.round(rates.USDCOP).toLocaleString("es-CO")} COP · ${rates.asOf}`
      : `1 USD ≈ ${Math.round(rates.USDCOP).toLocaleString("es-CO")} COP (ref.)`;

  return (
    <div className="flex flex-col gap-8">
      <section>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium text-foreground">
            Entra y sale
          </p>
          <p className="text-xs text-muted-foreground">
            en USD ·{" "}
            <button
              type="button"
              onClick={onOpenAccounts}
              className="underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              todos los bancos
            </button>
          </p>
        </div>
        <p className="mb-4 text-xs text-muted-foreground">{rateHint}</p>

        <div className="flex gap-2">
          {/* Eje Y */}
          <div className="relative h-28 w-9 shrink-0" aria-hidden>
            {yTicks.map((tick) => (
              <span
                key={tick}
                className="absolute right-0 -translate-y-1/2 text-right text-[9px] tabular-nums text-muted-foreground/65"
                style={{ top: `${(1 - tick / yMax) * 100}%` }}
              >
                {formatUsdAxis(tick)}
              </span>
            ))}
          </div>

          <div className="relative min-w-0 flex-1">
            {/* Guías horizontales */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-28"
              aria-hidden
            >
              {yTicks.map((tick) => (
                <div
                  key={tick}
                  className="absolute inset-x-0 border-t border-border/60"
                  style={{
                    top: `${(1 - tick / yMax) * 100}%`,
                    borderStyle: tick === 0 ? "solid" : "dashed",
                    opacity: tick === 0 ? 1 : 0.7,
                  }}
                />
              ))}
            </div>

            <div className="relative flex items-end gap-1.5 sm:gap-2">
              {months.map((m, i) => {
                const nearEnd = i >= months.length - 2;
                return (
                  <div
                    key={m.periodMonth}
                    className="group relative flex min-w-0 flex-1 flex-col items-center gap-1.5"
                  >
                    <div className="flex h-28 w-full items-end justify-center gap-0.5">
                      <StackedBar
                        totalUsdCents={m.incomeUsdCents}
                        byCurrency={m.incomeByCurrency}
                        yMax={yMax}
                        tones={INCOME_TONE}
                        kind="income"
                      />
                      <StackedBar
                        totalUsdCents={m.expenseUsdCents}
                        byCurrency={m.expenseByCurrency}
                        yMax={yMax}
                        tones={EXPENSE_TONE}
                        kind="expense"
                      />
                    </div>
                    <span className="truncate text-[10px] capitalize text-muted-foreground">
                      {monthLabel(m.periodMonth)}
                    </span>

                    <MonthTooltip month={m} nearEnd={nearEnd} first={i === 0} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-primary" /> Entra
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-foreground/35" /> Sale
            </span>
            <span className="tabular text-foreground">
              Neto {totals.monthCount}{" "}
              {totals.monthCount === 1 ? "mes" : "meses"}:{" "}
              <span
                className={
                  totals.netUsdCents < 0 ? "text-warning" : "text-primary"
                }
              >
                {formatUsdCompact(totals.netUsdCents)}
              </span>
              {totals.netUsdCents < 0 && (
                <span className="ml-1.5 font-sans font-normal text-muted-foreground">
                  — sale más de lo que entra
                </span>
              )}
            </span>
          </div>
          {currencies.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[11px] text-muted-foreground/80">
                Tonos en cada barra:
              </span>
              {currencies.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1.5 text-[11px]"
                >
                  <span
                    className={`size-2 rounded-sm ${INCOME_TONE[c]}`}
                    aria-hidden
                  />
                  <span
                    className={`size-2 rounded-sm ${EXPENSE_TONE[c]}`}
                    aria-hidden
                  />
                  {c}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {expenseCategories.length > 0 && (
        <ExpenseCategories
          categories={expenseCategories}
          onSortOther={onSortOther}
        />
      )}
    </div>
  );
}

function StackedBar({
  totalUsdCents,
  byCurrency,
  yMax,
  tones,
  kind,
}: {
  totalUsdCents: number;
  byCurrency: CashflowByCurrency;
  yMax: number;
  tones: Record<Currency, string>;
  kind: "income" | "expense";
}) {
  const heightPct = Math.max(
    totalUsdCents > 0 ? 3 : 0,
    (totalUsdCents / yMax) * 100,
  );
  if (totalUsdCents <= 0) {
    return (
      <div
        className={`w-[42%] max-w-4 rounded-t-sm ${
          kind === "income" ? "bg-primary/15" : "bg-foreground/8"
        }`}
        style={{ height: 3 }}
      />
    );
  }

  const segments = CURRENCY_STACK.filter((c) => (byCurrency[c] ?? 0) > 0);
  // Una sola divisa: barra sólida (sin “stack” innecesario)
  if (segments.length <= 1) {
    const only = segments[0] ?? "COP";
    return (
      <div
        className={`w-[42%] max-w-4 rounded-t-sm ${tones[only]}`}
        style={{ height: `${heightPct}%` }}
      />
    );
  }

  return (
    <div
      className="flex w-[42%] max-w-4 flex-col justify-end overflow-hidden rounded-t-sm"
      style={{ height: `${heightPct}%` }}
    >
      {/* Apilar desde la base: COP abajo, luego USD, MXN arriba */}
      {[...segments].reverse().map((c, idx) => {
        const share = (byCurrency[c] ?? 0) / totalUsdCents;
        const isTop = idx === 0;
        return (
          <div
            key={c}
            className={`${tones[c]} ${isTop ? "rounded-t-sm" : ""} min-h-[2px]`}
            style={{ flexGrow: share, flexBasis: 0 }}
            title={`${c}: ${formatMoney(byCurrency[c] ?? 0, "USD")}`}
          />
        );
      })}
    </div>
  );
}

function currencyBreakdown(by: CashflowByCurrency): Array<{
  currency: Currency;
  usdCents: number;
}> {
  return CURRENCY_STACK.filter((c) => (by[c] ?? 0) > 0).map((c) => ({
    currency: c,
    usdCents: by[c] ?? 0,
  }));
}

function MonthTooltip({
  month,
  nearEnd,
  first,
}: {
  month: CashflowMonth;
  nearEnd: boolean;
  first: boolean;
}) {
  const incomeParts = currencyBreakdown(month.incomeByCurrency);
  const expenseParts = currencyBreakdown(month.expenseByCurrency);

  return (
    <div
      role="tooltip"
      className={`pointer-events-none absolute bottom-full z-20 mb-2 w-max min-w-[10.5rem] rounded-xl border border-border bg-background px-3 py-2.5 opacity-0 shadow-[0_8px_24px_rgba(28,27,25,0.12)] transition-opacity duration-150 group-hover:opacity-100 ${
        nearEnd
          ? "right-0"
          : first
            ? "left-0"
            : "left-1/2 -translate-x-1/2"
      }`}
    >
      <p className="mb-2 text-xs font-medium capitalize text-foreground">
        {monthLabel(month.periodMonth, "long")}
      </p>
      <dl className="flex flex-col gap-1 text-xs">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">Entra</dt>
          <dd className="tabular text-primary">
            {formatMoney(month.incomeUsdCents, "USD")}
          </dd>
        </div>
        {incomeParts.length > 1 &&
          incomeParts.map((p) => (
            <div
              key={`in-${p.currency}`}
              className="flex items-baseline justify-between gap-4 pl-2 text-[11px]"
            >
              <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span
                  className={`size-1.5 rounded-sm ${INCOME_TONE[p.currency]}`}
                />
                {p.currency}
              </dt>
              <dd className="tabular text-muted-foreground">
                {formatMoney(p.usdCents, "USD")}
              </dd>
            </div>
          ))}
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">Sale</dt>
          <dd className="tabular text-foreground">
            {formatMoney(month.expenseUsdCents, "USD")}
          </dd>
        </div>
        {expenseParts.length > 1 &&
          expenseParts.map((p) => (
            <div
              key={`out-${p.currency}`}
              className="flex items-baseline justify-between gap-4 pl-2 text-[11px]"
            >
              <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span
                  className={`size-1.5 rounded-sm ${EXPENSE_TONE[p.currency]}`}
                />
                {p.currency}
              </dt>
              <dd className="tabular text-muted-foreground">
                {formatMoney(p.usdCents, "USD")}
              </dd>
            </div>
          ))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-border pt-1">
          <dt className="text-muted-foreground">Neto</dt>
          <dd
            className={`tabular font-medium ${
              month.netUsdCents < 0 ? "text-warning" : "text-primary"
            }`}
          >
            {formatMoney(month.netUsdCents, "USD")}
          </dd>
        </div>
      </dl>
      <p className="mt-1.5 text-[10px] text-muted-foreground">
        {month.entryCount} movimientos · equiv. USD
      </p>
    </div>
  );
}

function ExpenseCategories({
  categories,
  onSortOther,
}: {
  categories: CashflowCategory[];
  onSortOther: () => void;
}) {
  const { visible, rest } = splitCategories(categories);
  const other = categories.find((c) => c.category === "other");
  const otherHeavy = other != null && other.share >= 0.4;

  return (
    <section>
      <p className="mb-1 text-sm font-medium text-foreground">
        A dónde se va
      </p>
      <p className="mb-4 text-xs text-muted-foreground">
        Categorías de egreso en todos tus extractos
      </p>

      {otherHeavy && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-2.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Buena parte del gasto quedó en “Otro” — ahí se esconde el detalle.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 px-2.5 text-xs"
            onClick={onSortOther}
          >
            <Sparkles className="size-3.5" aria-hidden />
            Ordenar con el agente
          </Button>
        </div>
      )}

      <ul className="flex flex-col gap-2.5">
            {visible.map((c) => (
              <li
                key={c.category}
                className="group/cat relative"
                title={`${c.label}: ${formatMoney(c.amountUsdCents, "USD")} (${Math.round(c.share * 100)}%)`}
              >
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground transition-colors group-hover/cat:text-foreground">
                    {c.label}
                  </span>
                  <span className="tabular shrink-0 text-foreground">
                    {formatUsdCompact(c.amountUsdCents)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-foreground/35 transition-colors group-hover/cat:bg-foreground/50"
                    style={{
                      width: `${Math.max(2, Math.round(c.share * 100))}%`,
                    }}
                  />
                </div>
                <div
                  role="tooltip"
                  className="pointer-events-none absolute left-0 top-full z-20 mt-1.5 w-max rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs opacity-0 shadow-[0_8px_24px_rgba(28,27,25,0.12)] transition-opacity duration-150 group-hover/cat:opacity-100"
                >
                  <span className="tabular text-foreground">
                    {formatMoney(c.amountUsdCents, "USD")}
                  </span>
                  <span className="ml-2 text-muted-foreground">
                    {Math.round(c.share * 100)}% del egreso
                  </span>
                </div>
              </li>
            ))}
            {rest && (
              <li className="pt-0.5">
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground/70">{rest.label}</span>
                  <span className="tabular shrink-0 text-muted-foreground">
                    {formatUsdCompact(rest.amountUsdCents)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-foreground/20"
                    style={{
                      width: `${Math.max(2, Math.round(rest.share * 100))}%`,
                    }}
                  />
                </div>
              </li>
            )}
      </ul>
    </section>
  );
}
