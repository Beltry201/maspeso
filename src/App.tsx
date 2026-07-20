import { useCallback, useEffect, useState } from "react";
import { AgentPanel } from "@/components/agent-panel";
import { ConnectionsPanel } from "@/components/connections-panel";
import { MoneyPictureView } from "@/components/money-picture-view";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { checkDbHealth, NotInTauriError } from "@/lib/db";
import { loadLedgerSnapshot } from "@/lib/ledger";
import { computeMoneyPicture } from "@/lib/money-picture";
import type { MoneyPicture } from "@/lib/types";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; picture: MoneyPicture }
  | { status: "error"; message: string; kind?: "browser" | "db" };

export default function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [agentOpen, setAgentOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionsEpoch, setConnectionsEpoch] = useState(0);

  const refresh = useCallback(async () => {
    await checkDbHealth();
    const snap = await loadLedgerSnapshot();
    const picture = computeMoneyPicture(snap);
    setState({ status: "ready", picture });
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

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(15,110,86,0.08),transparent_50%),radial-gradient(ellipse_at_90%_10%,rgba(196,127,23,0.06),transparent_40%)]"
      />

      <main className="relative mx-auto flex min-h-screen max-w-2xl flex-col px-8 py-10">
        <header className="mb-16 flex items-start justify-between gap-4">
          <div>
            <p className="font-display text-2xl font-semibold tracking-tight text-foreground">
              Maspeso
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Tu plata, en claro.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => setConnectionsOpen(true)}
          >
            Conexiones
          </Button>
        </header>

        {state.status === "loading" && <MoneyPictureSkeleton />}
        {state.status === "error" && (
          <DbError message={state.message} kind={state.kind} />
        )}
        {state.status === "ready" && picture && (
          <MoneyPictureView
            picture={picture}
            onTalk={() => setAgentOpen(true)}
          />
        )}
      </main>

      <AgentPanel
        open={agentOpen}
        onOpenChange={setAgentOpen}
        onLedgerChanged={() => {
          void refresh().catch(() => undefined);
        }}
        hasData={picture?.hasAnyData ?? false}
        onOpenConnections={() => setConnectionsOpen(true)}
        connectionsEpoch={connectionsEpoch}
      />

      <ConnectionsPanel
        open={connectionsOpen}
        onOpenChange={setConnectionsOpen}
        onSaved={() => setConnectionsEpoch((n) => n + 1)}
      />
    </div>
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
