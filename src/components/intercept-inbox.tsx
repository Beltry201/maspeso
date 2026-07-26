import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CATEGORY_LABELS,
  ENTRY_CATEGORIES,
  type EntryCategory,
} from "@/lib/import/categories";
import {
  confirmProposal,
  dismissProposal,
  listPendingProposals,
  refreshInterceptInbox,
  updateProposalDraft,
} from "@/lib/email";
import { formatWhenFromRaw } from "@/lib/email/parsers/movement-when";
import { formatMoney } from "@/lib/money";
import type { InterceptProposal } from "@/lib/types";

type Props = {
  refreshKey: number;
  onChanged: () => void;
  /** Si false, el botón vive en la barra de Movimiento. */
  showRefresh?: boolean;
};

export function InterceptInbox({
  refreshKey,
  onChanged,
  showRefresh = true,
}: Props) {
  const [items, setItems] = useState<InterceptProposal[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    const list = await listPendingProposals();
    setItems(list);
  }, []);

  useEffect(() => {
    let alive = true;
    void listPendingProposals().then((list) => {
      if (alive) setItems(list);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey, load]);

  async function handleRefresh() {
    setSyncing(true);
    setError(null);
    setStatus(null);
    try {
      const r = await refreshInterceptInbox();
      const parts: string[] = [];
      if (r.proposals > 0) parts.push(`${r.proposals} nuevo(s)`);
      if (r.reparsed > 0) parts.push(`${r.reparsed} corregido(s)`);
      if (r.scanned > 0 && parts.length === 0) {
        parts.push(`${r.scanned} correo(s) revisado(s)`);
      }
      setStatus(
        parts.length > 0
          ? parts.join(" · ")
          : "Sin cambios — bandeja al día.",
      );
      onChanged();
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No pude buscar correos.",
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleConfirm(p: InterceptProposal) {
    setBusyId(p.id);
    setError(null);
    try {
      await confirmProposal(p.id, { category: p.category, label: p.label });
      onChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pude confirmar.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismiss(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await dismissProposal(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pude descartar.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCategory(id: string, category: string) {
    await updateProposalDraft(id, { category });
    setItems((prev) =>
      prev?.map((p) => (p.id === id ? { ...p, category } : p)) ?? prev,
    );
  }

  const toolbar = showRefresh ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={syncing}
        className="gap-1.5"
        onClick={() => void handleRefresh()}
      >
        {syncing ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="size-3.5" aria-hidden />
        )}
        Buscar correos
      </Button>
      {status && (
        <p className="text-xs text-muted-foreground">{status}</p>
      )}
    </div>
  ) : status ? (
    <p className="text-xs text-muted-foreground">{status}</p>
  ) : null;

  if (items === null) {
    return (
      <p className="py-8 text-sm text-muted-foreground">Cargando bandeja…</p>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3 py-8">
        {toolbar}
        <p className="text-sm text-muted-foreground">
          No hay movimientos pendientes.
        </p>
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
          Cuando llegue una alerta bancaria por correo, aparecerá aquí para que
          la confirmes antes de sumarla a tu contabilidad.
        </p>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {toolbar}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((p) => {
          const busy = busyId === p.id;
          return (
            <li
              key={p.id}
              className="rounded-xl border border-border bg-card/30 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{p.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatWhenFromRaw(p.bookedAt, p.rawDescription)}
                    {p.parserKey ? ` · ${p.parserKey}` : ""}
                  </p>
                  {p.subject && (
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {p.subject}
                    </p>
                  )}
                </div>
                <p
                  className={`tabular text-sm font-medium ${
                    p.direction === "in" ? "text-primary" : "text-foreground"
                  }`}
                >
                  {p.direction === "in" ? "+" : "−"}
                  {formatMoney(p.amountMinor, p.currency)}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Select
                  value={p.category}
                  onValueChange={(v) => void handleCategory(p.id, v)}
                >
                  <SelectTrigger className="h-8 w-[180px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ENTRY_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {CATEGORY_LABELS[cat as EntryCategory]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="ml-auto flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || syncing}
                    className="gap-1"
                    onClick={() => void handleDismiss(p.id)}
                  >
                    <X className="size-3.5" aria-hidden />
                    Descartar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || syncing}
                    className="gap-1"
                    onClick={() => void handleConfirm(p)}
                  >
                    {busy ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    ) : (
                      <Check className="size-3.5" aria-hidden />
                    )}
                    Confirmar
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
