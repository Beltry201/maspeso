import { Plus, Upload } from "lucide-react";
import { CashflowCharts } from "@/components/cashflow-charts";
import { Button } from "@/components/ui/button";
import type { CashflowSnapshot } from "@/lib/cashflow";

type Props = {
  cashflow: CashflowSnapshot | null;
  onImport: () => void;
  onManualEntry: () => void;
  onSortOther: () => void;
  /** Abre el modal de cuentas de banco (universo). */
  onOpenAccounts: () => void;
};

/** Job: ver cómo viene el flujo — y sumar un movimiento a mano. */
export function MovimientoView({
  cashflow,
  onImport,
  onManualEntry,
  onSortOther,
  onOpenAccounts,
}: Props) {
  if (!cashflow || cashflow.months.length === 0) {
    return (
      <section className="flex flex-1 flex-col justify-center gap-4">
        <p className="text-sm font-medium text-foreground">
          Aún no hay movimiento
        </p>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          Registra un gasto o ingreso a mano, o trae un extracto del banco
          (Excel, CSV, PDF o pantallazo).
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" className="gap-2" onClick={onManualEntry}>
            <Plus className="size-4" aria-hidden />
            Registrar movimiento
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="gap-2"
            onClick={onImport}
          >
            <Upload className="size-4" aria-hidden />
            Traer extracto
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6 py-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={onImport}
        >
          <Upload className="size-3.5" aria-hidden />
          Traer extracto
        </Button>
        <Button
          type="button"
          size="sm"
          className="gap-1.5"
          onClick={onManualEntry}
        >
          <Plus className="size-3.5" aria-hidden />
          Registrar
        </Button>
      </div>
      <CashflowCharts
        cashflow={cashflow}
        onSortOther={onSortOther}
        onOpenAccounts={onOpenAccounts}
      />
    </section>
  );
}
