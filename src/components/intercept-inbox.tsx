import { memo, useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ShowMoreButton } from "@/components/show-more-button";
import { useIncrementalList } from "@/hooks/use-incremental-list";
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

const ROWS_STEP = 25;
const NO_ITEMS: InterceptProposal[] = [];

export function InterceptInbox({
  refreshKey,
  onChanged,
  showRefresh = true,
}: Props) {
  const [items, setItems] = useState<InterceptProposal[] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const { visible, remaining, showMore, sentinelRef } = useIncrementalList(
    items ?? NO_ITEMS,
    ROWS_STEP,
  );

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

  /** Guarda la decisión y quita la fila sin recargar toda la bandeja. */
  const resolve = useCallback(
    async (id: string, work: () => Promise<unknown>, fallback: string) => {
      setError(null);
      try {
        await work();
        setItems((prev) => prev?.filter((p) => p.id !== id) ?? prev);
        onChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : fallback);
      }
    },
    [onChanged],
  );

  const handleConfirm = useCallback(
    (p: InterceptProposal) =>
      resolve(
        p.id,
        () => confirmProposal(p.id, { category: p.category, label: p.label }),
        "No pude confirmar.",
      ),
    [resolve],
  );

  const handleDismiss = useCallback(
    (id: string) =>
      resolve(id, () => dismissProposal(id), "No pude descartar."),
    [resolve],
  );

  const handleCategory = useCallback(async (id: string, category: string) => {
    await updateProposalDraft(id, { category });
    setItems((prev) =>
      prev?.map((p) => (p.id === id ? { ...p, category } : p)) ?? prev,
    );
  }, []);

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
        {visible.map((p) => (
          <ProposalRow
            key={p.id}
            proposal={p}
            disabled={syncing}
            onConfirm={handleConfirm}
            onDismiss={handleDismiss}
            onCategory={handleCategory}
          />
        ))}
      </ul>
      <ShowMoreButton
        ref={sentinelRef}
        remaining={remaining}
        onClick={showMore}
      />
    </div>
  );
}

const ProposalRow = memo(function ProposalRow({
  proposal: p,
  disabled,
  onConfirm,
  onDismiss,
  onCategory,
}: {
  proposal: InterceptProposal;
  disabled: boolean;
  onConfirm: (p: InterceptProposal) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
  onCategory: (id: string, category: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  async function run(action: Promise<void>) {
    setBusy(true);
    await action;
    setBusy(false);
  }

  return (
    <li className="rounded-xl border border-border bg-card/30 p-4">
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
          onValueChange={(v) => void onCategory(p.id, v)}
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
            disabled={busy || disabled}
            className="gap-1"
            onClick={() => void run(onDismiss(p.id))}
          >
            <X className="size-3.5" aria-hidden />
            Descartar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || disabled}
            className="gap-1"
            onClick={() => void run(onConfirm(p))}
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
});
