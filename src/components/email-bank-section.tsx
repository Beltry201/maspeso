import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  connectEmailMailbox,
  disconnectEmailMailbox,
  getPrimaryMailbox,
  isGmailAddress,
  setMailboxInstruments,
  syncAllMailboxes,
} from "@/lib/email";
import { listBankAccounts } from "@/lib/import";
import type { BankAccountWithInstruments, EmailMailbox, Instrument } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  onChanged?: () => void;
};

type InstrumentOption = {
  instrument: Instrument;
  accountLabel: string;
};

function flattenInstruments(
  accounts: BankAccountWithInstruments[],
): InstrumentOption[] {
  const out: InstrumentOption[] = [];
  for (const acc of accounts) {
    const label = acc.label?.trim() || acc.institution;
    for (const inst of acc.instruments) {
      if (inst.archivedAt) continue;
      out.push({ instrument: inst, accountLabel: label });
    }
  }
  return out;
}

function InstrumentMultiSelect({
  options,
  selected,
  onChange,
  disabled,
}: {
  options: InstrumentOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  disabled?: boolean;
}) {
  const allIds = useMemo(
    () => options.map((o) => o.instrument.id),
    [options],
  );
  const allSelected =
    allIds.length > 0 && allIds.every((id) => selected.has(id));

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={disabled || options.length === 0}
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors",
          allSelected
            ? "border-primary/30 bg-primary/5"
            : "border-border hover:bg-card/50",
        )}
        onClick={() =>
          onChange(allSelected ? new Set() : new Set(allIds))
        }
      >
        <span
          className={cn(
            "flex size-4 shrink-0 items-center justify-center rounded border",
            allSelected && "border-primary bg-primary text-primary-foreground",
          )}
          aria-hidden
        >
          {allSelected ? "✓" : ""}
        </span>
        <span className="font-medium">Todos mis bancos</span>
        <span className="text-xs text-muted-foreground">
          ({allIds.length})
        </span>
      </button>

      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border border-border p-2">
        {options.map(({ instrument, accountLabel }) => {
          const checked = selected.has(instrument.id);
          return (
            <label
              key={instrument.id}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-card/50",
                disabled && "pointer-events-none opacity-50",
              )}
            >
              <input
                type="checkbox"
                className="size-3.5 accent-primary"
                checked={checked}
                disabled={disabled}
                onChange={() => toggle(instrument.id)}
              />
              <span className="min-w-0 truncate">
                {accountLabel} · {instrument.label}
              </span>
            </label>
          );
        })}
        {options.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            Registra cuentas en Traer extracto primero.
          </p>
        )}
      </div>
    </div>
  );
}

export function EmailBankSection({ onChanged }: Props) {
  const [connected, setConnected] = useState<EmailMailbox | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [instruments, setInstruments] = useState<InstrumentOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [accounts, mailbox] = await Promise.all([
      listBankAccounts(),
      getPrimaryMailbox(),
    ]);
    const flat = flattenInstruments(accounts);
    setInstruments(flat);
    setConnected(mailbox);
    if (mailbox) {
      setEmail(mailbox.imapUser ?? "");
      setSelectedIds(
        new Set(
          mailbox.instrumentIds.length > 0
            ? mailbox.instrumentIds
            : flat.map((f) => f.instrument.id),
        ),
      );
    } else {
      setSelectedIds(new Set(flat.map((f) => f.instrument.id)));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveInstruments(next: Set<string>) {
    setSelectedIds(next);
    if (!connected) return;
    await setMailboxInstruments(connected.id, [...next]);
    setStatus("Bancos vinculados actualizados.");
  }

  async function handleConnect() {
    setBusy(true);
    setStatus(null);
    try {
      await connectEmailMailbox({
        email,
        password,
        instrumentIds: [...selectedIds],
      });
      setPassword("");
      setStatus("Conectado. Revisando alertas del banco…");
      await load();
      onChanged?.();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "No pude conectar.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (!connected) return;
    setBusy(true);
    try {
      await disconnectEmailMailbox(connected.id);
      setConnected(null);
      setEmail("");
      setStatus(null);
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncNow() {
    setBusy(true);
    setStatus(null);
    try {
      const r = await syncAllMailboxes();
      setStatus(
        r.proposals > 0
          ? `${r.proposals} movimiento(s) nuevo(s) en Pendientes.`
          : "Al día — no hay alertas nuevas.",
      );
      onChanged?.();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error al sincronizar.");
    } finally {
      setBusy(false);
    }
  }

  if (connected) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Mail className="size-4 text-primary" aria-hidden />
            <p className="text-sm font-medium text-foreground">Correo conectado</p>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {connected.imapUser} — leemos alertas y las asignamos al banco que
            corresponda entre los que elijas abajo.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label className="text-xs">Bancos vinculados</Label>
          <InstrumentMultiSelect
            options={instruments}
            selected={selectedIds}
            disabled={busy}
            onChange={(next) => void saveInstruments(next)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleSyncNow()}
          >
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              "Actualizar ahora"
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="gap-1.5 text-muted-foreground"
            disabled={busy}
            onClick={() => void handleDisconnect()}
          >
            <Unplug className="size-3.5" aria-hidden />
            Desconectar
          </Button>
        </div>

        {status && (
          <p className="text-xs text-muted-foreground" role="status">
            {status}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Mail className="size-4 text-primary" aria-hidden />
          <p className="text-sm font-medium text-foreground">Conectar correo</p>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Una vez conectado, Maspeso revisa tus alertas de todos los bancos que
          marques y propone movimientos sola.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email-connect-address" className="text-xs">
            Tu correo
          </Label>
          <Input
            id="email-connect-address"
            type="email"
            autoComplete="username"
            placeholder="tu@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email-connect-password" className="text-xs">
            Contraseña
          </Label>
          <Input
            id="email-connect-password"
            type="password"
            autoComplete="current-password"
            placeholder="La de tu correo"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {isGmailAddress(email) && (
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Gmail suele pedir una contraseña de aplicación desde tu cuenta
              Google, no la de entrar al navegador.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label className="text-xs">Bancos vinculados</Label>
          <InstrumentMultiSelect
            options={instruments}
            selected={selectedIds}
            disabled={busy}
            onChange={setSelectedIds}
          />
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        disabled={
          busy ||
          !email.trim() ||
          !password.trim() ||
          selectedIds.size === 0
        }
        className="w-fit gap-1.5"
        onClick={() => void handleConnect()}
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <Mail className="size-3.5" aria-hidden />
        )}
        Conectar y empezar
      </Button>

      {status && (
        <p className="text-xs text-destructive" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
