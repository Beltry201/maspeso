import { ChevronRight } from "lucide-react";
import { formatMoney } from "@/lib/money";
import type { Currency, IncomeLine } from "@/lib/types";

type Props = {
  lines: IncomeLine[];
  incomeMonthCop: number;
  baseCurrency: Currency;
  onGoToIngresos: () => void;
};

/** Streams de ingreso del plan, espejo de Para pagar este mes. */
export function IncomeList({
  lines,
  incomeMonthCop,
  baseCurrency,
  onGoToIngresos,
}: Props) {
  const preview = lines.slice(0, 4);
  const more = lines.length - preview.length;

  return (
    <section aria-label="Lo que entra este mes" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={onGoToIngresos}
          className="group flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Lo que entra este mes
          <ChevronRight
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </button>
        {lines.some((l) => l.countsForFree) && (
          <p className="tabular text-sm font-semibold text-foreground">
            {formatMoney(incomeMonthCop, baseCurrency)}
          </p>
        )}
      </div>

      {lines.length === 0 ? (
        <button
          type="button"
          onClick={onGoToIngresos}
          className="rounded-xl border border-dashed border-border px-4 py-5 text-left transition-colors hover:bg-card/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <p className="text-sm text-muted-foreground">
            Sin ingreso base no hay libre. Agrega salario, proyectos o rentas.
          </p>
        </button>
      ) : (
        <ol className="flex flex-col gap-1">
          {preview.map((o, i) => (
            <li
              key={o.id}
              className="flex items-baseline gap-3 rounded-lg px-2 py-1.5"
            >
              <span className="tabular w-5 shrink-0 text-xs text-muted-foreground/70">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm text-foreground">
                    {o.label}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {o.dueLabel}
                    </span>
                  </span>
                  <span
                    className={`tabular shrink-0 text-sm ${
                      o.countsForFree
                        ? "text-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    {o.amountMinorCop > 0
                      ? formatMoney(o.amountMinorCop, baseCurrency)
                      : "—"}
                  </span>
                </span>
                {!o.countsForFree && (
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    Upside — no cuenta en lo libre
                  </span>
                )}
              </span>
            </li>
          ))}
          {more > 0 && (
            <li className="px-2 pt-1">
              <button
                type="button"
                onClick={onGoToIngresos}
                className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                +{more} más
              </button>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
