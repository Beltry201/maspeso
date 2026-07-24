import { useState } from "react";
import {
  Check,
  Pencil,
  Plus,
  Trash2,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  archiveDebt,
  createDebt,
  createSubscription,
  currentPeriodMonth,
  deactivateSubscription,
  updateDebt,
  updateSubscription,
} from "@/lib/ledger";
import { track } from "@/lib/analytics";
import { formatMoney, monthlyFromCycle } from "@/lib/money";
import { parseAmountToMinor } from "@/lib/parse-amount";
import type {
  Currency,
  Debt,
  DebtKind,
  Subscription,
  SubscriptionCycle,
} from "@/lib/types";

const DEBT_KIND_LABEL: Record<DebtKind, string> = {
  credit_card: "Tarjeta",
  student: "Educación",
  consumer: "Consumo",
  other: "Otra",
};

const CYCLE_LABEL = {
  weekly: "Semanal",
  monthly: "Mensual",
  yearly: "Anual",
} as const;

const CURRENCIES: Currency[] = ["COP", "USD", "MXN"];
const DEBT_KINDS: DebtKind[] = [
  "credit_card",
  "consumer",
  "student",
  "other",
];
const CYCLES: SubscriptionCycle[] = ["monthly", "yearly", "weekly"];

type Props = {
  debts: Debt[];
  subscriptions: Subscription[];
  onMarkSatisfied: (
    kind: "debt" | "subscription",
    id: string,
  ) => Promise<void>;
  onClearSatisfied: (
    kind: "debt" | "subscription",
    id: string,
  ) => Promise<void>;
  onChanged: () => void;
  onTalk: () => void;
};

type Editor =
  | { kind: "debt"; mode: "create" }
  | { kind: "debt"; mode: "edit"; debt: Debt }
  | { kind: "subscription"; mode: "create" }
  | { kind: "subscription"; mode: "edit"; subscription: Subscription }
  | null;

type ConfirmDelete =
  | { kind: "debt"; id: string; label: string }
  | { kind: "subscription"; id: string; label: string }
  | null;

function isSatisfiedThisMonth(month: string | null): boolean {
  return month === currentPeriodMonth();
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

/** Job: ver y gestionar deudas y suscripciones/servicios. */
export function ObligacionesView({
  debts,
  subscriptions,
  onMarkSatisfied,
  onClearSatisfied,
  onChanged,
  onTalk,
}: Props) {
  const [editor, setEditor] = useState<Editor>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDelete>(null);
  const empty = debts.length === 0 && subscriptions.length === 0;

  // Las tarjetas se comportan distinto: deuda a la fecha + corte/pago, no cuota fija.
  const cards = debts.filter(
    (d) => d.kind === "credit_card" || d.instrumentId != null,
  );
  const loans = debts.filter((d) => !cards.includes(d));

  return (
    <section className="flex flex-col gap-10 py-2">
      {empty && (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium text-foreground">
            Aún no hay obligaciones
          </p>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
            Agrega una deuda o un servicio fijo, o dile al agente lo mínimo.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              className="gap-2"
              onClick={() => setEditor({ kind: "debt", mode: "create" })}
            >
              <Plus className="size-4" aria-hidden />
              Agregar deuda
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="gap-2"
              onClick={() =>
                setEditor({ kind: "subscription", mode: "create" })
              }
            >
              <Plus className="size-4" aria-hidden />
              Agregar servicio
            </Button>
            <Button size="lg" variant="ghost" onClick={onTalk}>
              Contarle al agente
            </Button>
          </div>
        </div>
      )}

      {!empty && (
        <>
          {cards.length > 0 && (
            <div>
              <div className="mb-4">
                <p className="text-sm font-medium text-foreground">
                  Tarjetas de crédito
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Deuda a la fecha — se mueve con el corte, no es cuota fija
                </p>
              </div>
              <ul className="flex flex-col gap-2">
                {cards.map((d) => (
                  <DebtRow
                    key={d.id}
                    debt={d}
                    isCard
                    onMark={() => onMarkSatisfied("debt", d.id)}
                    onClear={() => onClearSatisfied("debt", d.id)}
                    onEdit={() =>
                      setEditor({ kind: "debt", mode: "edit", debt: d })
                    }
                    onDelete={() =>
                      setConfirmDelete({
                        kind: "debt",
                        id: d.id,
                        label: d.label,
                      })
                    }
                  />
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">Deudas</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Préstamos y créditos con cuota
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setEditor({ kind: "debt", mode: "create" })}
              >
                <Plus className="size-3.5" aria-hidden />
                Agregar
              </Button>
            </div>
            {loans.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin deudas activas.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {loans.map((d) => (
                  <DebtRow
                    key={d.id}
                    debt={d}
                    isCard={false}
                    onMark={() => onMarkSatisfied("debt", d.id)}
                    onClear={() => onClearSatisfied("debt", d.id)}
                    onEdit={() =>
                      setEditor({ kind: "debt", mode: "edit", debt: d })
                    }
                    onDelete={() =>
                      setConfirmDelete({
                        kind: "debt",
                        id: d.id,
                        label: d.label,
                      })
                    }
                  />
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Suscripciones y servicios
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Fijos recurrentes (streaming, arriendo, gym…)
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() =>
                  setEditor({ kind: "subscription", mode: "create" })
                }
              >
                <Plus className="size-3.5" aria-hidden />
                Agregar
              </Button>
            </div>
            {subscriptions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sin suscripciones activas.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {subscriptions.map((s) => {
                  const done = isSatisfiedThisMonth(s.satisfiedMonth);
                  const monthly = monthlyFromCycle(s.amountMinor, s.cycle);
                  return (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/40 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-sm font-medium ${
                            done
                              ? "text-muted-foreground line-through"
                              : "text-foreground"
                          }`}
                        >
                          {s.label}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {CYCLE_LABEL[s.cycle]}
                          {s.cycle === "yearly" && (
                            <>
                              {" · ~"}
                              <span className="tabular">
                                {formatMoney(monthly, s.currency)}
                              </span>
                              /mes
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="tabular mr-1 text-sm text-foreground">
                          {formatMoney(s.amountMinor, s.currency)}
                        </p>
                        <SatisfyButton
                          done={done}
                          onMark={() => onMarkSatisfied("subscription", s.id)}
                          onClear={() => onClearSatisfied("subscription", s.id)}
                        />
                        <IconButton
                          label={`Editar ${s.label}`}
                          onClick={() =>
                            setEditor({
                              kind: "subscription",
                              mode: "edit",
                              subscription: s,
                            })
                          }
                        >
                          <Pencil className="size-3.5" aria-hidden />
                        </IconButton>
                        <IconButton
                          label={`Eliminar ${s.label}`}
                          destructive
                          onClick={() =>
                            setConfirmDelete({
                              kind: "subscription",
                              id: s.id,
                              label: s.label,
                            })
                          }
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </IconButton>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {editor?.kind === "debt" && (
        <DebtEditorDialog
          mode={editor.mode}
          debt={editor.mode === "edit" ? editor.debt : null}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          onSaved={() => {
            setEditor(null);
            void track(
              editor.mode === "create"
                ? "feature.obligation_create"
                : "feature.obligation_update",
              { kind: "debt" },
            );
            onChanged();
          }}
        />
      )}

      {editor?.kind === "subscription" && (
        <SubscriptionEditorDialog
          mode={editor.mode}
          subscription={
            editor.mode === "edit" ? editor.subscription : null
          }
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          onSaved={() => {
            setEditor(null);
            void track(
              editor.mode === "create"
                ? "feature.obligation_create"
                : "feature.obligation_update",
              { kind: "subscription" },
            );
            onChanged();
          }}
        />
      )}

      <DeleteConfirmDialog
        target={confirmDelete}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        onConfirm={async () => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === "debt") {
            await archiveDebt(confirmDelete.id);
          } else {
            await deactivateSubscription(confirmDelete.id);
          }
          void track("feature.obligation_delete", {
            kind: confirmDelete.kind,
          });
          setConfirmDelete(null);
          onChanged();
        }}
      />
    </section>
  );
}

function DebtRow({
  debt: d,
  isCard,
  onMark,
  onClear,
  onEdit,
  onDelete,
}: {
  debt: Debt;
  isCard: boolean;
  onMark: () => Promise<void>;
  onClear: () => Promise<void>;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const done = isSatisfiedThisMonth(d.satisfiedMonth);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/40 px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-sm font-medium ${
            done ? "text-muted-foreground line-through" : "text-foreground"
          }`}
        >
          {d.label}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {isCard ? (
            <>
              Tarjeta
              {d.dueDay != null ? ` · pago día ${d.dueDay}` : ""}
              {d.minPaymentMinor != null && (
                <>
                  {" · mín "}
                  <span className="tabular">
                    {formatMoney(d.minPaymentMinor, d.currency)}
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              {DEBT_KIND_LABEL[d.kind]}
              {d.dueDay != null ? ` · día ${d.dueDay}` : ""}
              {" · saldo "}
              <span className="tabular">
                {formatMoney(d.balanceMinor, d.currency)}
              </span>
              {d.originalBalanceMinor != null &&
                d.originalBalanceMinor !== d.balanceMinor && (
                  <>
                    {" · de "}
                    <span className="tabular">
                      {formatMoney(d.originalBalanceMinor, d.currency)}
                    </span>
                  </>
                )}
              {d.paymentsCount > 0 && (
                <>
                  {" · "}
                  {d.paymentsCount}{" "}
                  {d.paymentsCount === 1 ? "cuota pagada" : "cuotas pagadas"}
                </>
              )}
            </>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {isCard ? (
          <p className="tabular mr-1 text-sm text-foreground">
            {formatMoney(d.balanceMinor, d.currency)}
          </p>
        ) : d.minPaymentMinor != null ? (
          <p className="tabular mr-1 text-sm text-foreground">
            {formatMoney(d.minPaymentMinor, d.currency)}
          </p>
        ) : (
          <p className="mr-1 text-xs text-muted-foreground">sin cuota</p>
        )}
        <SatisfyButton done={done} onMark={onMark} onClear={onClear} />
        <IconButton label={`Editar ${d.label}`} onClick={onEdit}>
          <Pencil className="size-3.5" aria-hidden />
        </IconButton>
        <IconButton label={`Eliminar ${d.label}`} destructive onClick={onDelete}>
          <Trash2 className="size-3.5" aria-hidden />
        </IconButton>
      </div>
    </li>
  );
}

function IconButton({
  label,
  onClick,
  destructive,
  children,
}: {
  label: string;
  onClick: () => void;
  destructive?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-label={label}
      title={label}
      className={`size-8 p-0 ${
        destructive
          ? "text-muted-foreground hover:text-destructive"
          : "text-muted-foreground hover:text-foreground"
      }`}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function SatisfyButton({
  done,
  onMark,
  onClear,
}: {
  done: boolean;
  onMark: () => Promise<void>;
  onClear: () => Promise<void>;
}) {
  if (done) {
    return (
      <div className="flex items-center gap-1">
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 text-xs font-medium text-primary">
          <Check className="size-3.5" aria-hidden />
          Pagada
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => void onClear()}
          aria-label="Marcar como pendiente"
          title="Marcar como pendiente"
        >
          Pendiente
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-8 shrink-0 gap-1.5 px-2.5 text-xs"
      onClick={() => void onMark()}
    >
      <Check className="size-3.5" aria-hidden />
      Marcar pagada
    </Button>
  );
}

function DebtEditorDialog({
  mode,
  debt,
  onOpenChange,
  onSaved,
}: {
  mode: "create" | "edit";
  debt: Debt | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState(debt?.label ?? "");
  const [kind, setKind] = useState<DebtKind>(debt?.kind ?? "consumer");
  const [currency, setCurrency] = useState<Currency>(debt?.currency ?? "COP");
  const [balanceRaw, setBalanceRaw] = useState(
    debt ? minorToInput(debt.balanceMinor, debt.currency) : "",
  );
  const [originalRaw, setOriginalRaw] = useState(
    debt?.originalBalanceMinor != null
      ? minorToInput(debt.originalBalanceMinor, debt.currency)
      : debt
        ? minorToInput(debt.balanceMinor, debt.currency)
        : "",
  );
  const [paymentRaw, setPaymentRaw] = useState(
    debt?.minPaymentMinor != null
      ? minorToInput(debt.minPaymentMinor, debt.currency)
      : "",
  );
  const [dueDayRaw, setDueDayRaw] = useState(
    debt?.dueDay != null ? String(debt.dueDay) : "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) {
      setError("Ponle un nombre.");
      return;
    }
    const balanceMinor = parseAmountToMinor(balanceRaw, currency);
    if (balanceMinor == null || balanceMinor <= 0) {
      setError("Ese saldo no me cuadró. Prueba algo como 2.500.000");
      return;
    }
    let originalBalanceMinor: number | null = balanceMinor;
    if (originalRaw.trim()) {
      const o = parseAmountToMinor(originalRaw, currency);
      if (o == null || o <= 0) {
        setError("El saldo original no me cuadró.");
        return;
      }
      originalBalanceMinor = o;
    }
    let minPaymentMinor: number | null = null;
    if (paymentRaw.trim()) {
      const p = parseAmountToMinor(paymentRaw, currency);
      if (p == null || p <= 0) {
        setError("La cuota mínima no me cuadró.");
        return;
      }
      minPaymentMinor = p;
    }
    let dueDay: number | null = null;
    if (dueDayRaw.trim()) {
      const d = Number(dueDayRaw);
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        setError("El día de pago va entre 1 y 31.");
        return;
      }
      dueDay = d;
    }

    setSaving(true);
    setError(null);
    try {
      if (mode === "create") {
        await createDebt({
          label: trimmed,
          kind,
          balanceMinor,
          currency,
          minPaymentMinor,
          dueDay,
          originalBalanceMinor,
        });
      } else if (debt) {
        await updateDebt(debt.id, {
          label: trimmed,
          kind,
          balanceMinor,
          currency,
          minPaymentMinor,
          dueDay,
          originalBalanceMinor,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pude guardar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Nueva deuda" : "Editar deuda"}
          </DialogTitle>
          <DialogDescription>
            Nombre, saldo y cuota si la sabes. El resto lo afina el agente.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <Field label="Nombre">
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ej. Tarjeta Bancolombia"
              autoFocus
              disabled={saving}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <Select
                value={kind}
                onValueChange={(v) => setKind(v as DebtKind)}
                disabled={saving}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DEBT_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {DEBT_KIND_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Moneda">
              <Select
                value={currency}
                onValueChange={(v) => setCurrency(v as Currency)}
                disabled={saving}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Saldo actual">
            <Input
              value={balanceRaw}
              onChange={(e) => setBalanceRaw(e.target.value)}
              placeholder="Ej. 2.500.000"
              disabled={saving}
              className="tabular"
            />
          </Field>
          <Field label="Saldo original (al abrir)">
            <Input
              value={originalRaw}
              onChange={(e) => setOriginalRaw(e.target.value)}
              placeholder="Igual al actual si es nueva"
              disabled={saving}
              className="tabular"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cuota mínima (opcional)">
              <Input
                value={paymentRaw}
                onChange={(e) => setPaymentRaw(e.target.value)}
                placeholder="Ej. 200.000"
                disabled={saving}
                className="tabular"
              />
            </Field>
            <Field label="Día de pago">
              <Input
                value={dueDayRaw}
                onChange={(e) => setDueDayRaw(e.target.value)}
                placeholder="1–31"
                disabled={saving}
                inputMode="numeric"
                className="tabular"
              />
            </Field>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SubscriptionEditorDialog({
  mode,
  subscription,
  onOpenChange,
  onSaved,
}: {
  mode: "create" | "edit";
  subscription: Subscription | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState(subscription?.label ?? "");
  const [currency, setCurrency] = useState<Currency>(
    subscription?.currency ?? "COP",
  );
  const [cycle, setCycle] = useState<SubscriptionCycle>(
    subscription?.cycle ?? "monthly",
  );
  const [amountRaw, setAmountRaw] = useState(
    subscription
      ? minorToInput(subscription.amountMinor, subscription.currency)
      : "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) {
      setError("Ponle un nombre.");
      return;
    }
    const amountMinor = parseAmountToMinor(amountRaw, currency);
    if (amountMinor == null || amountMinor <= 0) {
      setError("Ese monto no me cuadró. Prueba algo como 45.000");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (mode === "create") {
        await createSubscription({
          label: trimmed,
          amountMinor,
          currency,
          cycle,
        });
      } else if (subscription) {
        await updateSubscription(subscription.id, {
          label: trimmed,
          amountMinor,
          currency,
          cycle,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pude guardar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Nuevo servicio" : "Editar servicio"}
          </DialogTitle>
          <DialogDescription>
            Suscripción, arriendo u otro fijo recurrente.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <Field label="Nombre">
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ej. Netflix"
              autoFocus
              disabled={saving}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ciclo">
              <Select
                value={cycle}
                onValueChange={(v) => setCycle(v as SubscriptionCycle)}
                disabled={saving}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CYCLES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CYCLE_LABEL[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Moneda">
              <Select
                value={currency}
                onValueChange={(v) => setCurrency(v as Currency)}
                disabled={saving}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Monto">
            <Input
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              placeholder="Ej. 45.000"
              disabled={saving}
              className="tabular"
            />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteConfirmDialog({
  target,
  onOpenChange,
  onConfirm,
}: {
  target: ConfirmDelete;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      open={!!target}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          setBusy(false);
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>¿Quitar esta obligación?</DialogTitle>
          <DialogDescription>
            {target
              ? `"${target.label}" deja de contar en la foto. Puedes volver a agregarla después.`
              : null}
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              void onConfirm()
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error ? err.message : "No pude eliminar.",
                  );
                })
                .finally(() => setBusy(false));
            }}
          >
            {busy ? "Quitando…" : "Eliminar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
