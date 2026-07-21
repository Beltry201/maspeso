import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Banknote, CreditCard, Landmark, Loader2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  createBankAccount,
  createManualLedgerEntry,
  INSTITUTION_SUGGESTIONS,
  listBankAccounts,
} from "@/lib/import";
import { formatMoney } from "@/lib/money";
import { parseAmountToMinor } from "@/lib/parse-amount";
import type {
  BankAccountWithInstruments,
  Currency,
  EntryDirection,
  Instrument,
} from "@/lib/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

type Place = "cash" | "bank";

const CURRENCIES: Currency[] = ["COP", "USD", "MXN"];

export function ManualEntryModal({ open, onOpenChange, onSaved }: Props) {
  const [direction, setDirection] = useState<EntryDirection>("out");
  const [label, setLabel] = useState("");
  const [amountRaw, setAmountRaw] = useState("");
  const [place, setPlace] = useState<Place>("cash");
  const [cashCurrency, setCashCurrency] = useState<Currency>("COP");
  const [accounts, setAccounts] = useState<BankAccountWithInstruments[]>([]);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [instrumentKind, setInstrumentKind] = useState<"debit" | "credit">(
    "debit",
  );
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [newInstitution, setNewInstitution] = useState("");
  const [newCurrency, setNewCurrency] = useState<Currency>("COP");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const list = await listBankAccounts();
      setAccounts(list);
      setAccountId((prev) => prev ?? list[0]?.id ?? null);
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadAccounts();
  }, [open, loadAccounts]);

  function reset() {
    setDirection("out");
    setLabel("");
    setAmountRaw("");
    setPlace("cash");
    setCashCurrency("COP");
    setInstrumentKind("debit");
    setCreatingAccount(false);
    setNewInstitution("");
    setNewCurrency("COP");
    setSaving(false);
    setError(null);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  const selectedAccount =
    accounts.find((a) => a.id === accountId) ?? accounts[0] ?? null;
  const currency: Currency =
    place === "cash" ? cashCurrency : (selectedAccount?.currency ?? "COP");

  const instruments: Instrument[] = selectedAccount?.instruments ?? [];
  const selectedInstrument =
    instruments.find((i) => i.kind === instrumentKind) ??
    instruments.find((i) => i.kind === "debit") ??
    instruments[0] ??
    null;

  async function handleCreateAccount() {
    if (!newInstitution.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createBankAccount({
        institution: newInstitution.trim(),
        currency: newCurrency,
      });
      await loadAccounts();
      setAccountId(created.id);
      setCreatingAccount(false);
      setNewInstitution("");
      setPlace("bank");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pude crear la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    const amountMinor = parseAmountToMinor(amountRaw, currency);
    if (!label.trim()) {
      setError("¿Cómo se llama este movimiento?");
      return;
    }
    if (amountMinor == null || amountMinor <= 0) {
      setError(
        currency === "COP"
          ? "Ese monto no me cuadró. Prueba algo como 45.000"
          : "Ese monto no me cuadró. Prueba algo como 12.50",
      );
      return;
    }
    if (place === "bank" && !selectedInstrument) {
      setError("Elige un banco y si es débito o crédito.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createManualLedgerEntry({
        label: label.trim(),
        amountMinor,
        currency,
        direction,
        instrumentId: place === "cash" ? null : selectedInstrument!.id,
      });
      onSaved();
      handleOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No pude guardar el movimiento.",
      );
    } finally {
      setSaving(false);
    }
  }

  const previewAmount = parseAmountToMinor(amountRaw, currency);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[min(90vh,720px)] w-full max-w-md flex-col gap-0 overflow-hidden border-border bg-background p-0 sm:max-w-md">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-5 text-left">
          <DialogTitle className="font-display text-xl tracking-tight">
            Registrar movimiento
          </DialogTitle>
          <DialogDescription>
            Una entrada rápida: nombre, monto y de dónde salió o a dónde llegó.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
          {/* Entra / Sale */}
          <div
            className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1"
            role="group"
            aria-label="Tipo de movimiento"
          >
            <button
              type="button"
              onClick={() => setDirection("in")}
              className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                direction === "in"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Entra
            </button>
            <button
              type="button"
              onClick={() => setDirection("out")}
              className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                direction === "out"
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sale
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-foreground" htmlFor="me-label">
              Nombre
            </label>
            <Input
              id="me-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={
                direction === "in" ? "Ej. Freelance, mamá, reembolso…" : "Ej. Almuerzo, Uber, farmacia…"
              }
              autoFocus
              className="h-11 bg-background"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-sm font-medium text-foreground" htmlFor="me-amount">
                Cantidad
              </label>
              <span className="text-xs text-muted-foreground">{currency}</span>
            </div>
            <Input
              id="me-amount"
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              inputMode="decimal"
              placeholder={currency === "COP" ? "45.000" : "12.50"}
              className="tabular h-11 bg-background text-base"
            />
            {previewAmount != null && previewAmount > 0 && (
              <p className="tabular text-xs text-muted-foreground">
                {formatMoney(previewAmount, currency)}
              </p>
            )}
          </div>

          {/* Efectivo / Banco */}
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-foreground">¿Dónde?</p>
            <div className="grid grid-cols-2 gap-2">
              <PlaceChip
                active={place === "cash"}
                onClick={() => {
                  setPlace("cash");
                  setCreatingAccount(false);
                }}
                icon={<Banknote className="size-4" />}
                label="Efectivo"
                hint="Sin banco"
              />
              <PlaceChip
                active={place === "bank"}
                onClick={() => setPlace("bank")}
                icon={<Landmark className="size-4" />}
                label="Banco"
                hint="Con divisa"
              />
            </div>
          </div>

          {place === "cash" && (
            <div className="flex items-center gap-2">
              <p className="text-xs text-muted-foreground">Moneda</p>
              <div className="flex gap-1">
                {CURRENCIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCashCurrency(c)}
                    className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      cashCurrency === c
                        ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                        : "border-border text-muted-foreground hover:bg-card"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {place === "bank" && (
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-card/40 px-3.5 py-3">
              {loadingAccounts ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="size-5 animate-spin text-primary" />
                </div>
              ) : creatingAccount || accounts.length === 0 ? (
                <NewAccountInline
                  institution={newInstitution}
                  setInstitution={setNewInstitution}
                  currency={newCurrency}
                  setCurrency={setNewCurrency}
                  onCancel={
                    accounts.length > 0
                      ? () => setCreatingAccount(false)
                      : undefined
                  }
                  onCreate={() => void handleCreateAccount()}
                  saving={saving}
                />
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Cuenta
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {accounts.map((a) => {
                        const active = (selectedAccount?.id ?? null) === a.id;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setAccountId(a.id)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                              active
                                ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                                : "border-border bg-background text-muted-foreground hover:bg-card"
                            }`}
                          >
                            {a.label || a.institution}
                            <span className="opacity-70">{a.currency}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setCreatingAccount(true)}
                        className="rounded-lg border border-dashed border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      >
                        + Nueva
                      </button>
                    </div>
                  </div>

                  {selectedAccount && (
                    <div className="flex flex-col gap-1.5">
                      <p className="text-xs font-medium text-muted-foreground">
                        Medio · {selectedAccount.currency}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <InstrumentChip
                          active={instrumentKind === "debit"}
                          disabled={!instruments.some((i) => i.kind === "debit")}
                          onClick={() => setInstrumentKind("debit")}
                          icon={<Wallet className="size-3.5" />}
                          label="Débito"
                        />
                        <InstrumentChip
                          active={instrumentKind === "credit"}
                          disabled={!instruments.some((i) => i.kind === "credit")}
                          onClick={() => setInstrumentKind("credit")}
                          icon={<CreditCard className="size-3.5" />}
                          label="Crédito"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-4">
          <Button
            type="button"
            variant="ghost"
            onClick={() => handleOpenChange(false)}
            disabled={saving}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : direction === "in" ? (
              "Guardar entrada"
            ) : (
              "Guardar salida"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlaceChip({
  active,
  onClick,
  icon,
  label,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-start gap-0.5 rounded-xl border px-3.5 py-3 text-left transition-colors ${
        active
          ? "border-primary/40 bg-primary/5"
          : "border-border bg-background hover:bg-card"
      }`}
    >
      <span
        className={`flex items-center gap-1.5 text-sm font-medium ${
          active ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        {icon}
        {label}
      </span>
      <span className="text-[11px] text-muted-foreground">{hint}</span>
    </button>
  );
}

function InstrumentChip({
  active,
  disabled,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition-colors disabled:opacity-40 ${
        active
          ? "border-primary/40 bg-primary/10 font-medium text-foreground"
          : "border-border bg-background text-muted-foreground hover:bg-card"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function NewAccountInline({
  institution,
  setInstitution,
  currency,
  setCurrency,
  onCancel,
  onCreate,
  saving,
}: {
  institution: string;
  setInstitution: (v: string) => void;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  onCancel?: () => void;
  onCreate: () => void;
  saving: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {onCancel
          ? "Nueva cuenta: banco y moneda."
          : "Primero crea una cuenta — solo banco y moneda."}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {INSTITUTION_SUGGESTIONS.slice(0, 6).map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setInstitution(name)}
            className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
              institution === name
                ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                : "border-border text-muted-foreground hover:bg-background"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <Input
        value={institution}
        onChange={(e) => setInstitution(e.target.value)}
        placeholder="U otro banco…"
        className="h-9 bg-background text-sm"
      />
      <div className="flex gap-1.5">
        {CURRENCIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCurrency(c)}
            className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
              currency === c
                ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                : "border-border text-muted-foreground hover:bg-background"
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          onClick={onCreate}
          disabled={!institution.trim() || saving}
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : "Crear cuenta"}
        </Button>
      </div>
    </div>
  );
}
