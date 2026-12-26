import { useEffect, useState } from "react";
import { ShowMoreButton } from "@/components/show-more-button";
import { useIncrementalList } from "@/hooks/use-incremental-list";
import { listRecentEntries, type LedgerMovement } from "@/lib/cashflow";
import { formatMoney } from "@/lib/money";

const ROWS_STEP = 60;
const NO_ENTRIES: LedgerMovement[] = [];
const DATE_FORMAT = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatWhen(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dateLabel = DATE_FORMAT.format(new Date(y, m - 1, d));
  const timeMatch = iso.match(/[T ](\d{2}):(\d{2})/);
  if (timeMatch) {
    return `${dateLabel} · ${timeMatch[1]}:${timeMatch[2]}`;
  }
  return dateLabel;
}

/** Job: tabla tradicional de movimientos — cada transacción, moneda original. */
export function MovementsTable({ refreshKey }: { refreshKey: number }) {
  const [entries, setEntries] = useState<LedgerMovement[] | null>(null);
  const { visible, remaining, showMore, sentinelRef } = useIncrementalList(
    entries ?? NO_ENTRIES,
    ROWS_STEP,
  );

  useEffect(() => {
    let alive = true;
    void listRecentEntries().then((list) => {
      if (alive) setEntries(list);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (entries == null) {
    return (
      <p className="py-8 text-sm text-muted-foreground">Cargando…</p>
    );
  }

  if (entries.length === 0) {
    return (
      <p className="py-8 text-sm text-muted-foreground">
        Sin movimientos todavía.
      </p>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-card/40 text-left text-xs text-muted-foreground">
              <th className="px-3.5 py-2.5 font-medium">Fecha</th>
              <th className="px-3.5 py-2.5 font-medium">Movimiento</th>
              <th className="px-3.5 py-2.5 font-medium">Cuenta</th>
              <th className="px-3.5 py-2.5 font-medium">Categoría</th>
              <th className="px-3.5 py-2.5 text-right font-medium">Monto</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((e) => (
              <tr
                key={e.id}
                className="border-b border-border/60 last:border-0 hover:bg-card/40"
              >
                <td className="whitespace-nowrap px-3.5 py-2.5 text-muted-foreground">
                  {formatWhen(e.bookedAt)}
                </td>
                <td className="px-3.5 py-2.5 text-foreground">{e.label}</td>
                <td className="whitespace-nowrap px-3.5 py-2.5 text-muted-foreground">
                  {e.account}
                </td>
                <td className="whitespace-nowrap px-3.5 py-2.5 text-muted-foreground">
                  {e.categoryLabel}
                </td>
                <td
                  className={`tabular whitespace-nowrap px-3.5 py-2.5 text-right ${
                    e.direction === "in" ? "text-primary" : "text-foreground"
                  }`}
                >
                  {e.direction === "in" ? "+" : "−"}
                  {formatMoney(e.amountMinor, e.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Fuera del div con scroll horizontal, que también cuenta como scroll. */}
      <ShowMoreButton
        ref={sentinelRef}
        remaining={remaining}
        onClick={showMore}
      />
    </>
  );
}
