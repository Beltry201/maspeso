import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ChatScreen } from "@/components/chat-screen";
import { AppRail, type AppView } from "@/components/app-rail";
import { AppShell } from "@/components/app-shell";
import {
  SettingsPanel,
  type SettingsSection,
} from "@/components/settings-panel";
import { FotoView } from "@/components/foto-view";
import { LandingView } from "@/components/landing-view";
import { ImportModal } from "@/components/import-modal";
import { ManualEntryModal } from "@/components/manual-entry-modal";
import { IngresosView } from "@/components/ingresos-view";
import { InversionesView } from "@/components/inversiones-view";
import { MetasView } from "@/components/metas-view";
import { MovimientoView } from "@/components/movimiento-view";
import { ObligacionesView } from "@/components/obligaciones-view";
import { CalendarioView } from "@/components/calendario-view";
import { PaymentPlanView } from "@/components/payment-plan-view";
import { BaseCurrencySelect } from "@/components/base-currency-select";
import { ShortcutsHint } from "@/components/shortcuts-hint";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAppShortcuts } from "@/hooks/use-app-shortcuts";
import {
  flushOnAppClose,
  startAnalyticsLifecycle,
  startClickCapture,
  stopClickCapture,
  track,
} from "@/lib/analytics";
import {
  bootDiagnostics,
  errorMessage,
  logError,
} from "@/lib/diagnostics";
import { checkDbHealth, NotInTauriError } from "@/lib/db";
import {
  countPendingProposals,
  refreshInterceptInbox,
  syncAllMailboxes,
} from "@/lib/email";
import {
  loadCashflowSnapshot,
  type CashflowSnapshot,
} from "@/lib/cashflow";
import {
  addContribution,
  clearObligationSatisfied,
  loadLedgerSnapshot,
  markObligationSatisfied,
  updateBaseCurrency,
} from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { computeMoneyPicture } from "@/lib/money-picture";
import type {
  BankAccountWithInstruments,
  Debt,
  HeroGoal,
  IncomeStream,
  MoneyPicture,
  Subscription,
} from "@/lib/types";
import {
  openAlertAction,
  runAlertsTick,
  type Alert,
} from "@/lib/alerts";
import { isTauri } from "@tauri-apps/api/core";
import { notesForVersion } from "@/lib/release-notes";
import {
  checkForAppUpdate,
  downloadAndInstallUpdate,
} from "@/lib/updater";
import type { Update } from "@tauri-apps/plugin-updater";

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      picture: MoneyPicture;
      cashflow: CashflowSnapshot;
      debts: Debt[];
      subscriptions: Subscription[];
      incomes: IncomeStream[];
      accounts: BankAccountWithInstruments[];
    }
  | { status: "error"; message: string; kind?: "browser" | "db" };

const VIEW_TITLES: Record<AppView, string> = {
  landing: "Inicio",
  foto: "Maspeso",
  movimiento: "Movimiento",
  metas: "Metas",
  plan: "Plan de pagos",
  calendario: "Calendario",
  obligaciones: "Obligaciones",
  ingresos: "Ingresos",
  inversiones: "Inversiones",
  chat: "Agente",
};

type CanvasView = Exclude<AppView, "chat">;

export default function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [view, setView] = useState<AppView>("landing");
  /** Última vista de canvas — para volver desde el chat y sus chips. */
  const [canvasView, setCanvasView] = useState<CanvasView>("landing");
  const [agentSeed, setAgentSeed] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("general");
  const [connectionsEpoch, setConnectionsEpoch] = useState(0);
  const [pendingInterceptCount, setPendingInterceptCount] = useState(0);
  const [interceptEpoch, setInterceptEpoch] = useState(0);
  const [ledgerEpoch, setLedgerEpoch] = useState(0);
  const [alertsEpoch, setAlertsEpoch] = useState(0);
  const [emailSyncing, setEmailSyncing] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    await checkDbHealth();
    const [snap, cashflow, pending] = await Promise.all([
      loadLedgerSnapshot(),
      loadCashflowSnapshot(),
      countPendingProposals(),
    ]);
    const picture = computeMoneyPicture(snap);
    setPendingInterceptCount(pending);
    setLedgerEpoch((n) => n + 1);
    setState({
      status: "ready",
      picture,
      cashflow,
      debts: snap.debts,
      subscriptions: snap.subscriptions,
      incomes: snap.incomes,
      accounts: snap.accounts,
    });
  }, []);

  const refreshIntercept = useCallback(async () => {
    setInterceptEpoch((n) => n + 1);
    const pending = await countPendingProposals();
    setPendingInterceptCount(pending);
    await refresh();
  }, [refresh]);

  const handleRefreshEmails = useCallback(async () => {
    setEmailSyncing(true);
    try {
      await refreshInterceptInbox();
      await refreshIntercept();
      setAlertsEpoch((n) => n + 1);
    } catch (err) {
      logError("email", errorMessage(err), { kind: "manual_refresh" });
    } finally {
      setEmailSyncing(false);
    }
  }, [refreshIntercept]);

  useEffect(() => {
    if (!isTauri() || state.status !== "ready") return;
    const id = window.setInterval(() => {
      void syncAllMailboxes()
        .then(async () => {
          const pending = await countPendingProposals();
          setPendingInterceptCount(pending);
          setInterceptEpoch((n) => n + 1);
          setAlertsEpoch((n) => n + 1);
        })
        .catch((err: unknown) => {
          logError("email", errorMessage(err), { kind: "poll_sync" });
        });
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [state.status]);

  // Alertas N1: materializar agenda + entregar due al boot y cada ~15 min
  useEffect(() => {
    if (state.status !== "ready") return;
    const tick = () => {
      void runAlertsTick()
        .then(() => setAlertsEpoch((n) => n + 1))
        .catch(() => undefined);
    };
    tick();
    const id = window.setInterval(tick, 15 * 60 * 1000);
    const onFocus = () => tick();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [state.status, ledgerEpoch]);

  // Updater: check silencioso al estar listo (no bloquea Foto).
  useEffect(() => {
    if (state.status !== "ready" || !isTauri()) return;
    let cancelled = false;
    void checkForAppUpdate().then((result) => {
      if (cancelled || result.status !== "available") return;
      setPendingUpdate(result.update);
      setUpdateVersion(result.version);
    });
    return () => {
      cancelled = true;
    };
  }, [state.status]);

  useEffect(() => {
    let cancelled = false;

    void bootDiagnostics();

    refresh()
      .then(async () => {
        if (cancelled) return;
        if (isTauri()) {
          await syncAllMailboxes().catch((err: unknown) => {
            logError("email", errorMessage(err), { kind: "boot_sync" });
          });
          const pending = await countPendingProposals();
          if (!cancelled) setPendingInterceptCount(pending);
        }
        if (cancelled) return;
        await startAnalyticsLifecycle();
        startClickCapture();
        void track("nav.view", { view: "landing", source: "boot" });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const kind = err instanceof NotInTauriError ? "browser" : "db";
        logError("boot", errorMessage(err), { kind });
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

  const closingRef = useRef(false);
  useEffect(() => {
    const onUnload = () => {
      if (closingRef.current) return;
      closingRef.current = true;
      void flushOnAppClose();
    };
    window.addEventListener("pagehide", onUnload);
    window.addEventListener("beforeunload", onUnload);

    let unlisten: (() => void) | undefined;
    if (isTauri()) {
      void getCurrentWindow()
        .onCloseRequested(async (event) => {
          if (closingRef.current) return;
          closingRef.current = true;
          event.preventDefault();
          try {
            await flushOnAppClose();
          } finally {
            stopClickCapture();
            await getCurrentWindow().destroy();
          }
        })
        .then((fn) => {
          unlisten = fn;
        });
    }

    return () => {
      window.removeEventListener("pagehide", onUnload);
      window.removeEventListener("beforeunload", onUnload);
      unlisten?.();
      stopClickCapture();
    };
  }, []);

  const picture = state.status === "ready" ? state.picture : null;
  const cashflow = state.status === "ready" ? state.cashflow : null;
  const debts = state.status === "ready" ? state.debts : [];
  const subscriptions =
    state.status === "ready" ? state.subscriptions : [];
  const incomes = state.status === "ready" ? state.incomes : [];
  const accounts = state.status === "ready" ? state.accounts : [];

  const navigate = useCallback((next: AppView) => {
    setView(next);
    if (next !== "chat") setCanvasView(next);
    void track("nav.view", { view: next });
  }, []);

  function openAgentWith(seed: string) {
    setAgentSeed(seed);
    navigate("chat");
  }

  /** ⌘B: alterna entre el chat y la última vista de canvas. */
  const toggleAgent = useCallback(() => {
    navigate(view === "chat" ? canvasView : "chat");
  }, [view, canvasView, navigate]);

  const setImportOpenTracked = useCallback((open: boolean) => {
    setImportOpen((prev) => {
      if (prev !== open) {
        void track(open ? "overlay.open" : "overlay.close", {
          overlay: "import",
        });
      }
      return open;
    });
  }, []);

  const setManualEntryOpenTracked = useCallback((open: boolean) => {
    setManualEntryOpen((prev) => {
      if (prev !== open) {
        void track(open ? "overlay.open" : "overlay.close", {
          overlay: "manual",
        });
      }
      return open;
    });
  }, []);

  const setSettingsOpenTracked = useCallback((open: boolean) => {
    setSettingsOpen((prev) => {
      if (prev !== open) {
        void track(open ? "overlay.open" : "overlay.close", {
          overlay: "settings",
        });
      }
      return open;
    });
  }, []);

  const openImport = useCallback(() => setImportOpenTracked(true), [setImportOpenTracked]);
  const openManualEntry = useCallback(
    () => setManualEntryOpenTracked(true),
    [setManualEntryOpenTracked],
  );
  const openSettings = useCallback(
    (section: SettingsSection = "general") => {
      setSettingsSection(section);
      setSettingsOpenTracked(true);
    },
    [setSettingsOpenTracked],
  );

  const handleOpenAlert = useCallback(
    (alert: Alert) => {
      openAlertAction(alert, {
        setView: (v) => navigate(v as AppView),
        onSeed: (seed) => {
          setAgentSeed(seed);
          navigate("chat");
        },
        openSettings: (section) => openSettings(section as SettingsSection),
        onGoToLiquidez: openImport,
      });
      setAlertsEpoch((n) => n + 1);
    },
    [navigate, openSettings, openImport],
  );

  useAppShortcuts({
    onToggleAgent: toggleAgent,
    onNavigate: navigate,
    onImport: openImport,
    onManualEntry: openManualEntry,
    onSettings: () => openSettings("general"),
    blocked: importOpen || manualEntryOpen || settingsOpen,
  });

  return (
    <AppShell
      wide={
        view === "landing" ||
        view === "foto" ||
        view === "movimiento" ||
        view === "calendario"
      }
      full={view === "chat"}
      rail={
        <AppRail
          active={view}
          onNavigate={navigate}
          onImport={openImport}
          onOpenSettings={() => openSettings("general")}
        />
      }
    >
      {view !== "chat" && view !== "landing" && (
        <header className="mb-12 flex items-start justify-between gap-4">
          <p className="font-display text-2xl font-semibold tracking-tight text-foreground">
            {VIEW_TITLES[view]}
          </p>
          {state.status === "ready" && picture && (
            <BaseCurrencySelect
              value={picture.baseCurrency}
              onChange={(currency) => {
                void (async () => {
                  await updateBaseCurrency(currency);
                  await refresh();
                })().catch(() => undefined);
              }}
            />
          )}
        </header>
      )}
      {view === "landing" && state.status === "ready" && picture && (
        <div className="mb-6 flex justify-end">
          <BaseCurrencySelect
            value={picture.baseCurrency}
            onChange={(currency) => {
              void (async () => {
                await updateBaseCurrency(currency);
                await refresh();
              })().catch(() => undefined);
            }}
          />
        </div>
      )}

      {state.status === "loading" && <MoneyPictureSkeleton />}
      {state.status === "error" && (
        <DbError message={state.message} kind={state.kind} />
      )}
      {state.status === "ready" && picture && (
        <>
          {view === "chat" && (
            <ChatScreen
              hasHeroGoal={!!picture.heroGoal}
              onLedgerChanged={() => {
                void refresh().catch(() => undefined);
              }}
              hasData={picture.hasAnyData}
              onOpenSettings={() => openSettings("connections")}
              onOpenSettingsSection={(section) => openSettings(section)}
              onOpenImport={openImport}
              connectionsEpoch={connectionsEpoch}
              seed={agentSeed}
              onSeedConsumed={() => setAgentSeed(null)}
            />
          )}
          {view === "landing" && (
            <LandingView
              picture={picture}
              cashflow={cashflow}
              onSeed={openAgentWith}
              onImport={openImport}
              onGoToGoals={() => navigate("metas")}
              onGoToObligaciones={() => navigate("obligaciones")}
            />
          )}
          {view === "foto" && (
            <FotoView
              picture={picture}
              cashflow={cashflow}
              debts={debts}
              accounts={accounts}
              subscriptions={subscriptions}
              alertsEpoch={alertsEpoch}
              onOpenAlert={handleOpenAlert}
              onTalk={() => navigate("chat")}
              onSeed={openAgentWith}
              onImport={openImport}
              onManualEntry={openManualEntry}
              onGoToGoals={() => navigate("metas")}
              onGoToObligaciones={() => navigate("obligaciones")}
              onGoToPlan={() => navigate("plan")}
              onGoToIngresos={() => navigate("ingresos")}
              onGoToInversiones={() => navigate("inversiones")}
              onGoToLiquidez={openImport}
            />
          )}
          {view === "movimiento" && (
            <MovimientoView
              cashflow={cashflow}
              pendingCount={pendingInterceptCount}
              interceptRefreshKey={interceptEpoch}
              emailSyncing={emailSyncing}
              onImport={openImport}
              onOpenAccounts={openImport}
              onManualEntry={openManualEntry}
              onOpenEmailSetup={() => openSettings("integrations")}
              onRefreshEmails={() => {
                void handleRefreshEmails().catch(() => undefined);
              }}
              onInterceptChanged={() => {
                void refreshIntercept().catch(() => undefined);
              }}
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
                void track("feature.goal_contribute", { outcome: "success" });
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
          {view === "plan" && (
            <PaymentPlanView
              cashflow={cashflow}
              refreshKey={ledgerEpoch}
              onSeed={openAgentWith}
              onGoToMetas={() => navigate("metas")}
            />
          )}
          {view === "calendario" && (
            <CalendarioView
              debts={debts}
              subscriptions={subscriptions}
              refreshKey={ledgerEpoch}
              onMarkSatisfied={async (kind, id) => {
                await markObligationSatisfied(kind, id);
                void track("feature.obligation_satisfied", { kind });
                await refresh();
              }}
              onClearSatisfied={async (kind, id) => {
                await clearObligationSatisfied(kind, id);
                void track("feature.obligation_unsatisfied", { kind });
                await refresh();
              }}
              onGoToObligaciones={() => navigate("obligaciones")}
            />
          )}
          {view === "obligaciones" && (
            <ObligacionesView
              debts={debts}
              subscriptions={subscriptions}
              accounts={accounts}
              onMarkSatisfied={async (kind, id) => {
                await markObligationSatisfied(kind, id);
                void track("feature.obligation_satisfied", { kind });
                await refresh();
              }}
              onClearSatisfied={async (kind, id) => {
                await clearObligationSatisfied(kind, id);
                void track("feature.obligation_unsatisfied", { kind });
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
          {view === "inversiones" && (
            <InversionesView
              investments={picture.investments}
              onSeed={openAgentWith}
            />
          )}
          {view === "ingresos" && (
            <IngresosView
              incomes={incomes}
              obligationsMonthCop={picture.obligationsMonthCop}
              baseCurrency={picture.baseCurrency}
              onChanged={() => {
                void refresh().catch(() => undefined);
              }}
              onTalk={() =>
                openAgentWith(
                  "Quiero registrar o ajustar mis ingresos (salario, proyectos, rentas). Pregúntame lo mínimo.",
                )
              }
              onGoToObligaciones={() => navigate("obligaciones")}
            />
          )}
        </>
      )}

      <ImportModal
        open={importOpen}
        onOpenChange={setImportOpenTracked}
        onConfirmed={() => {
          void track("feature.import", { outcome: "success" });
          void refresh().catch(() => undefined);
        }}
        onAccountsChanged={() => {
          void refresh().catch(() => undefined);
        }}
        onOpenSettings={(section) =>
          openSettings(section ?? "connections")
        }
      />

      <ManualEntryModal
        open={manualEntryOpen}
        onOpenChange={setManualEntryOpenTracked}
        onSaved={() => {
          void track("feature.manual_entry", { outcome: "success" });
          void refresh().catch(() => undefined);
        }}
      />

      <SettingsPanel
        open={settingsOpen}
        onOpenChange={setSettingsOpenTracked}
        initialSection={settingsSection}
        onSaved={() => {
          setConnectionsEpoch((n) => n + 1);
          void refreshIntercept().catch(() => undefined);
        }}
      />

      {state.status === "ready" && <ShortcutsHint />}

      <AlertDialog
        open={pendingUpdate != null}
        onOpenChange={(open) => {
          if (!open && !updateBusy) {
            setPendingUpdate(null);
            setUpdateVersion(null);
            setUpdateError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hay una versión nueva
              {updateVersion ? ` (${updateVersion})` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {(() => {
                  const notes = updateVersion
                    ? notesForVersion(updateVersion)
                    : null;
                  if (notes) {
                    return (
                      <ul className="list-disc space-y-1 pl-4 text-left">
                        {notes.highlights.map((h) => (
                          <li key={h}>{h}</li>
                        ))}
                      </ul>
                    );
                  }
                  if (pendingUpdate?.body) {
                    return (
                      <p className="whitespace-pre-wrap text-left">
                        {pendingUpdate.body.slice(0, 480)}
                      </p>
                    );
                  }
                  return (
                    <p>
                      Se actualiza en esta instalación. Tus datos se quedan en
                      la máquina.
                    </p>
                  );
                })()}
                <p>¿Actualizar ahora?</p>
                {updateError ? (
                  <p className="text-destructive">{updateError}</p>
                ) : null}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updateBusy}>Después</AlertDialogCancel>
            <AlertDialogAction
              disabled={updateBusy || !pendingUpdate}
              onClick={(e) => {
                e.preventDefault();
                if (!pendingUpdate) return;
                setUpdateBusy(true);
                setUpdateError(null);
                void downloadAndInstallUpdate(pendingUpdate).then((r) => {
                  if (r.status === "error") {
                    setUpdateBusy(false);
                    setUpdateError(r.message);
                  }
                });
              }}
            >
              {updateBusy ? "Actualizando…" : "Actualizar ahora"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
