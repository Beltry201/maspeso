import { Banknote, ChevronRight, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type { Currency, LiquiditySummary } from "@/lib/types";

type Props = {
  liquidity: LiquiditySummary;
  baseCurrency: Currency;
  onGoToLiquidez: () => void;
};

/** Liquidez por banco/divisa: qué hay a mano y dónde. */
export function LiquidityStrip({
  liquidity,
  baseCurrency,
  onGoToLiquidez,
}: Props) {
  const { accounts, cashExtraMinor, cashExtraCurrency, totalCopMinor } =
    liquidity;
  const empty = accounts.length === 0 && cashExtraMinor == null;

  return (
    <section aria-label="Liquidez" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={onGoToLiquidez}
          className="group flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Liquidez
          <ChevronRight
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </button>
        {totalCopMinor != null && (
          <p className="tabular text-sm font-semibold text-foreground">
            {formatMoney(totalCopMinor, baseCurrency)}
          </p>
        )}
      </div>

      {empty ? (
        <button
          type="button"
          onClick={onGoToLiquidez}
          className="rounded-xl border border-dashed border-border px-4 py-5 text-left transition-colors hover:bg-card/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <p className="text-sm text-muted-foreground">
            No sé cuánta plata tienes a mano. Sin eso no hay runway serio.
          </p>
        </button>
      ) : (
        <>
          <ul className="flex flex-col gap-1">
            {accounts.map((a) => {
              const name = `${a.institution} · ${a.label}`;
              const unknown = a.balanceMinor == null;
              return (
                <li key={a.instrumentId}>
                  <button
                    type="button"
                    onClick={onGoToLiquidez}
                    className="group flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex min-w-0 items-baseline gap-2">
                      <Landmark
                        className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground"
                        aria-hidden
                      />
                      <span className="truncate text-sm text-muted-foreground group-hover:text-foreground">
                        {name}
                      </span>
                    </span>
                    {unknown ? (
                      <span className="shrink-0 text-xs text-warning">
                        sin saldo
                      </span>
                    ) : (
                      <span className="tabular shrink-0 text-sm text-foreground">
                        {formatMoney(a.balanceMinor!, a.currency)}
                        {a.currency !== baseCurrency &&
                          a.balanceCopMinor != null && (
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              ≈ {formatMoney(a.balanceCopMinor, baseCurrency)}
                            </span>
                          )}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}

            {cashExtraMinor != null && (
              <li>
                <button
                  type="button"
                  onClick={onGoToLiquidez}
                  className="group flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 items-baseline gap-2">
                    <Banknote
                      className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="truncate text-sm text-muted-foreground group-hover:text-foreground">
                      Efectivo / sin banco
                    </span>
                  </span>
                  <span className="tabular shrink-0 text-sm text-foreground">
                    {formatMoney(
                      cashExtraMinor,
                      cashExtraCurrency ?? baseCurrency,
                    )}
                  </span>
                </button>
              </li>
            )}
          </ul>

          {liquidity.unknownBalances > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 self-start px-2 text-xs text-muted-foreground"
              onClick={onGoToLiquidez}
            >
              Declarar saldos que faltan ({liquidity.unknownBalances})
            </Button>
          )}
        </>
      )}
    </section>
  );
}
