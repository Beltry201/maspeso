import { useCallback, useEffect, useState } from "react";
import { AgentPanel } from "@/components/agent-panel";
import { AppRail, type AppView } from "@/components/app-rail";
import { AppShell } from "@/components/app-shell";
import { ConnectionsPanel } from "@/components/connections-panel";
import { FotoView } from "@/components/foto-view";
import { ImportModal } from "@/components/import-modal";
import { ManualEntryModal } from "@/components/manual-entry-modal";
import { MetasView } from "@/components/metas-view";
import { MovimientoView } from "@/components/movimiento-view";
import { ObligacionesView } from "@/components/obligaciones-view";
import { ShortcutsHint } from "@/components/shortcuts-hint";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppShortcuts } from "@/hooks/use-app-shortcuts";
import { checkDbHealth, NotInTauriError } from "@/lib/db";
import {
  loadCashflowSnapshot,
  type CashflowSnapshot,
} from "@/lib/cashflow";
import {
  addContribution,
  clearObligationSatisfied,
  loadLedgerSnapshot,
  markObligationSatisfied,
} from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { computeMoneyPicture } from "@/lib/money-picture";
import type { Debt, HeroGoal, MoneyPicture, Subscription } from "@/lib/types";

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      picture: MoneyPicture;
      cashflow: CashflowSnapshot;
      debts: Debt[];
      subscriptions: Subscription[];
    }
  | { status: "error"; message: string; kind?: "browser" | "db" };

const VIEW_TITLES: Record<AppView, string> = {
  foto: "Maspeso",
  movimiento: "Movimiento",
  metas: "Metas",
  obligaciones: "Obligaciones",
};

/** ≥1024px: agente dockeado (reflow); debajo: Sheet. */
function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(
    () => window.matchMedia("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

export default function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [view, setView] = useState<AppView>("foto");
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentSeed, setAgentSeed] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionsEpoch, setConnectionsEpoch] = useState(0);
  const isDesktop = useIsDesktop();

  const refresh = useCallback(async () => {
    await checkDbHealth();
    const [snap, cashflow] = await Promise.all([
      loadLedgerSnapshot(),
      loadCashflowSnapshot(),
    ]);
    const picture = computeMoneyPicture(snap);
    setState({
      status: "ready",
      picture,
      cashflow,
      debts: snap.debts,
      subscriptions: snap.subscriptions,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    refresh()
      .catch((err: unknown) => {
        if (cancelled) return;
        const kind = err instanceof NotInTauriError ? "browser" : "db";
        setState({
          status: "error",
          kind,
          message: err instanceof Error ? err.message : String(err),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const picture = state.status === "ready" ? state.picture : null;
  const cashflow = state.status === "ready" ? state.cashflow : null;
  const debts = state.status === "ready" ? state.debts : [];
  const subscriptions =
    state.status === "ready" ? state.subscriptions : [];

  function openAgentWith(seed: string) {
    setAgentSeed(seed);
    setAgentOpen(true);
  }

  const toggleAgent = useCallback(() => {
    setAgentOpen((v) => !v);
  }, []);

  const openImport = useCallback(() => setImportOpen(true), []);
  const openManualEntry = useCallback(() => setManualEntryOpen(true), []);
  const openConnections = useCallback(() => setConnectionsOpen(true), []);

  useAppShortcuts({
    onToggleAgent: toggleAgent,
    onNavigate: setView,
    onImport: openImport,
    onManualEntry: openManualEntry,
    onConnections: openConnections,
    blocked: importOpen || manualEntryOpen || connectionsOpen,
  });

  return (
    <AppShell
      rail={
        <AppRail
          active={view}
          onNavigate={setView}
          agentOpen={agentOpen}
          onToggleAgent={toggleAgent}
          onImport={openImport}
          onOpenConnections={openConnections}
        />
      }
      agent={
        <AgentPanel
          variant={isDesktop ? "dock" : "sheet"}
          activeView={view}
          hasHeroGoal={!!picture?.heroGoal}
          open={agentOpen}
          onOpenChange={setAgentOpen}
          onLedgerChanged={() => {
            void refresh().catch(() => undefined);
          }}
          hasData={picture?.hasAnyData ?? false}
          onOpenConnections={() => setConnectionsOpen(true)}
          connectionsEpoch={connectionsEpoch}
          seed={agentSeed}
          onSeedConsumed={() => setAgentSeed(null)}
        />
      }
    >
      <header className="mb-12">
        <p className="font-display text-2xl font-semibold tracking-tight text-foreground">
          {VIEW_TITLES[view]}
        </p>
      </header>

      {state.status === "loading" && <MoneyPictureSkeleton />}
      {state.status === "error" && (
        <DbError message={state.message} kind={state.kind} />
      )}
      {state.status === "ready" && picture && (
        <>
          {view === "foto" && (
            <FotoView
              picture={picture}
              onTalk={() => setAgentOpen(true)}
              onRegisterLiquidity={() => openAgentWith("edit_cash")}
              onGoToGoals={() => setView("metas")}
              onGoToObligaciones={() => setView("obligaciones")}
            />
          )}
          {view === "movimiento" && (
            <MovimientoView
              cashflow={cashflow}
              onImport={() => setImportOpen(true)}
              onOpenAccounts={() => setImportOpen(true)}
              onManualEntry={() => setManualEntryOpen(true)}
              onSortOther={() =>
                openAgentWith(
                  "Mira mis egresos con getCashflow: la categoría “Otro” concentra buena parte del gasto de mis extractos. Ayúdame a entender qué puede estar ahí y cómo ordenarlo en categorías más útiles.",
                )
              }
            />
          )}
          {view === "metas" && (
            <MetasView
              goals={picture.activeGoals}
              onContribute={async (goalId, amountMinor) => {
                await addContribution({ goalId, amountMinor });
                await refresh();
              }}
              onAdjustPlan={(goal: HeroGoal) =>
                openAgentWith(
                  `Revisa el plan de mi meta "${goal.title}" (id ${goal.id}; llevo ${formatMoney(goal.savedMinor, goal.currency)} de ${formatMoney(goal.targetAmountMinor, goal.currency)}). ¿Sigue cabiendo en lo libre junto con mis otras metas? Si hay que ajustar el aporte mensual, el target o la fecha, propónmelo con set_goal_plan (no reemplaces otras metas).`,
                )
              }
              onNewGoal={() => openAgentWith("new_goal")}
            />
          )}
          {view === "obligaciones" && (
            <ObligacionesView
              debts={debts}
              subscriptions={subscriptions}
              onMarkSatisfied={async (kind, id) => {
                await markObligationSatisfied(kind, id);
                await refresh();
              }}
              onClearSatisfied={async (kind, id) => {
                await clearObligationSatisfied(kind, id);
                await refresh();
              }}
              onChanged={() => {
                void refresh().catch(() => undefined);
              }}
              onTalk={() =>
                openAgentWith(
                  "Quiero registrar o revisar mis deudas y suscripciones. Pregúntame lo mínimo.",
                )
              }
            />
          )}
        </>
      )}

      <ImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        onConfirmed={() => {
          void refresh().catch(() => undefined);
        }}
        onOpenConnections={() => setConnectionsOpen(true)}
      />

      <ManualEntryModal
        open={manualEntryOpen}
        onOpenChange={setManualEntryOpen}
        onSaved={() => {
          void refresh().catch(() => undefined);
        }}
      />

      <ConnectionsPanel
        open={connectionsOpen}
        onOpenChange={setConnectionsOpen}
        onSaved={() => setConnectionsEpoch((n) => n + 1)}
      />

      {view === "foto" && state.status === "ready" && (
        <div className="pointer-events-none fixed bottom-4 left-[4.25rem] z-10 max-w-[10.5rem]">
          <ShortcutsHint />
        </div>
      )}
    </AppShell>
  );
}

function MoneyPictureSkeleton() {
  return (
    <section className="flex flex-1 flex-col justify-center gap-6">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-14 w-56" />
      <Skeleton className="h-12 w-full max-w-md" />
      <Skeleton className="mt-6 h-10 w-48" />
    </section>
  );
}

function DbError({
  message,
  kind,
}: {
  message: string;
  kind?: "browser" | "db";
}) {
  const title =
    kind === "browser"
      ? "Abre la ventana de escritorio"
      : "No pude abrir la base local";

  return (
    <section className="flex flex-1 flex-col justify-center gap-4">
      <p className="text-sm font-medium text-destructive">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      {kind !== "browser" && (
        <p className="text-sm text-muted-foreground">
          Reinicia con <code className="text-foreground">npm run tauri dev</code>
          . Si sigue fallando, revisa permisos de escritura en el directorio de
          datos.
        </p>
      )}
    </section>
  );
}
