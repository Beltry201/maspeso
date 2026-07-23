import { useState } from "react";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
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
import { track } from "@/lib/analytics";
import {
  INCOME_CERTAINTY_LABEL,
  INCOME_FREQ_LABEL,
  INCOME_KIND_LABEL,
} from "@/lib/income-labels";
import {
  archiveIncome,
  createIncome,
  updateIncome,
} from "@/lib/ledger";
import { formatMoney, monthlyFromFrequency } from "@/lib/money";
import { parseAmountToMinor } from "@/lib/parse-amount";
import type {
  Currency,
  IncomeCertainty,
  IncomeFrequency,
  IncomeKind,
  IncomeStream,
} from "@/lib/types";

const INCOME_KINDS: IncomeKind[] = [
  "salary",
  "freelance",
  "assets",
  "bonus",
  "other",
];
const FREQUENCIES: IncomeFrequency[] = [
  "monthly",
  "biweekly",
  "weekly",
  "irregular",
];
const CERTAINTIES: IncomeCertainty[] = ["certain", "likely", "variable"];
const CURRENCIES: Currency[] = ["COP", "USD", "MXN"];

type Props = {
  incomes: IncomeStream[];
  obligationsMonthCop: number;
  baseCurrency: Currency;
  onChanged: () => void;
  onTalk: () => void;
  onGoToObligaciones: () => void;
};

type Editor =
  | { mode: "create" }
  | { mode: "edit"; income: IncomeStream }
  | null;

function minorToInput(minor: number, currency: Currency): string {
  if (currency === "COP") {
    return new Intl.NumberFormat("es-CO").format(minor);
  }
  return (minor / 100).toLocaleString("es-CO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/** Job: registrar y editar lo que entra (plan del mes). */
export function IngresosView({
  incomes,
  obligationsMonthCop,
  baseCurrency,
  onChanged,
  onTalk,
  onGoToObligaciones,
}: Props) {
  const [editor, setEditor] = useState<Editor>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const empty = incomes.length === 0;

  const sorted = [...incomes].sort(
    (a, b) =>
      (a.dueDay ?? 99) - (b.dueDay ?? 99) || b.amountMinor - a.amountMinor,
  );

  return (
    <section className="flex flex-col gap-10 py-2">
      {empty && (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium text-foreground">
            Aún no hay ingresos
          </p>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
            Registra salario, proyectos o rentas. Solo lo fijo o bastante seguro
            cuenta para lo libre; lo variable queda como upside.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              className="gap-2"
              onClick={() => setEditor({ mode: "create" })}
            >
              <Plus className="size-4" aria-hidden />
              Agregar ingreso
            </Button>
            <Button size="lg" variant="ghost" onClick={onTalk}>
              Contarle al agente
            </Button>
          </div>
        </div>
      )}

      {!empty && (
        <>
          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Lo que entra
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Streams del plan — no es el historial de extractos
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setEditor({ mode: "create" })}
              >
                <Plus className="size-3.5" aria-hidden />
                Agregar
              </Button>
            </div>
            <ul className="flex flex-col gap-2">
              {sorted.map((i) => {
                const monthly = monthlyFromFrequency(
                  i.amountMinor,
                  i.frequency,
                );
                const inBase =
                  i.certainty === "certain" || i.certainty === "likely";
                return (
                  <li
                    key={i.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/40 px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {i.label}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {INCOME_KIND_LABEL[i.kind]}
                        {i.dueDay != null ? ` · día ${i.dueDay}` : ""}
                        {" · "}
                        {INCOME_CERTAINTY_LABEL[i.certainty]}
                        {" · "}
                        {INCOME_FREQ_LABEL[i.frequency]}
                        {!inBase && " · no cuenta en lo libre"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="tabular mr-1 text-sm text-foreground">
                        {formatMoney(i.amountMinor, i.currency)}
                        {i.frequency !== "monthly" &&
                          i.frequency !== "irregular" && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              ≈ {formatMoney(monthly, i.currency)}/mes
                            </span>
                          )}
                      </p>
                      <IconButton
                        label={`Editar ${i.label}`}
                        onClick={() =>
                          setEditor({ mode: "edit", income: i })
                        }
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </IconButton>
                      <IconButton
                        label={`Eliminar ${i.label}`}
                        destructive
                        onClick={() =>
                          setConfirmDelete({ id: i.id, label: i.label })
                        }
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </IconButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="rounded-xl border border-border bg-card/30 px-4 py-3">
            <button
              type="button"
              onClick={onGoToObligaciones}
              className="group flex w-full items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div>
                <p className="text-sm font-medium text-foreground">
                  Lo que sale este mes
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Deudas + servicios (editar en Obligaciones)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <p className="tabular text-sm font-semibold text-foreground">
                  {formatMoney(obligationsMonthCop, baseCurrency)}
                </p>
                <ChevronRight
                  className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </div>
            </button>
          </div>
        </>
      )}

      {editor && (
        <IncomeEditorDialog
          mode={editor.mode}
          income={editor.mode === "edit" ? editor.income : null}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          onSaved={() => {
            setEditor(null);
            void track(
              editor.mode === "create"
                ? "feature.income_create"
                : "feature.income_update",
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
          await archiveIncome(confirmDelete.id);
          void track("feature.income_delete");
          setConfirmDelete(null);
          onChanged();
        }}
      />
    </section>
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

function IncomeEditorDialog({
  mode,
  income,
  onOpenChange,
  onSaved,
}: {
  mode: "create" | "edit";
  income: IncomeStream | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState(income?.label ?? "");
  const [kind, setKind] = useState<IncomeKind>(income?.kind ?? "salary");
  const [currency, setCurrency] = useState<Currency>(
    income?.currency ?? "COP",
  );
  const [amountRaw, setAmountRaw] = useState(
    income ? minorToInput(income.amountMinor, income.currency) : "",
  );
  const [frequency, setFrequency] = useState<IncomeFrequency>(
    income?.frequency ?? "monthly",
  );
  const [certainty, setCertainty] = useState<IncomeCertainty>(
    income?.certainty ??
      (kind === "bonus" || kind === "freelance" ? "likely" : "certain"),
  );
  const [dueDayRaw, setDueDayRaw] = useState(
    income?.dueDay != null ? String(income.dueDay) : "",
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
      setError("Ese monto no me cuadró. Prueba algo como 3.500.000");
      return;
    }
    let dueDay: number | null = null;
    if (dueDayRaw.trim()) {
      const d = Number(dueDayRaw);
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        setError("El día en que entra va entre 1 y 31.");
        return;
      }
      dueDay = d;
    }

    setSaving(true);
    setError(null);
    try {
      if (mode === "create") {
        await createIncome({
          label: trimmed,
          kind,
          amountMinor,
          currency,
          frequency,
          certainty,
          dueDay,
        });
      } else if (income) {
        await updateIncome(income.id, {
          label: trimmed,
          kind,
          amountMinor,
          currency,
          frequency,
          certainty,
          dueDay,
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
            {mode === "create" ? "Nuevo ingreso" : "Editar ingreso"}
          </DialogTitle>
          <DialogDescription>
            Cuánto te llega y cada cuánto. Lo variable no infla lo libre.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <Field label="Nombre">
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ej. Nómina, Proyecto X"
              autoFocus
              disabled={saving}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <Select
                value={kind}
                onValueChange={(v) => setKind(v as IncomeKind)}
                disabled={saving}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INCOME_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {INCOME_KIND_LABEL[k]}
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
          <Field label="Monto que te llega">
            <Input
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              placeholder="Ej. 3.500.000"
              inputMode="decimal"
              disabled={saving}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cada cuánto">
              <Select
                value={frequency}
                onValueChange={(v) => setFrequency(v as IncomeFrequency)}
                disabled={saving}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCIES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {INCOME_FREQ_LABEL[f]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Día en que entra">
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
          <Field label="Certeza">
            <Select
              value={certainty}
              onValueChange={(v) => setCertainty(v as IncomeCertainty)}
              disabled={saving}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CERTAINTIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {INCOME_CERTAINTY_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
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
  target: { id: string; label: string } | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>¿Quitar este ingreso?</DialogTitle>
          <DialogDescription>
            {target
              ? `"${target.label}" deja de contar en lo libre. Puedes volver a agregarlo después.`
              : null}
          </DialogDescription>
        </DialogHeader>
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
              void onConfirm().finally(() => setBusy(false));
            }}
          >
            {busy ? "Quitando…" : "Quitar"}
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
