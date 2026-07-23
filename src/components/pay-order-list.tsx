import { ChevronRight } from "lucide-react";
import { formatMoney } from "@/lib/money";
import type { FotoBriefingDebtOrder } from "@/lib/agent/foto-briefing";
import type { Currency, UpcomingObligation } from "@/lib/types";

type Props = {
  pending: UpcomingObligation[];
  /** Orden de ataque del briefing (deudas); sin él, cae a vencimiento + monto. */
  debtOrder: FotoBriefingDebtOrder[];
  baseCurrency: Currency;
  onGoToObligaciones: () => void;
};

type Row = UpcomingObligation & { rank: number | null; why: string | null };

/** Pendientes del mes en orden de pago, con fecha y porqué (deudas). */
export function PayOrderList({
  pending,
  debtOrder,
  baseCurrency,
  onGoToObligaciones,
}: Props) {
  const rankById = new Map(debtOrder.map((d, i) => [d.id, i]));
  const whyById = new Map(debtOrder.map((d) => [d.id, d.why]));

  const debts: Row[] = pending
    .filter((o) => o.kind === "debt")
    .map((o) => ({
      ...o,
      rank: rankById.has(o.id) ? rankById.get(o.id)! : null,
      why: whyById.get(o.id) || null,
    }))
    .sort((a, b) => {
      if (a.rank != null && b.rank != null) return a.rank - b.rank;
      if (a.rank != null) return -1;
      if (b.rank != null) return 1;
      return 0;
    });
  const subs: Row[] = pending
    .filter((o) => o.kind === "subscription")
    .map((o) => ({ ...o, rank: null, why: null }));
  const rows = [...debts, ...subs];

  const totalCop = pending.reduce((s, o) => s + o.amountMinorCop, 0);

  return (
    <section aria-label="Para pagar este mes" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={onGoToObligaciones}
          className="group flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Para pagar este mes
          <ChevronRight
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </button>
        {rows.length > 0 && (
          <p className="tabular text-sm font-semibold text-foreground">
            {formatMoney(totalCop, baseCurrency)}
          </p>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Este mes ya marcaste todo al día.
        </p>
      ) : (
        <ol className="flex flex-col gap-1">
          {rows.map((o, i) => (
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
                  <span className="tabular shrink-0 text-sm text-foreground">
                    {formatMoney(o.amountMinorCop, baseCurrency)}
                  </span>
                </span>
                {o.why && (
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {o.why}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
