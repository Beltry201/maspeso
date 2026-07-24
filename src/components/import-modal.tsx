import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileSpreadsheet,
  Fingerprint,
  ImageIcon,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { hasUsableLlm, isConnectionConfigured } from "@/lib/agent";
import {
  ENTRY_CATEGORIES,
  INSTITUTION_SUGGESTIONS,
  archiveInstrument,
  categoryLabel,
  confirmImport,
  confirmMany,
  createBankAccount,
  getInstrumentOverview,
  getStatementDetail,
  isIncomeCategory,
  listBankAccounts,
  listInstrumentPreviews,
  makeJobs,
  mergeDetectedSubscriptions,
  openStatementFile,
  recomputeBriefTotals,
  renameStatement,
  runImportQueue,
  updateInstrumentDeclaration,
  identifyCreditCard,
  syncCreditInstrumentDebt,
  type CardResearchStatus,
  type ImportJob,
  type InstrumentOverview,
  type InstrumentPreview,
  type StatementDetail,
} from "@/lib/import";
import type { SubscriptionToCreate } from "@/lib/import/confirm";
import { loadProfile, updateCashOnHand } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { parseAmountToMinor } from "@/lib/parse-amount";
import type {
  BankAccountWithInstruments,
  Currency,
  ImportBrief,
  Instrument,
  PaymentStrategy,
  ProposedEntry,
  SubscriptionCycle,
} from "@/lib/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmed: () => void;
  /** Tras crear cuenta, archivar o declarar saldo. */
  onAccountsChanged?: () => void;
  onOpenSettings: (section?: "connections" | "integrations") => void;
};

type View =
  | { step: "universe" }
  | { step: "newAccount" }
  | { step: "instrument" }
  | { step: "statement"; batchId: string }
  | { step: "drop" }
  | { step: "queue" }
  | { step: "review"; jobId: string }
  | {
      step: "done";
      monthsSaved: number;
      entriesSaved: number;
      subscriptionsCreated: number;
      failures: Array<{ sourceName: string; error: string }>;
    }
  | { step: "error"; message: string };

const CURRENCIES: Currency[] = ["COP", "USD", "MXN"];

type BalanceEditorTarget =
  | {
      kind: "instrument";
      instrumentId: string;
      title: string;
      currency: Currency;
      instrumentKind: Instrument["kind"];
      balanceMinor: number | null;
      paymentDueDay: number | null;
      statementCloseDay: number | null;
      productLabel: string | null;
      paymentStrategy: PaymentStrategy | null;
    }
  | {
      kind: "cash";
      currency: Currency;
      balanceMinor: number | null;
    };

/** Propuesta de suscripción del lote, editable por el usuario. */
type SubProposal = {
  key: string;
  label: string;
  amountMinor: number;
  cycle: SubscriptionCycle;
  /** 0 = agregada a mano por el usuario. */
  monthsSeen: number;
  alreadyTracked: boolean;
  selected: boolean;
};

const CYCLE_LABELS: Record<SubscriptionCycle, string> = {
  weekly: "semana",
  monthly: "mes",
  yearly: "año",
};

function instrumentIcon(kind: Instrument["kind"]) {
  if (kind === "credit") return <CreditCard className="size-3.5" />;
  if (kind === "wallet") return <Wallet className="size-3.5" />;
  return <Landmark className="size-3.5" />;
}

export function ImportModal({
  open,
  onOpenChange,
  onConfirmed,
  onAccountsChanged,
  onOpenSettings,
}: Props) {
  const [view, setView] = useState<View>({ step: "universe" });
  const [accounts, setAccounts] = useState<BankAccountWithInstruments[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [cashExtraMinor, setCashExtraMinor] = useState<number | null>(null);
  const [cashExtraCurrency, setCashExtraCurrency] = useState<Currency | null>(
    null,
  );
  const [balanceEditor, setBalanceEditor] = useState<BalanceEditorTarget | null>(
    null,
  );
  const [cardResearch, setCardResearch] = useState<
    Record<string, CardResearchStatus>
  >({});
  const [cardResearchError, setCardResearchError] = useState<
    Record<string, string>
  >({});
  const [activeInstrument, setActiveInstrument] = useState<{
    instrument: Instrument;
    accountName: string;
  } | null>(null);
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [queueRunning, setQueueRunning] = useState(false);
  const [subProposals, setSubProposals] = useState<SubProposal[]>([]);
  const [savingAll, setSavingAll] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const activeAccountCurrency: Currency = (() => {
    if (!activeInstrument) return "COP";
    const acc = accounts.find((a) =>
      a.instruments.some((i) => i.id === activeInstrument.instrument.id),
    );
    return acc?.currency ?? "COP";
  })();

  // La cola trabaja sobre este array mutable; el estado React lo refleja.
  const jobsRef = useRef<ImportJob[]>([]);
  const cancelledRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const [list, profile] = await Promise.all([
        listBankAccounts(),
        loadProfile(),
      ]);
      setAccounts(list);
      setCashExtraMinor(profile.cashOnHandMinor);
      setCashExtraCurrency(profile.cashOnHandCurrency);
      setActiveInstrument((prev) => {
        if (!prev) return prev;
        for (const acc of list) {
          const inst = acc.instruments.find(
            (i) => i.id === prev.instrument.id,
          );
          if (inst) {
            return {
              instrument: inst,
              accountName: acc.label || acc.institution,
            };
          }
        }
        return prev;
      });
      setView((prev) =>
        prev.step === "universe" && list.length === 0
          ? { step: "newAccount" }
          : prev,
      );
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  const runCardResearch = useCallback(
    async (instrument: Instrument, accountName: string) => {
      const id = instrument.id;
      setCardResearch((prev) => ({ ...prev, [id]: "running" }));
      setCardResearchError((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      const result = await identifyCreditCard({
        instrumentId: id,
        institution: accountName,
        productHint: instrument.productLabel,
      });
      if (result.ok) {
        setCardResearch((prev) => ({ ...prev, [id]: "ok" }));
        await loadAccounts();
        onAccountsChanged?.();
        const acc = (await listBankAccounts()).find((a) =>
          a.instruments.some((i) => i.id === id),
        );
        const inst = acc?.instruments.find((i) => i.id === id);
        if (acc && inst?.kind === "credit") {
          await syncCreditInstrumentDebt(acc, inst);
          onAccountsChanged?.();
        }
      } else {
        setCardResearch((prev) => ({ ...prev, [id]: "failed" }));
        setCardResearchError((prev) => ({ ...prev, [id]: result.error }));
        if (result.needsSetup) {
          // Deja el modal abierto; el retry / copy apunta a Ajustes.
        }
      }
    },
    [loadAccounts, onAccountsChanged],
  );

  useEffect(() => {
    if (open) {
      cancelledRef.current = false;
      void loadAccounts();
    }
  }, [open, loadAccounts]);

  const reset = useCallback(() => {
    cancelledRef.current = true;
    setView({ step: "universe" });
    setActiveInstrument(null);
    setBalanceEditor(null);
    setJobs([]);
    jobsRef.current = [];
    setQueueRunning(false);
    setSubProposals([]);
    setSavingAll(false);
    setDragOver(false);
  }, []);

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  function syncJob(updated: ImportJob) {
    setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
  }

  function refreshMergedSubs() {
    const merged = mergeDetectedSubscriptions(jobsRef.current);
    // Conserva ediciones del usuario (nombre, monto, ciclo, selección) por key
    setSubProposals((prev) => {
      const prevByKey = new Map(prev.map((p) => [p.key, p]));
      const next: SubProposal[] = merged.map((s) => {
        const existing = prevByKey.get(s.key);
        if (existing) {
          return { ...existing, monthsSeen: s.monthsSeen };
        }
        return {
          key: s.key,
          label: s.label,
          amountMinor: s.amountMinor,
          cycle: "monthly",
          monthsSeen: s.monthsSeen,
          alreadyTracked: s.alreadyTracked,
          selected: !s.alreadyTracked,
        };
      });
      // Las agregadas a mano (o quitadas de detección) se mantienen
      const mergedKeys = new Set(merged.map((s) => s.key));
      for (const p of prev) {
        if (!mergedKeys.has(p.key)) next.push(p);
      }
      return next;
    });
  }

  function patchProposal(key: string, patch: Partial<SubProposal>) {
    setSubProposals((prev) =>
      prev.map((p) => (p.key === key ? { ...p, ...patch } : p)),
    );
  }

  function removeProposal(key: string) {
    setSubProposals((prev) => prev.filter((p) => p.key !== key));
  }

  function addProposal(label: string, amountMinor: number, cycle: SubscriptionCycle) {
    const key = `manual:${label.toLowerCase()}`;
    setSubProposals((prev) => {
      if (prev.some((p) => p.key === key)) return prev;
      return [
        ...prev,
        {
          key,
          label,
          amountMinor,
          cycle,
          monthsSeen: 0,
          alreadyTracked: false,
          selected: true,
        },
      ];
    });
  }

  function subscriptionsToCreate(): SubscriptionToCreate[] {
    return subProposals
      .filter((p) => p.selected && !p.alreadyTracked)
      .map((p) => ({
        key: p.key,
        label: p.label.trim() || "Suscripción",
        amountMinor: p.amountMinor,
        cycle: p.cycle,
      }));
  }

  async function startQueue() {
    if (!activeInstrument || queueRunning) return;
    setQueueRunning(true);
    try {
      await runImportQueue({
        jobs: jobsRef.current,
        instrumentId: activeInstrument.instrument.id,
        onUpdate: (job) => {
          syncJob(job);
          if (job.status === "ready") refreshMergedSubs();
        },
        isCancelled: () => cancelledRef.current,
      });
    } finally {
      setQueueRunning(false);
      refreshMergedSubs();
    }
  }

  function handleFiles(files: File[]) {
    if (files.length === 0) return;
    if (!hasUsableLlm()) {
      setView({
        step: "error",
        message:
          "Para leer extractos necesito un modelo con visión/texto. Conecta una API key en Ajustes → Conexiones.",
      });
      return;
    }
    const newJobs = makeJobs(files);
    jobsRef.current = [...jobsRef.current, ...newJobs];
    setJobs([...jobsRef.current]);
    setView({ step: "queue" });
    void startQueue();
  }

  function retryFailed() {
    for (const job of jobsRef.current) {
      if (job.status === "error") {
        job.status = "pending";
        job.error = null;
      }
    }
    setJobs([...jobsRef.current]);
    void startQueue();
  }

  function patchJobBrief(jobId: string, mutate: (brief: ImportBrief) => ImportBrief) {
    const job = jobsRef.current.find((j) => j.id === jobId);
    if (!job || !job.brief) return;
    job.brief = mutate(job.brief);
    syncJob({ ...job });
  }

  function patchEntry(jobId: string, localId: string, patch: Partial<ProposedEntry>) {
    patchJobBrief(jobId, (brief) =>
      recomputeBriefTotals({
        ...brief,
        entries: brief.entries.map((e) =>
          e.localId === localId ? { ...e, ...patch } : e,
        ),
      }),
    );
  }

  async function confirmOne(jobId: string) {
    const job = jobsRef.current.find((j) => j.id === jobId);
    if (!job || !job.brief || !activeInstrument) return;
    setSavingAll(true);
    try {
      const res = await confirmImport({
        brief: job.brief,
        sourceKind: job.sourceKind,
        sourceName: job.fileName,
        subscriptions: subscriptionsToCreate(),
        instrumentId: activeInstrument.instrument.id,
        fileHash: job.fileHash,
        file: job.file,
      });
      job.status = "confirmed";
      syncJob({ ...job });
      onConfirmed();

      const remaining = jobsRef.current.filter((j) => j.status === "ready");
      if (remaining.length > 0) {
        setView({ step: "queue" });
      } else {
        setView({
          step: "done",
          monthsSaved: 1,
          entriesSaved: res.entriesSaved,
          subscriptionsCreated: res.subscriptionsCreated,
          failures: [],
        });
      }
    } catch (err) {
      job.status = "error";
      job.error = err instanceof Error ? err.message : String(err);
      syncJob({ ...job });
      setView({ step: "queue" });
    } finally {
      setSavingAll(false);
    }
  }

  async function confirmAllReady() {
    if (!activeInstrument) return;
    const ready = jobsRef.current.filter(
      (j) => j.status === "ready" && j.brief,
    );
    if (ready.length === 0) return;
    setSavingAll(true);
    try {
      const res = await confirmMany({
        items: ready.map((j) => ({
          brief: j.brief!,
          sourceKind: j.sourceKind,
          sourceName: j.fileName,
          fileHash: j.fileHash,
          file: j.file,
        })),
        instrumentId: activeInstrument.instrument.id,
        subscriptions: subscriptionsToCreate(),
      });
      for (const j of ready) {
        const failed = res.failures.find((f) => f.sourceName === j.fileName);
        if (failed) {
          j.status = "error";
          j.error = failed.error;
        } else {
          j.status = "confirmed";
        }
      }
      setJobs([...jobsRef.current]);
      onConfirmed();
      setView({
        step: "done",
        monthsSaved: res.confirmed,
        entriesSaved: res.entriesSaved,
        subscriptionsCreated: res.subscriptionsCreated,
        failures: res.failures,
      });
    } finally {
      setSavingAll(false);
    }
  }

  const readyCount = jobs.filter((j) => j.status === "ready").length;
  const errorCount = jobs.filter((j) => j.status === "error").length;
  const reviewJob =
    view.step === "review" ? jobs.find((j) => j.id === view.jobId) : null;

  const headerCopy = (() => {
    if (view.step === "universe")
      return {
        title: "Liquidez",
        desc: "Saldos por cuenta (débito y crédito), efectivo y extractos.",
      };
    if (view.step === "newAccount")
      return {
        title: "Nueva cuenta",
        desc: "Solo banco y moneda. Débito y crédito se crean solos.",
      };
    if (view.step === "instrument")
      return {
        title: activeInstrument
          ? `${activeInstrument.accountName} · ${activeInstrument.instrument.label}`
          : "Cuenta",
        desc: "Balance del flujo, suscripciones vistas y extractos guardados.",
      };
    if (view.step === "statement")
      return {
        title: "Detalle del extracto",
        desc: "Lo que quedó identificado en ese mes.",
      };
    if (view.step === "drop")
      return {
        title: activeInstrument
          ? `${activeInstrument.accountName} · ${activeInstrument.instrument.label}`
          : "Traer extractos",
        desc: "Suelta hasta 24 meses de extractos: Excel, CSV, pantallazos.",
      };
    if (view.step === "queue" || view.step === "review")
      return {
        title: activeInstrument
          ? `${activeInstrument.accountName} · ${activeInstrument.instrument.label}`
          : "Extractos",
        desc: "Revisa cada mes o confirma todos los que están listos.",
      };
    return {
      title: "Traer extractos",
      desc: "Nada se guarda hasta que confirmes.",
    };
  })();

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[min(90vh,820px)] w-full max-w-2xl flex-col gap-0 overflow-hidden border-border bg-background p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-5 text-left">
          <DialogTitle className="font-display text-xl tracking-tight">
            {headerCopy.title}
          </DialogTitle>
          <DialogDescription>{headerCopy.desc}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-hidden">
          {view.step === "universe" && (
            <UniverseStep
              accounts={accounts}
              loading={loadingAccounts}
              cashExtraMinor={cashExtraMinor}
              cashExtraCurrency={cashExtraCurrency}
              onNewAccount={() => setView({ step: "newAccount" })}
              onPickInstrument={(instrument, accountName) => {
                setActiveInstrument({ instrument, accountName });
                setView({ step: "instrument" });
              }}
              onEditBalance={(instrument, accountName, currency) => {
                setBalanceEditor({
                  kind: "instrument",
                  instrumentId: instrument.id,
                  title: `${accountName} · ${instrument.label}`,
                  currency,
                  instrumentKind: instrument.kind,
                  balanceMinor: instrument.balanceMinor,
                  paymentDueDay: instrument.paymentDueDay,
                  statementCloseDay: instrument.statementCloseDay,
                  productLabel: instrument.productLabel,
                  paymentStrategy: instrument.paymentStrategy,
                });
              }}
              onEditCash={() => {
                setBalanceEditor({
                  kind: "cash",
                  currency: cashExtraCurrency ?? "COP",
                  balanceMinor: cashExtraMinor,
                });
              }}
              onArchiveInstrument={async (id) => {
                await archiveInstrument(id);
                await loadAccounts();
                onAccountsChanged?.();
              }}
            />
          )}

          {view.step === "newAccount" && (
            <NewAccountStep
              hasAccounts={accounts.length > 0}
              onBack={() => setView({ step: "universe" })}
              onCreate={async (institution, currency) => {
                const created = await createBankAccount({
                  institution,
                  currency,
                });
                await loadAccounts();
                onAccountsChanged?.();
                const debit = created.instruments.find(
                  (i) => i.kind === "debit",
                );
                if (debit) {
                  setActiveInstrument({
                    instrument: debit,
                    accountName: created.institution,
                  });
                  setView({ step: "instrument" });
                } else {
                  setView({ step: "universe" });
                }
              }}
            />
          )}

          {view.step === "instrument" && activeInstrument && (
            <InstrumentDetailStep
              instrument={activeInstrument.instrument}
              researchStatus={
                cardResearch[activeInstrument.instrument.id] ??
                (activeInstrument.instrument.productContext ? "ok" : "idle")
              }
              researchError={
                cardResearchError[activeInstrument.instrument.id] ?? null
              }
              onBack={() => {
                setActiveInstrument(null);
                setView({ step: "universe" });
              }}
              onImport={() => setView({ step: "drop" })}
              onOpenStatement={(batchId) =>
                setView({ step: "statement", batchId })
              }
              onEditBalance={() => {
                const acc = accounts.find((a) =>
                  a.instruments.some(
                    (i) => i.id === activeInstrument.instrument.id,
                  ),
                );
                const inst = activeInstrument.instrument;
                setBalanceEditor({
                  kind: "instrument",
                  instrumentId: inst.id,
                  title: `${activeInstrument.accountName} · ${inst.label}`,
                  currency: acc?.currency ?? "COP",
                  instrumentKind: inst.kind,
                  balanceMinor: inst.balanceMinor,
                  paymentDueDay: inst.paymentDueDay,
                  statementCloseDay: inst.statementCloseDay,
                  productLabel: inst.productLabel,
                  paymentStrategy: inst.paymentStrategy,
                });
              }}
              onResearchCard={() => {
                void runCardResearch(
                  activeInstrument.instrument,
                  activeInstrument.accountName,
                );
              }}
              onOpenSettings={onOpenSettings}
            />
          )}

          {view.step === "statement" && (
            <StatementDetailStep
              batchId={view.batchId}
              onBack={() => setView({ step: "instrument" })}
            />
          )}

          {view.step === "drop" && (
            <DropZone
              dragOver={dragOver}
              setDragOver={setDragOver}
              onPick={() => inputRef.current?.click()}
              onFiles={handleFiles}
              onBack={() => setView({ step: "instrument" })}
            />
          )}

          {view.step === "queue" && (
            <QueueStep
              jobs={jobs}
              running={queueRunning}
              proposals={subProposals}
              currency={activeAccountCurrency}
              onPatchProposal={patchProposal}
              onRemoveProposal={removeProposal}
              onAddProposal={addProposal}
              onOpenBrief={(jobId) => setView({ step: "review", jobId })}
            />
          )}

          {view.step === "review" && reviewJob?.brief && (
            <ReviewBrief
              brief={reviewJob.brief}
              subKeys={
                new Set(
                  subProposals
                    .filter((p) => p.selected || p.alreadyTracked)
                    .map((p) => p.key),
                )
              }
              onToggleSub={(key) => {
                const prop = subProposals.find((p) => p.key === key);
                if (prop) patchProposal(key, { selected: !prop.selected });
              }}
              onPatchEntry={(localId, patch) =>
                patchEntry(reviewJob.id, localId, patch)
              }
            />
          )}

          {view.step === "done" && (
            <div className="flex flex-col items-center justify-center gap-4 px-8 py-16 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Check className="size-6" />
              </div>
              <div>
                <p className="font-display text-lg font-semibold text-foreground">
                  {view.monthsSaved === 1
                    ? "Quedó un mes en tu ledger"
                    : `Quedaron ${view.monthsSaved} meses en tu ledger`}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {view.entriesSaved} movimientos guardados
                  {view.subscriptionsCreated > 0
                    ? ` · ${view.subscriptionsCreated} suscripción${view.subscriptionsCreated === 1 ? "" : "es"} nueva${view.subscriptionsCreated === 1 ? "" : "s"}`
                    : ""}
                  . Los ves en el strip mes a mes de tu foto.
                </p>
                {view.failures.length > 0 && (
                  <div className="mt-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-left">
                    {view.failures.map((f) => (
                      <p
                        key={f.sourceName}
                        className="text-xs leading-relaxed text-foreground"
                      >
                        {f.sourceName}: {f.error}
                      </p>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {activeInstrument && (
                  <Button
                    variant="outline"
                    onClick={() => setView({ step: "instrument" })}
                  >
                    Ver extractos de la cuenta
                  </Button>
                )}
                <Button variant="outline" onClick={reset}>
                  Traer más
                </Button>
                <Button onClick={() => handleOpenChange(false)}>
                  Ver mi foto
                </Button>
              </div>
            </div>
          )}

          {view.step === "error" && (
            <div className="flex flex-col items-center justify-center gap-4 px-8 py-16 text-center">
              <p className="max-w-md text-sm text-destructive">
                {view.message}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={reset}>
                  Volver a empezar
                </Button>
                {!hasUsableLlm() && (
                  <Button
                    onClick={() => {
                      handleOpenChange(false);
                      onOpenSettings("connections");
                    }}
                  >
                    Ir a Ajustes
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        {view.step === "queue" && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => inputRef.current?.click()}
                disabled={savingAll}
              >
                <Plus className="size-4" /> Más archivos
              </Button>
              {errorCount > 0 && !queueRunning && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={retryFailed}
                  disabled={savingAll}
                >
                  Reintentar fallidos
                </Button>
              )}
            </div>
            <Button
              type="button"
              onClick={() => void confirmAllReady()}
              disabled={readyCount === 0 || savingAll}
            >
              {savingAll ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <>
                  Confirmar {readyCount === 1 ? "el listo" : `los ${readyCount} listos`}
                </>
              )}
            </Button>
          </div>
        )}

        {view.step === "review" && reviewJob?.brief && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setView({ step: "queue" })}
              disabled={savingAll}
            >
              Volver a la cola
            </Button>
            <Button
              type="button"
              onClick={() => void confirmOne(reviewJob.id)}
              disabled={
                savingAll ||
                reviewJob.brief.entries.filter((e) => !e.excluded).length === 0
              }
            >
              {savingAll ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                `Confirmar ${reviewJob.brief.periodMonth}`
              )}
            </Button>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          accept=".csv,.tsv,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.heic,.pdf,image/*,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            handleFiles(files);
          }}
        />
      </DialogContent>
    </Dialog>

      {balanceEditor && (
        <DeclaredBalanceDialog
          target={balanceEditor}
          onOpenChange={(next) => {
            if (!next) setBalanceEditor(null);
          }}
          onSave={async (result) => {
            if (balanceEditor.kind === "cash") {
              await updateCashOnHand(result.balanceMinor, result.currency);
              setCashExtraMinor(result.balanceMinor);
              setCashExtraCurrency(
                result.balanceMinor == null ? null : result.currency,
              );
            } else {
              await updateInstrumentDeclaration(balanceEditor.instrumentId, {
                balanceMinor: result.balanceMinor,
                paymentDueDay: result.paymentDueDay,
                statementCloseDay: result.statementCloseDay,
                productLabel: result.productLabel,
                paymentStrategy: result.paymentStrategy,
              });
              const patchInstrument = (inst: Instrument): Instrument =>
                inst.id === balanceEditor.instrumentId
                  ? {
                      ...inst,
                      balanceMinor: result.balanceMinor,
                      balanceUpdatedAt:
                        result.balanceMinor == null
                          ? null
                          : new Date().toISOString(),
                      paymentDueDay:
                        result.paymentDueDay !== undefined
                          ? result.paymentDueDay
                          : inst.paymentDueDay,
                      statementCloseDay:
                        result.statementCloseDay !== undefined
                          ? result.statementCloseDay
                          : inst.statementCloseDay,
                      productLabel:
                        result.productLabel !== undefined
                          ? result.productLabel
                          : inst.productLabel,
                      paymentStrategy:
                        result.paymentStrategy !== undefined
                          ? result.paymentStrategy
                          : inst.paymentStrategy,
                    }
                  : inst;
              let synced: Instrument | null = null;
              setAccounts((prev) =>
                prev.map((acc) => ({
                  ...acc,
                  instruments: acc.instruments.map((inst) => {
                    const next = patchInstrument(inst);
                    if (inst.id === balanceEditor.instrumentId) synced = next;
                    return next;
                  }),
                })),
              );
              setActiveInstrument((prev) =>
                prev && prev.instrument.id === balanceEditor.instrumentId
                  ? {
                      ...prev,
                      instrument: patchInstrument(prev.instrument),
                    }
                  : prev,
              );

              if (balanceEditor.instrumentKind === "credit") {
                const acc = accounts.find((a) =>
                  a.instruments.some(
                    (i) => i.id === balanceEditor.instrumentId,
                  ),
                );
                const inst =
                  synced ??
                  acc?.instruments.find(
                    (i) => i.id === balanceEditor.instrumentId,
                  );
                if (acc && inst) {
                  await syncCreditInstrumentDebt(acc, patchInstrument(inst));
                }
              }
            }
            setBalanceEditor(null);
            onAccountsChanged?.();
          }}
        />
      )}
    </>
  );
}

function monthLabelShort(periodMonth: string): string {
  const [y, m] = periodMonth.split("-").map(Number);
  const d = new Date(y, (m ?? 1) - 1, 1);
  return new Intl.DateTimeFormat("es-CO", {
    month: "short",
    year: "numeric",
  }).format(d);
}

function UniverseStep({
  accounts,
  loading,
  cashExtraMinor,
  cashExtraCurrency,
  onNewAccount,
  onPickInstrument,
  onEditBalance,
  onEditCash,
  onArchiveInstrument,
}: {
  accounts: BankAccountWithInstruments[];
  loading: boolean;
  cashExtraMinor: number | null;
  cashExtraCurrency: Currency | null;
  onNewAccount: () => void;
  onPickInstrument: (instrument: Instrument, accountName: string) => void;
  onEditBalance: (
    instrument: Instrument,
    accountName: string,
    currency: Currency,
  ) => void;
  onEditCash: () => void;
  onArchiveInstrument: (id: string) => Promise<void>;
}) {
  const [previews, setPreviews] = useState<Map<string, InstrumentPreview>>(
    () => new Map(),
  );
  const [previewsReady, setPreviewsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPreviewsReady(false);
    void listInstrumentPreviews()
      .then((map) => {
        if (!cancelled) {
          setPreviews(map);
          setPreviewsReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setPreviewsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [accounts]);

  if (loading && accounts.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <ScrollArea className="h-[min(58vh,560px)]">
      <div className="flex flex-col gap-3 px-6 py-5">
        {accounts.map((account) => {
          const accountName = account.label || account.institution;
          const instPreviews = account.instruments.map(
            (i) => previews.get(i.id) ?? null,
          );
          const totalStatements = instPreviews.reduce(
            (s, p) => s + (p?.statementCount ?? 0),
            0,
          );
          const hasAnyFlow = instPreviews.some(
            (p) => p && (p.entryCount > 0 || p.statementCount > 0),
          );

          return (
            <div
              key={account.id}
              className="rounded-2xl bg-card px-5 py-4 ring-1 ring-border"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-foreground">
                    {accountName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {previewsReady
                      ? totalStatements > 0
                        ? `${totalStatements} extracto${totalStatements === 1 ? "" : "s"}`
                        : "Sin extractos todavía"
                      : "…"}
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-background px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground ring-1 ring-border">
                  {account.currency}
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-2">
                {account.instruments.map((inst) => {
                  const preview = previews.get(inst.id);
                  const empty =
                    !preview ||
                    (preview.statementCount === 0 && preview.entryCount === 0);
                  const declared = inst.balanceMinor;

                  return (
                    <div
                      key={inst.id}
                      className="group flex items-stretch gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => onPickInstrument(inst, accountName)}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-card text-foreground ring-1 ring-border">
                          {instrumentIcon(inst.kind)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-medium text-foreground">
                              {inst.label}
                            </span>
                            {declared != null ? (
                              <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                                {formatMoney(declared, account.currency)}
                              </span>
                            ) : (
                              <span className="shrink-0 text-xs text-warning">
                                {inst.kind === "credit"
                                  ? "sin deuda"
                                  : "sin saldo"}
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                            {!previewsReady
                              ? "Cargando…"
                              : [
                                  inst.kind === "credit" && declared != null
                                    ? "Deuda a la fecha"
                                    : null,
                                  inst.kind === "credit" &&
                                  inst.paymentDueDay != null
                                    ? `pago día ${inst.paymentDueDay}`
                                    : null,
                                  inst.kind === "credit" &&
                                  inst.statementCloseDay != null
                                    ? `corte día ${inst.statementCloseDay}`
                                    : null,
                                  inst.kind === "credit" && inst.productLabel
                                    ? inst.productLabel
                                    : null,
                                  empty
                                    ? inst.kind === "credit"
                                      ? declared == null
                                        ? "Declara la deuda o trae extractos"
                                        : "Trae extractos para ver el flujo"
                                      : "Trae extractos o declara el saldo"
                                    : [
                                        preview!.statementCount > 0
                                          ? `${preview!.statementCount} extracto${preview!.statementCount === 1 ? "" : "s"}`
                                          : null,
                                        preview!.subscriptionCount > 0
                                          ? `${preview!.subscriptionCount} suscrip.`
                                          : null,
                                        preview!.lastPeriodMonth
                                          ? `hasta ${monthLabelShort(preview!.lastPeriodMonth)}`
                                          : null,
                                        `flujo ${formatMoney(preview!.netMinor, account.currency)}`,
                                      ]
                                        .filter(Boolean)
                                        .join(" · "),
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                      <button
                        type="button"
                        aria-label={
                          inst.kind === "credit"
                            ? `Declarar deuda de ${inst.label}`
                            : `Declarar saldo de ${inst.label}`
                        }
                        title={
                          inst.kind === "credit"
                            ? "Declarar deuda"
                            : "Declarar saldo"
                        }
                        onClick={() =>
                          onEditBalance(inst, accountName, account.currency)
                        }
                        className="flex w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                      >
                        <Pencil className="size-3.5 shrink-0" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Quitar ${inst.label}`}
                        title="Quitar (si no la usas)"
                        onClick={() => void onArchiveInstrument(inst.id)}
                        className="flex w-0 items-center justify-center overflow-hidden rounded-xl text-muted-foreground opacity-0 transition-all hover:bg-destructive/10 hover:text-destructive group-hover:w-9 group-hover:opacity-100"
                      >
                        <X className="size-3.5 shrink-0" />
                      </button>
                    </div>
                  );
                })}
                {account.instruments.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Sin instrumentos activos.
                  </p>
                )}
                {!hasAnyFlow &&
                  account.instruments.length > 0 &&
                  previewsReady && (
                    <p className="px-0.5 text-[11px] leading-relaxed text-muted-foreground/80">
                      Declara el saldo o elige Débito/Crédito para traer
                      extractos.
                    </p>
                  )}
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onEditCash}
          className="flex w-full items-center gap-3 rounded-2xl bg-card px-5 py-4 text-left ring-1 ring-border transition-colors hover:ring-primary/40"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-foreground ring-1 ring-border">
            <Banknote className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-foreground">
                Efectivo / sin banco
              </span>
              {cashExtraMinor != null ? (
                <span className="tabular text-sm font-medium text-foreground">
                  {formatMoney(cashExtraMinor, cashExtraCurrency ?? "COP")}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              )}
            </span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              Fuera de cuenta bancaria · toca para declarar
            </span>
          </span>
          <Pencil className="size-3.5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={onNewAccount}
          className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-5 py-5 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          <Plus className="size-4" /> Nueva cuenta
        </button>
      </div>
    </ScrollArea>
  );
}

function InstrumentDetailStep({
  instrument,
  researchStatus,
  researchError,
  onBack,
  onImport,
  onOpenStatement,
  onEditBalance,
  onResearchCard,
  onOpenSettings,
}: {
  instrument: Instrument;
  researchStatus: CardResearchStatus;
  researchError: string | null;
  onBack: () => void;
  onImport: () => void;
  onOpenStatement: (batchId: string) => void;
  onEditBalance: () => void;
  onResearchCard: () => void;
  onOpenSettings: (section?: "connections" | "integrations") => void;
}) {
  const instrumentId = instrument.id;
  const isCredit = instrument.kind === "credit";
  const declaredBalanceMinor = instrument.balanceMinor;
  const researching = researchStatus === "running";
  const researchFailed = researchStatus === "failed";
  // Solo "falta setup" si AÚN no está conectado — si ya guardaron Tavily/LLM,
  // el error viejo no debe bloquear el reintento.
  const missingWebSearch =
    researchFailed && !isConnectionConfigured("tavily");
  const missingLlm = researchFailed && !hasUsableLlm();
  const needsSetup = missingWebSearch || missingLlm;
  const setupSection = missingWebSearch ? "integrations" : "connections";
  const [overview, setOverview] = useState<InstrumentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await getInstrumentOverview(instrumentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [instrumentId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function saveRename(batchId: string) {
    try {
      await renameStatement(batchId, editName);
      setEditingId(null);
      setActionError(null);
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function openFile(relpath: string | null, batchId: string) {
    if (!relpath) {
      setActionError(
        "Este extracto no tiene el archivo original (import anterior a este guardado).",
      );
      return;
    }
    setOpeningId(batchId);
    setActionError(null);
    try {
      await openStatementFile(relpath);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpeningId(null);
    }
  }

  if (loading && !overview) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <p className="text-sm text-destructive">{error ?? "Sin datos"}</p>
        <Button variant="outline" onClick={onBack}>
          Volver
        </Button>
      </div>
    );
  }

  return (
    <ScrollArea className="h-[min(58vh,560px)]">
      <div className="flex flex-col gap-5 px-6 py-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-4" /> Cuentas
          </button>
          <Button type="button" size="sm" onClick={onImport}>
            <Upload className="size-3.5" /> Traer extractos
          </Button>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={onEditBalance}
            className="flex w-full items-center justify-between gap-3 rounded-2xl bg-card px-5 py-4 text-left ring-1 ring-border transition-colors hover:ring-primary/40"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {isCredit ? "Deuda a la fecha" : "Saldo declarado"}
              </p>
              {declaredBalanceMinor != null ? (
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-foreground">
                  {formatMoney(declaredBalanceMinor, overview.currency)}
                </p>
              ) : (
                <p className="mt-1 text-base font-medium text-warning">
                  {isCredit ? "Sin deuda declarada" : "Sin saldo declarado"}
                </p>
              )}
              {isCredit ? (
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
                  Lo que debes hoy en la tarjeta.
                  {instrument.paymentDueDay != null
                    ? ` · Pago día ${instrument.paymentDueDay}`
                    : ""}
                  {instrument.statementCloseDay != null
                    ? ` · Corte día ${instrument.statementCloseDay}`
                    : ""}
                  {" · "}
                  El corte cierra el ciclo; el pago es la fecha límite para no
                  generar interés.
                </p>
              ) : (
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
                  Lo que hay hoy en el banco. Alimenta el runway.
                </p>
              )}
            </div>
            <Pencil className="size-4 shrink-0 text-muted-foreground" />
          </button>
          {isCredit && researchFailed && (
            <button
              type="button"
              title={researchError ?? "Reintentar identificación"}
              aria-label="Reintentar identificación de la tarjeta"
              onClick={(e) => {
                e.stopPropagation();
                onResearchCard();
              }}
              className="absolute right-12 top-4 flex size-8 items-center justify-center rounded-lg text-warning transition-colors hover:bg-warning/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className="size-3.5" aria-hidden />
            </button>
          )}
        </div>

        {isCredit && (
          <div className="rounded-2xl bg-card px-5 py-4 ring-1 ring-border">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Ficha de la tarjeta
                </p>
                {researching ? (
                  <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    Buscando tasas y beneficios…
                  </p>
                ) : instrument.productLabel ? (
                  <p className="mt-1 text-sm font-medium text-foreground">
                    {instrument.productLabel}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Aún no sabemos cuál es (Visa Clásica, Amex Gold…).
                  </p>
                )}
                {instrument.productContext && !researching ? (
                  <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                    {instrument.productContext}
                  </p>
                ) : researchFailed && researchError ? (
                  <p className="mt-1 text-[11px] text-warning">{researchError}</p>
                ) : !researching && !instrument.productContext ? (
                  <p className="mt-1 text-[11px] text-muted-foreground/80">
                    Identificar busca en internet (Tavily) y guarda la ficha
                    aquí — sin abrir el chat.
                  </p>
                ) : null}
                {needsSetup && (
                  <button
                    type="button"
                    onClick={() => onOpenSettings(setupSection)}
                    className="mt-2 text-[11px] text-primary underline underline-offset-2 hover:text-foreground"
                  >
                    {missingWebSearch
                      ? "Conectar Tavily en Ajustes"
                      : "Conectar modelo en Ajustes"}
                  </button>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 gap-1.5"
                disabled={researching}
                onClick={() => onResearchCard()}
              >
                {researching ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : researchFailed ? (
                  <RefreshCw className="size-3.5" aria-hidden />
                ) : null}
                {researching
                  ? "Buscando…"
                  : researchFailed
                    ? "Reintentar"
                    : instrument.productContext
                      ? "Actualizar"
                      : "Identificar"}
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-card px-5 py-4 ring-1 ring-border">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Flujo en esta cuenta
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(overview.netMinor, overview.currency)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Entra {formatMoney(overview.incomeMinor, overview.currency)} · Sale{" "}
            {formatMoney(overview.expenseMinor, overview.currency)}
            {overview.statementCount > 0
              ? ` · ${overview.statementCount} extracto${overview.statementCount === 1 ? "" : "s"}`
              : ""}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground/80">
            No es {isCredit ? "la deuda" : "el saldo"} del banco: es entra menos
            sale de lo que ya importaste.
          </p>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">
            Suscripciones vistas
          </p>
          {overview.subscriptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Aún no hay cargos recurrentes identificados en esta cuenta.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {overview.subscriptions.map((s) => (
                <li
                  key={s.label}
                  className="flex items-baseline justify-between gap-3 rounded-xl bg-card/60 px-3.5 py-2.5 ring-1 ring-border/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {s.label}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      en {s.monthsSeen} mes{s.monthsSeen === 1 ? "" : "es"}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-foreground">
                    {formatMoney(s.amountMinor, s.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">
            Extractos guardados
          </p>
          {actionError && (
            <p className="mb-2 text-xs text-destructive">{actionError}</p>
          )}
          {overview.statements.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-5 py-8 text-center">
              <p className="text-sm text-muted-foreground">
                Todavía no hay extractos en esta cuenta.
              </p>
              <Button
                type="button"
                className="mt-3"
                size="sm"
                onClick={onImport}
              >
                Traer el primero
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {overview.statements.map((st) => (
                <li
                  key={st.id}
                  className="rounded-2xl bg-card px-4 py-3 ring-1 ring-border"
                >
                  {editingId === st.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void saveRename(st.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary/40"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void saveRename(st.id)}
                      >
                        Guardar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenStatement(st.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate font-medium text-foreground">
                            {st.displayName}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {st.periodMonth}
                            {st.sourceName ? ` · ${st.sourceName}` : ""}
                            {st.entryCount > 0
                              ? ` · ${st.entryCount} mov.`
                              : ""}
                          </p>
                          {st.headline && (
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              {st.headline}
                            </p>
                          )}
                        </button>
                        <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(st.id);
                            setEditName(st.displayName);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                        >
                          <Pencil className="size-3" /> Renombrar
                        </button>
                        <button
                          type="button"
                          disabled={!st.hasFile || openingId === st.id}
                          onClick={() =>
                            void openFile(st.storedRelpath, st.id)
                          }
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-40"
                        >
                          {openingId === st.id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Fingerprint className="size-3" />
                          )}
                          {st.hasFile ? "Abrir archivo" : "Sin archivo"}
                        </button>
                        {(st.incomeTotalMinor != null ||
                          st.expenseTotalMinor != null) && (
                          <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
                            +
                            {formatMoney(
                              st.incomeTotalMinor ?? 0,
                              st.currency,
                            )}{" "}
                            / −
                            {formatMoney(
                              st.expenseTotalMinor ?? 0,
                              st.currency,
                            )}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}

function StatementDetailStep({
  batchId,
  onBack,
}: {
  batchId: string;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<StatementDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void getStatementDetail(batchId)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(d ? null : "No encontré ese extracto.");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [batchId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <p className="text-sm text-destructive">{error ?? "Sin datos"}</p>
        <Button variant="outline" onClick={onBack}>
          Volver
        </Button>
      </div>
    );
  }

  const { statement, brief, entries } = detail;
  const subs = entries.filter((e) => e.isSubscription);

  return (
    <ScrollArea className="h-[min(58vh,560px)]">
      <div className="flex flex-col gap-5 px-6 py-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-4" /> Volver a la cuenta
        </button>

        <div>
          <p className="font-display text-lg font-semibold text-foreground">
            {statement.displayName}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {statement.periodMonth}
            {statement.sourceName ? ` · original: ${statement.sourceName}` : ""}
          </p>
          {brief?.headline && (
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {brief.headline}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-3 text-sm tabular-nums">
            <span className="text-foreground">
              Entra{" "}
              {formatMoney(
                statement.incomeTotalMinor ??
                  entries
                    .filter((e) => e.direction === "in")
                    .reduce((s, e) => s + e.amountMinor, 0),
                statement.currency,
              )}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="text-foreground">
              Sale{" "}
              {formatMoney(
                statement.expenseTotalMinor ??
                  entries
                    .filter((e) => e.direction === "out")
                    .reduce((s, e) => s + e.amountMinor, 0),
                statement.currency,
              )}
            </span>
          </div>
          {statement.hasFile && (
            <div className="mt-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={opening}
                onClick={() => {
                  if (!statement.storedRelpath) return;
                  setOpening(true);
                  setActionError(null);
                  void openStatementFile(statement.storedRelpath)
                    .catch((err) =>
                      setActionError(
                        err instanceof Error ? err.message : String(err),
                      ),
                    )
                    .finally(() => setOpening(false));
                }}
              >
                {opening ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Fingerprint className="size-3.5" />
                )}
                Abrir documento
              </Button>
              {actionError && (
                <p className="mt-1.5 text-xs text-destructive">{actionError}</p>
              )}
            </div>
          )}
        </div>

        {subs.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">
              Suscripciones en este extracto
            </p>
            <ul className="flex flex-col gap-1.5">
              {subs.map((e) => (
                <li
                  key={e.id}
                  className="flex justify-between gap-3 rounded-xl bg-card/60 px-3.5 py-2 text-sm ring-1 ring-border/60"
                >
                  <span className="truncate text-foreground">{e.label}</span>
                  <span className="shrink-0 tabular-nums">
                    {formatMoney(e.amountMinor, e.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">
            Movimientos ({entries.length})
          </p>
          {entries.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sin movimientos.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {entries.map((e) => (
                <li
                  key={e.id}
                  className="flex items-baseline justify-between gap-3 border-b border-border/40 py-2 last:border-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{e.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {e.bookedAt.slice(0, 10)} · {e.categoryLabel}
                      {e.isSubscription ? " · suscripción" : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-sm tabular-nums ${
                      e.direction === "in"
                        ? "text-primary"
                        : "text-foreground"
                    }`}
                  >
                    {e.direction === "in" ? "+" : "−"}
                    {formatMoney(e.amountMinor, e.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}

function NewAccountStep({
  hasAccounts,
  onBack,
  onCreate,
}: {
  hasAccounts: boolean;
  onBack: () => void;
  onCreate: (institution: string, currency: Currency) => Promise<void>;
}) {
  const [institution, setInstitution] = useState("");
  const [currency, setCurrency] = useState<Currency>("COP");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!institution.trim() || saving) return;
    setSaving(true);
    try {
      await onCreate(institution.trim(), currency);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 px-6 py-6">
      <div>
        <p className="mb-2 text-sm font-medium text-foreground">¿Qué banco?</p>
        <div className="flex flex-wrap gap-2">
          {INSTITUTION_SUGGESTIONS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setInstitution(name)}
              className={`rounded-xl border px-3 py-2 text-sm transition-colors ${
                institution === name
                  ? "border-primary/40 bg-primary/5 font-medium text-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-card"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={institution}
          onChange={(e) => setInstitution(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
          placeholder="U otro banco…"
          className="mt-3 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/40"
        />
      </div>

      <div>
        <p className="mb-2 text-sm font-medium text-foreground">Moneda</p>
        <div className="flex gap-2">
          {CURRENCIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCurrency(c)}
              className={`rounded-xl border px-4 py-2 text-sm transition-colors ${
                currency === c
                  ? "border-primary/40 bg-primary/5 font-medium text-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-card"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Creamos Débito y Crédito automáticamente; si no usas una, la quitas
        desde la lista.
      </p>

      <div className="flex items-center justify-between gap-3">
        {hasAccounts ? (
          <Button type="button" variant="ghost" onClick={onBack}>
            Volver
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="button"
          onClick={() => void submit()}
          disabled={!institution.trim() || saving}
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            "Crear cuenta"
          )}
        </Button>
      </div>
    </div>
  );
}

function DropZone({
  dragOver,
  setDragOver,
  onPick,
  onFiles,
  onBack,
}: {
  dragOver: boolean;
  setDragOver: (v: boolean) => void;
  onPick: () => void;
  onFiles: (files: File[]) => void;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 px-6 py-6">
      <button
        type="button"
        onClick={onPick}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onFiles([...(e.dataTransfer.files ?? [])]);
        }}
        className={`group flex w-full cursor-pointer flex-col items-center gap-5 rounded-2xl border border-dashed px-6 py-14 transition-colors ${
          dragOver
            ? "border-primary bg-primary/5"
            : "border-border bg-card/40 hover:border-primary/40 hover:bg-card/70"
        }`}
      >
        <div className="flex size-14 items-center justify-center rounded-2xl bg-background shadow-[0_1px_0_rgba(28,27,25,0.06)] ring-1 ring-border">
          <Upload className="size-6 text-primary transition-transform group-hover:-translate-y-0.5" />
        </div>
        <div className="text-center">
          <p className="text-base font-medium text-foreground">
            Suelta los extractos aquí
          </p>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Puedes traer hasta 24 meses de una vez. Los leo uno por uno y te
            muestro un brief por mes antes de guardar nada.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <FileSpreadsheet className="size-3.5" /> Excel / CSV
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon className="size-3.5" /> Pantallazo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Receipt className="size-3.5" /> Factura / PDF
          </span>
        </div>
      </button>
      <div>
        <Button type="button" variant="ghost" onClick={onBack}>
          Volver a la cuenta
        </Button>
      </div>
    </div>
  );
}

function jobStatusBadge(job: ImportJob) {
  switch (job.status) {
    case "pending":
      return (
        <span className="text-xs text-muted-foreground">en cola</span>
      );
    case "analyzing":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-primary">
          <Loader2 className="size-3 animate-spin" /> leyendo…
        </span>
      );
    case "ready":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
          <Check className="size-3" /> listo
        </span>
      );
    case "confirmed":
      return (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Check className="size-3" /> guardado
        </span>
      );
    case "duplicate":
      return (
        <span className="inline-flex items-center gap-1 text-xs text-warning">
          <AlertTriangle className="size-3" /> repetido
        </span>
      );
    case "error":
      return (
        <span className="inline-flex items-center gap-1 text-xs text-destructive">
          <AlertTriangle className="size-3" /> error
        </span>
      );
  }
}

function QueueStep({
  jobs,
  running,
  proposals,
  currency,
  onPatchProposal,
  onRemoveProposal,
  onAddProposal,
  onOpenBrief,
}: {
  jobs: ImportJob[];
  running: boolean;
  proposals: SubProposal[];
  currency: Currency;
  onPatchProposal: (key: string, patch: Partial<SubProposal>) => void;
  onRemoveProposal: (key: string) => void;
  onAddProposal: (
    label: string,
    amountMinor: number,
    cycle: SubscriptionCycle,
  ) => void;
  onOpenBrief: (jobId: string) => void;
}) {
  const processed = jobs.filter(
    (j) => j.status !== "pending" && j.status !== "analyzing",
  ).length;
  const pct = jobs.length > 0 ? Math.round((processed / jobs.length) * 100) : 0;

  return (
    <ScrollArea className="h-[min(58vh,560px)]">
      <div className="flex flex-col gap-5 px-6 py-5">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <p className="text-sm font-medium text-foreground">
              {running
                ? `Leyendo extractos… ${processed}/${jobs.length}`
                : `${processed}/${jobs.length} procesados`}
            </p>
          </div>
          <Progress value={pct} className="h-1.5" />
        </div>

        <ul className="flex flex-col gap-1.5">
          {jobs.map((job) => {
            const clickable = job.status === "ready" && job.brief;
            const net = job.brief
              ? job.brief.incomeTotalMinor - job.brief.expenseTotalMinor
              : null;
            return (
              <li key={job.id}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onOpenBrief(job.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                    clickable
                      ? "border-border bg-background hover:border-primary/40 hover:bg-primary/5"
                      : "cursor-default border-transparent bg-card/50"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-medium text-foreground">
                        {job.brief?.periodMonth ?? job.fileName}
                      </span>
                      {net != null && job.brief && (
                        <span
                          className={`tabular shrink-0 text-xs ${
                            net < 0 ? "text-destructive" : "text-primary"
                          }`}
                        >
                          {net >= 0 ? "+" : ""}
                          {formatMoney(net, job.brief.currency)}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {job.brief ? job.fileName : ""}
                      {job.error ? job.error : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {jobStatusBadge(job)}
                    {clickable && (
                      <ChevronRight className="size-3.5 text-muted-foreground" />
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>

        <SubscriptionsEditor
          proposals={proposals}
          currency={currency}
          onPatch={onPatchProposal}
          onRemove={onRemoveProposal}
          onAdd={onAddProposal}
        />
      </div>
    </ScrollArea>
  );
}

function formatSubAmountInput(amountMinor: number, currency: Currency): string {
  if (currency === "COP") return amountMinor.toLocaleString("es-CO");
  return (amountMinor / 100).toLocaleString("es-CO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function SubscriptionsEditor({
  proposals,
  currency,
  onPatch,
  onRemove,
  onAdd,
}: {
  proposals: SubProposal[];
  currency: Currency;
  onPatch: (key: string, patch: Partial<SubProposal>) => void;
  onRemove: (key: string) => void;
  onAdd: (
    label: string,
    amountMinor: number,
    cycle: SubscriptionCycle,
  ) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newCycle, setNewCycle] = useState<SubscriptionCycle>("monthly");

  function submitNew() {
    const amount = parseAmountToMinor(newAmount, currency);
    if (!newLabel.trim() || amount == null || amount <= 0) return;
    onAdd(newLabel.trim(), amount, newCycle);
    setNewLabel("");
    setNewAmount("");
    setNewCycle("monthly");
    setAdding(false);
  }

  if (proposals.length === 0 && !adding) {
    return (
      <section>
        <p className="mb-1 text-sm font-medium text-foreground">
          Suscripciones del lote
        </p>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
        >
          <Plus className="size-3.5" /> Agregar una suscripción
        </button>
      </section>
    );
  }

  return (
    <section>
      <p className="mb-1 text-sm font-medium text-foreground">
        Suscripciones del lote
      </p>
      <p className="mb-3 text-xs text-muted-foreground">
        Ajusta nombre, monto o ciclo (p. ej. cobros anuales), quita las que no
        van o agrega la que falte. Se suman a tus fijos al confirmar.
      </p>
      <ul className="flex flex-col gap-2">
        {proposals.map((s) => {
          const checked = s.selected || s.alreadyTracked;
          return (
            <li
              key={s.key}
              className={`rounded-xl border px-3 py-2.5 transition-colors ${
                s.alreadyTracked
                  ? "border-border bg-muted/40 opacity-70"
                  : checked
                    ? "border-primary/40 bg-primary/5"
                    : "border-border bg-background"
              }`}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={checked ? "No sumar a fijos" : "Sumar a fijos"}
                  disabled={s.alreadyTracked}
                  onClick={() => onPatch(s.key, { selected: !s.selected })}
                  className={`flex size-4 shrink-0 items-center justify-center rounded border ${
                    checked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border"
                  }`}
                >
                  {checked && <Check className="size-3" />}
                </button>
                <input
                  type="text"
                  value={s.label}
                  disabled={s.alreadyTracked}
                  onChange={(e) => onPatch(s.key, { label: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none disabled:cursor-default"
                />
                {s.alreadyTracked ? (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    ya en fijos
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {s.monthsSeen === 0
                      ? "agregada"
                      : `${s.monthsSeen} ${s.monthsSeen === 1 ? "mes" : "meses"}`}
                  </span>
                )}
                {!s.alreadyTracked && (
                  <button
                    type="button"
                    aria-label={`Quitar ${s.label}`}
                    onClick={() => onRemove(s.key)}
                    className="shrink-0 text-muted-foreground/60 hover:text-destructive"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              {!s.alreadyTracked && (
                <div className="mt-2 flex items-center gap-2 pl-6">
                  <span className="text-xs text-muted-foreground">{currency}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formatSubAmountInput(s.amountMinor, currency)}
                    onChange={(e) => {
                      const n = parseAmountToMinor(e.target.value, currency);
                      if (n != null) {
                        onPatch(s.key, { amountMinor: n });
                      }
                    }}
                    className="tabular w-28 rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground outline-none focus:border-primary/40"
                  />
                  <div className="flex gap-1">
                    {(["monthly", "yearly"] as const).map((cycle) => (
                      <button
                        key={cycle}
                        type="button"
                        onClick={() => onPatch(s.key, { cycle })}
                        className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                          s.cycle === cycle
                            ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                            : "border-border text-muted-foreground hover:bg-card"
                        }`}
                      >
                        cada {CYCLE_LABELS[cycle]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {adding ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5">
          <input
            type="text"
            autoFocus
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitNew();
            }}
            placeholder="Nombre (Spotify, gym…)"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <span className="text-xs text-muted-foreground">{currency}</span>
          <input
            type="text"
            inputMode="decimal"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitNew();
            }}
            placeholder={currency === "COP" ? "24900" : "249.00"}
            className="tabular w-24 rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground outline-none focus:border-primary/40"
          />
          <div className="flex gap-1">
            {(["monthly", "yearly"] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setNewCycle(cycle)}
                className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                  newCycle === cycle
                    ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                    : "border-border text-muted-foreground hover:bg-card"
                }`}
              >
                cada {CYCLE_LABELS[cycle]}
              </button>
            ))}
          </div>
          <Button type="button" size="sm" onClick={submitNew}>
            Agregar
          </Button>
          <button
            type="button"
            aria-label="Cancelar"
            onClick={() => setAdding(false)}
            className="text-muted-foreground/60 hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
        >
          <Plus className="size-3.5" /> Agregar otra suscripción
        </button>
      )}
    </section>
  );
}

function ReviewBrief({
  brief,
  subKeys,
  onToggleSub,
  onPatchEntry,
}: {
  brief: ImportBrief;
  subKeys: Set<string>;
  onToggleSub: (key: string) => void;
  onPatchEntry: (id: string, patch: Partial<ProposedEntry>) => void;
}) {
  const net = brief.incomeTotalMinor - brief.expenseTotalMinor;
  const activeCount = brief.entries.filter((e) => !e.excluded).length;

  return (
    <ScrollArea className="h-[min(58vh,560px)]">
      <div className="flex flex-col gap-6 px-6 py-5">
        {/* Mini brief hero */}
        <div className="rounded-2xl bg-card px-5 py-4 ring-1 ring-border">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {brief.periodMonth}
            {brief.bankHint ? ` · ${brief.bankHint}` : ""}
          </p>
          <p className="mt-2 font-display text-lg font-semibold leading-snug text-foreground">
            {brief.headline}
          </p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {brief.bullets.map((b) => (
              <li
                key={b}
                className="text-sm leading-relaxed text-muted-foreground"
              >
                {b}
              </li>
            ))}
          </ul>
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4">
            <Stat
              label="Entró"
              value={formatMoney(brief.incomeTotalMinor, brief.currency)}
            />
            <Stat
              label="Salió"
              value={formatMoney(brief.expenseTotalMinor, brief.currency)}
            />
            <Stat
              label="Neto"
              value={formatMoney(net, brief.currency)}
              tone={net < 0 ? "bad" : "ok"}
            />
          </div>
        </div>

        {brief.warnings.length > 0 && (
          <div className="rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
            {brief.warnings.map((w) => (
              <p key={w} className="text-xs leading-relaxed text-foreground">
                {w}
              </p>
            ))}
          </div>
        )}

        {brief.byCategory.length > 0 && (
          <section>
            <p className="mb-2 text-sm font-medium text-foreground">
              Por categoría
            </p>
            <ul className="flex flex-col gap-1.5">
              {brief.byCategory.slice(0, 8).map((c) => (
                <li
                  key={`${c.direction}-${c.category}`}
                  className="flex items-baseline justify-between gap-3 text-sm"
                >
                  <span className="text-muted-foreground">
                    {categoryLabel(c.category)}
                    <span className="ml-1.5 text-[11px] opacity-70">
                      {c.direction === "in" ? "entra" : "sale"}
                    </span>
                  </span>
                  <span className="tabular text-foreground">
                    {formatMoney(c.amountMinor, brief.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {brief.subscriptionsDetected.length > 0 && (
          <section>
            <p className="mb-1 text-sm font-medium text-foreground">
              Suscripciones detectadas
            </p>
            <p className="mb-3 text-xs text-muted-foreground">
              Si confirmas, las sumamos a tus fijos (puedes desmarcar).
            </p>
            <ul className="flex flex-col gap-2">
              {brief.subscriptionsDetected.map((s) => {
                const key = s.merchantKey ?? s.label.toLowerCase();
                const checked = subKeys.has(key);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!s.alreadyTracked) onToggleSub(key);
                      }}
                      disabled={s.alreadyTracked}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                        s.alreadyTracked
                          ? "cursor-default border-border bg-muted/40 opacity-70"
                          : checked
                            ? "border-primary/40 bg-primary/5"
                            : "border-border bg-background hover:bg-card"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`flex size-4 items-center justify-center rounded border ${
                            checked || s.alreadyTracked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border"
                          }`}
                        >
                          {(checked || s.alreadyTracked) && (
                            <Check className="size-3" />
                          )}
                        </span>
                        <span className="font-medium text-foreground">
                          {s.label}
                        </span>
                        {s.alreadyTracked && (
                          <span className="text-[11px] text-muted-foreground">
                            ya en fijos
                          </span>
                        )}
                      </span>
                      <span className="tabular text-muted-foreground">
                        {formatMoney(s.amountMinor, brief.currency)}/mes
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <p className="text-sm font-medium text-foreground">
              Movimientos ({activeCount})
            </p>
            <p className="text-xs text-muted-foreground">
              Cambia la categoría o desmarca lo que no quieras
            </p>
          </div>
          <ul className="flex flex-col gap-1">
            {brief.entries.map((e) => (
              <li
                key={e.localId}
                className={`flex items-start gap-2 rounded-lg px-2 py-2 text-sm ${
                  e.excluded ? "opacity-40" : ""
                }`}
              >
                <button
                  type="button"
                  aria-label={e.excluded ? "Incluir" : "Excluir"}
                  className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-border"
                  onClick={() =>
                    onPatchEntry(e.localId, { excluded: !e.excluded })
                  }
                >
                  {!e.excluded && <Check className="size-3 text-primary" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium text-foreground">
                      {e.label}
                    </span>
                    <span
                      className={`tabular shrink-0 ${
                        e.direction === "in"
                          ? "text-primary"
                          : "text-foreground"
                      }`}
                    >
                      {e.direction === "in" ? "+" : "−"}
                      {formatMoney(e.amountMinor, e.currency)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>{e.bookedAt}</span>
                    <span aria-hidden>·</span>
                    <select
                      value={e.category}
                      aria-label={`Categoría de ${e.label}`}
                      disabled={e.excluded}
                      onChange={(ev) => {
                        const category = ev.target.value;
                        const direction = isIncomeCategory(category as never)
                          ? ("in" as const)
                          : ("out" as const);
                        onPatchEntry(e.localId, {
                          category,
                          direction,
                          isSubscription: category === "subscriptions",
                        });
                      }}
                      className="max-w-[11rem] cursor-pointer rounded-md border border-transparent bg-transparent py-0.5 pr-1 text-[11px] text-muted-foreground outline-none hover:border-border hover:bg-background focus:border-primary/40 focus:bg-background disabled:cursor-default"
                    >
                      {ENTRY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {categoryLabel(cat)}
                        </option>
                      ))}
                    </select>
                    {e.isSubscription && <span>· suscripción</span>}
                  </div>
                </div>
                <button
                  type="button"
                  className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label="Excluir"
                  onClick={() => onPatchEntry(e.localId, { excluded: true })}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ScrollArea>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "ok" | "bad";
}) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p
        className={`tabular mt-0.5 text-sm font-medium ${
          tone === "bad"
            ? "text-destructive"
            : tone === "ok"
              ? "text-primary"
              : "text-foreground"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function minorToInput(minor: number, currency: Currency): string {
  if (currency === "COP") {
    return new Intl.NumberFormat("es-CO").format(minor);
  }
  return (minor / 100).toLocaleString("es-CO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function DeclaredBalanceDialog({
  target,
  onOpenChange,
  onSave,
}: {
  target: BalanceEditorTarget;
  onOpenChange: (open: boolean) => void;
  onSave: (result: {
    balanceMinor: number | null;
    currency: Currency;
    paymentDueDay?: number | null;
    statementCloseDay?: number | null;
    productLabel?: string | null;
    paymentStrategy?: PaymentStrategy | null;
  }) => Promise<void>;
}) {
  const isCredit =
    target.kind === "instrument" && target.instrumentKind === "credit";
  const title =
    target.kind === "cash" ? "Efectivo / sin banco" : target.title;
  const currencyEditable = target.kind === "cash";
  const [currency, setCurrency] = useState<Currency>(target.currency);
  const [amountRaw, setAmountRaw] = useState(
    target.balanceMinor != null
      ? minorToInput(target.balanceMinor, target.currency)
      : "",
  );
  const [paymentDueRaw, setPaymentDueRaw] = useState(
    target.kind === "instrument" && target.paymentDueDay != null
      ? String(target.paymentDueDay)
      : "",
  );
  const [closeDayRaw, setCloseDayRaw] = useState(
    target.kind === "instrument" && target.statementCloseDay != null
      ? String(target.statementCloseDay)
      : "",
  );
  const [productLabel, setProductLabel] = useState(
    target.kind === "instrument" ? (target.productLabel ?? "") : "",
  );
  const [strategy, setStrategy] = useState<PaymentStrategy | null>(
    target.kind === "instrument" ? target.paymentStrategy : null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function parseDay(raw: string): number | null | undefined {
    const t = raw.trim();
    if (!t) return null;
    const d = Number(t);
    if (!Number.isInteger(d) || d < 1 || d > 31) return undefined;
    return d;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = amountRaw.trim();
    if (!trimmed) {
      setError(
        isCredit ? "¿Cuánto debes hoy?" : "Escribe cuánto hay hoy.",
      );
      return;
    }
    const balanceMinor = parseAmountToMinor(trimmed, currency);
    if (balanceMinor == null || balanceMinor < 0) {
      setError(
        currency === "COP"
          ? "Ese monto no me cuadró. Prueba algo como 2.500.000"
          : "Ese monto no me cuadró. Prueba algo como 81,37",
      );
      return;
    }

    let paymentDueDay: number | null | undefined;
    let statementCloseDay: number | null | undefined;
    if (isCredit) {
      paymentDueDay = parseDay(paymentDueRaw);
      if (paymentDueDay === undefined) {
        setError("El día de pago debe ser entre 1 y 31 (o vacío).");
        return;
      }
      statementCloseDay = parseDay(closeDayRaw);
      if (statementCloseDay === undefined) {
        setError("El día de corte debe ser entre 1 y 31 (o vacío).");
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        balanceMinor,
        currency,
        paymentDueDay,
        statementCloseDay,
        productLabel: isCredit
          ? productLabel.trim() || null
          : undefined,
        paymentStrategy: isCredit ? strategy : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => void submit(e)}>
          <DialogHeader>
            <DialogTitle>
              {isCredit ? `Deuda a la fecha · ${title}` : `Saldo de ${title}`}
            </DialogTitle>
            <DialogDescription>
              {isCredit
                ? "Lo que debes hoy en la tarjeta. El corte y el pago no son lo mismo."
                : "Declara cuánto hay hoy. No hace falta un extracto."}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 flex flex-col gap-4">
            {currencyEditable && (
              <div className="flex flex-col gap-2">
                <Label>Moneda</Label>
                <div className="flex gap-2">
                  {CURRENCIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCurrency(c)}
                      className={`rounded-xl border px-3 py-1.5 text-sm transition-colors ${
                        currency === c
                          ? "border-primary/40 bg-primary/5 font-medium text-foreground"
                          : "border-border bg-background text-muted-foreground hover:bg-card"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="declared-balance">
                {isCredit
                  ? `Deuda a la fecha (${currency})`
                  : `Monto${!currencyEditable ? ` (${currency})` : ""}`}
              </Label>
              <Input
                id="declared-balance"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value)}
                placeholder={currency === "COP" ? "2.500.000" : "81,37"}
                autoFocus
                inputMode="decimal"
              />
            </div>

            {isCredit && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="payment-due">Próximo pago</Label>
                    <Input
                      id="payment-due"
                      value={paymentDueRaw}
                      onChange={(e) => setPaymentDueRaw(e.target.value)}
                      placeholder="Día 1–31"
                      inputMode="numeric"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Fecha límite para no generar interés
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="close-day">Fecha de corte</Label>
                    <Input
                      id="close-day"
                      value={closeDayRaw}
                      onChange={(e) => setCloseDayRaw(e.target.value)}
                      placeholder="Día 1–31"
                      inputMode="numeric"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Cierra el ciclo del extracto
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <Label>¿Cómo la pagas cada mes?</Label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["minimum", "Cuota mínima"],
                        ["full", "La dejo en 0"],
                        ["agent", "Que el agente sugiera"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setStrategy((prev) => (prev === value ? null : value))
                        }
                        className={`rounded-xl border px-2 py-2 text-xs transition-colors ${
                          strategy === value
                            ? "border-primary/40 bg-primary/5 font-medium text-foreground"
                            : "border-border bg-background text-muted-foreground hover:bg-card"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Con esto el agente sabe si contar cuota, saldo total o
                    proponerte un monto.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="product-label">
                    ¿Cuál tarjeta? (opcional)
                  </Label>
                  <Input
                    id="product-label"
                    value={productLabel}
                    onChange={(e) => setProductLabel(e.target.value)}
                    placeholder="Visa Clásica, Amex Gold…"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Con el nombre, el agente puede buscar tasas y beneficios.
                  </p>
                </div>
              </>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>

          <DialogFooter className="mt-6 gap-2 sm:gap-2">
            {target.balanceMinor != null && (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                className="mr-auto text-muted-foreground"
                onClick={() => {
                  void (async () => {
                    setSaving(true);
                    try {
                      await onSave({
                        balanceMinor: null,
                        currency,
                        paymentDueDay: isCredit ? null : undefined,
                        statementCloseDay: isCredit ? null : undefined,
                      });
                    } finally {
                      setSaving(false);
                    }
                  })();
                }}
              >
                {isCredit ? "Borrar deuda" : "Borrar saldo"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
