import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { checkDbHealth, type DbHealth } from "@/lib/db";
import { formatMoney } from "@/lib/money";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; health: DbHealth }
  | { status: "error"; message: string };

export default function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;

    checkDbHealth()
      .then((health) => {
        if (!cancelled) setState({ status: "ready", health });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(15,110,86,0.08),transparent_50%),radial-gradient(ellipse_at_90%_10%,rgba(196,127,23,0.06),transparent_40%)]"
      />

      <main className="relative mx-auto flex min-h-screen max-w-2xl flex-col px-8 py-10">
        <header className="mb-16">
          <p className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Maspeso
          </p>
          <p className="mt-1 text-sm text-muted-foreground">Tu plata, en claro.</p>
        </header>

        {state.status === "loading" && <MoneyPictureSkeleton />}
        {state.status === "error" && <DbError message={state.message} />}
        {state.status === "ready" && <MoneyPicture health={state.health} />}
      </main>
    </div>
  );
}

function MoneyPicture({ health }: { health: DbHealth }) {
  const empty = health.incomeCount === 0 && health.debtCount === 0;

  return (
    <section className="flex flex-1 flex-col justify-center gap-10">
      <div>
        <p className="text-sm text-muted-foreground">Libre este mes</p>
        <p className="tabular mt-2 text-5xl font-semibold tracking-tight text-foreground">
          {empty ? "—" : formatMoney(0, health.baseCurrency as "COP")}
        </p>
        <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
          {empty
            ? "Aún no hay foto. El agente te pregunta lo mínimo para armarla."
            : "Cuando registres ingresos y obligaciones, aquí aparece lo libre."}
        </p>
      </div>

      <Separator className="bg-border" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-muted-foreground">
          Base {health.baseCurrency}
          {health.ok ? " · datos locales listos" : ""}
        </div>
        <Button size="lg" className="gap-2">
          <MessageCircle className="size-4" />
          Hablar con el agente
        </Button>
      </div>
    </section>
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

function DbError({ message }: { message: string }) {
  return (
    <section className="flex flex-1 flex-col justify-center gap-4">
      <p className="text-sm font-medium text-destructive">
        No pude abrir la base local
      </p>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      <p className="text-sm text-muted-foreground">
        Reinicia la app. Si sigue fallando, revisa permisos de escritura en el
        directorio de datos.
      </p>
    </section>
  );
}
