import { useState } from "react";
import { Plus, RefreshCw, Upload } from "lucide-react";
import { CashflowCharts } from "@/components/cashflow-charts";
import { InterceptInbox } from "@/components/intercept-inbox";
import { MovementsTable } from "@/components/movements-table";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CashflowSnapshot } from "@/lib/cashflow";

type Props = {
  cashflow: CashflowSnapshot | null;
  pendingCount: number;
  interceptRefreshKey: number;
  emailSyncing?: boolean;
  onImport: () => void;
  onManualEntry: () => void;
  onSortOther: () => void;
  onOpenAccounts: () => void;
  onInterceptChanged: () => void;
  onOpenEmailSetup: () => void;
  onRefreshEmails: () => void;
};

/** Job: ver cómo viene el flujo — y sumar un movimiento a mano. */
export function MovimientoView({
  cashflow,
  pendingCount,
  interceptRefreshKey,
  emailSyncing = false,
  onImport,
  onManualEntry,
  onSortOther,
  onOpenAccounts,
  onInterceptChanged,
  onOpenEmailSetup,
  onRefreshEmails,
}: Props) {
  const hasCashflow = cashflow && cashflow.months.length > 0;
  const hasPending = pendingCount > 0;
  const [tab, setTab] = useState(hasPending ? "pending" : "chart");
  // Al resolver el último pendiente esa pestaña desaparece.
  const activeTab = tab === "pending" && !hasPending ? "chart" : tab;

  if (!hasCashflow && !hasPending) {
    return (
      <section className="flex flex-1 flex-col justify-center gap-4">
        <p className="text-sm font-medium text-foreground">
          Aún no hay movimiento
        </p>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          Conecta tu correo para capturar alertas del banco solas, registra un
          gasto a mano, o trae un extracto.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" className="gap-2" onClick={onOpenEmailSetup}>
            Conectar correo
          </Button>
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
      <Tabs value={activeTab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            {hasPending && (
              <TabsTrigger value="pending">
                Pendientes
                <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold tabular text-primary">
                  {pendingCount}
                </span>
              </TabsTrigger>
            )}
            <TabsTrigger value="chart">Gráfica</TabsTrigger>
            <TabsTrigger value="table">Movimientos</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={emailSyncing}
              className="gap-1.5"
              onClick={onRefreshEmails}
            >
              <RefreshCw
                className={`size-3.5 ${emailSyncing ? "animate-spin" : ""}`}
                aria-hidden
              />
              Buscar correos
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onOpenEmailSetup}
            >
              Correo
            </Button>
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
        </div>

        {hasPending && (
          <TabsContent value="pending">
            <InterceptInbox
              refreshKey={interceptRefreshKey}
              onChanged={onInterceptChanged}
              showRefresh={false}
            />
          </TabsContent>
        )}

        <TabsContent value="chart">
          {hasCashflow ? (
            <div className="mx-auto w-full max-w-2xl">
              <CashflowCharts
                cashflow={cashflow}
                onSortOther={onSortOther}
                onOpenAccounts={onOpenAccounts}
              />
            </div>
          ) : (
            <p className="py-8 text-sm text-muted-foreground">
              Confirma movimientos pendientes o trae un extracto para ver la
              gráfica.
            </p>
          )}
        </TabsContent>

        <TabsContent value="table">
          <MovementsTable
            refreshKey={(cashflow?.totals.entryCount ?? 0) + interceptRefreshKey}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
