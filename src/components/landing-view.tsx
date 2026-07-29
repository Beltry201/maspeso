import { useState } from "react";
import { ArrowUp, ChevronRight, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CashflowForecastChart } from "@/components/cashflow-forecast-chart";
import {
  FotoBriefingBlock,
  useFotoBriefing,
} from "@/components/foto-briefing-block";
import { PayOrderList } from "@/components/pay-order-list";
import { formatMoney } from "@/lib/money";
import type { CashflowSnapshot } from "@/lib/cashflow";
import type { HeroGoal, MoneyPicture } from "@/lib/types";

type Props = {
  picture: MoneyPicture;
  cashflow: CashflowSnapshot | null;
  onSeed: (seed: string) => void;
  onImport: () => void;
  onGoToGoals: () => void;
  onGoToObligaciones: () => void;
};

function greetingForHour(hour: number): string {
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

/**
 * Home conversacional: composer → chat; debajo, qué pagar, qué aportar,
 * briefing del agente y tendencia neta.
 */
export function LandingView({
  picture,
  cashflow,
  onSeed,
  onImport,
  onGoToGoals,
  onGoToObligaciones,
}: Props) {
  const { briefing, loading, refresh } = useFotoBriefing(picture);
  const [draft, setDraft] = useState("");
  const empty = !picture.hasAnyData;

  function submit() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    onSeed(text);
  }

  return (
    <section className="flex flex-1 flex-col gap-14 pb-6">
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-8 pt-6 sm:pt-12">
        <h1 className="font-display text-center text-3xl font-semibold tracking-tight text-foreground text-balance sm:text-4xl">
          {greetingForHour(new Date().getHours())}
        </h1>

        <form
          className="w-full rounded-2xl border border-border bg-card/80 p-3 shadow-xs"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="¿En qué te ayudo hoy?"
            rows={2}
            className="min-h-[4.5rem] resize-none border-0 bg-transparent px-2 py-2 text-base shadow-none focus-visible:ring-0 md:text-base"
            aria-label="Mensaje para el agente"
          />
          <div className="flex items-center justify-end px-1 pb-0.5">
            <Button
              type="submit"
              size="icon"
              disabled={!draft.trim()}
              aria-label="Enviar al chat"
              className="size-9 rounded-full"
            >
              <ArrowUp className="size-4" aria-hidden />
            </Button>
          </div>
        </form>

        {empty && (
          <p className="max-w-md text-center text-sm leading-relaxed text-muted-foreground">
            Escribe lo primero que quieras ordenar — el agente pregunta lo mínimo
            para armar tu foto.
          </p>
        )}
      </div>

      {!empty && (
        <div className="flex flex-col gap-12">
          <div className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              {picture.hasObligations ? (
                <PayOrderList
                  pending={picture.pendingObligations}
                  debtOrder={briefing?.debtOrder ?? []}
                  baseCurrency={picture.baseCurrency}
                  onGoToObligaciones={onGoToObligaciones}
                />
              ) : (
                <section aria-label="Para pagar este mes">
                  <p className="mb-3 text-sm font-medium text-foreground">
                    Para pagar este mes
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Aún no hay obligaciones registradas.
                  </p>
                </section>
              )}
            </div>
            <div className="lg:col-span-5">
              <GoalsContributeBlock
                goals={picture.activeGoals}
                freeThisMonthCop={picture.freeThisMonthCop}
                freeIncomplete={picture.freeIncomplete}
                baseCurrency={picture.baseCurrency}
                onGoToGoals={onGoToGoals}
                onNewGoal={() => onSeed("new_goal")}
              />
            </div>
          </div>

          <div className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <FotoBriefingBlock
                briefing={briefing}
                loading={loading}
                onRefresh={refresh}
                onSeed={onSeed}
              />
            </div>
            <div className="lg:col-span-7">
              <CashflowForecastChart
                cashflow={cashflow}
                baseCurrency={picture.baseCurrency}
                onImport={onImport}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Metas con aporte planificado — qué puedes empujar este mes. */
function GoalsContributeBlock({
  goals,
  freeThisMonthCop,
  freeIncomplete,
  baseCurrency,
  onGoToGoals,
  onNewGoal,
}: {
  goals: HeroGoal[];
  freeThisMonthCop: number | null;
  freeIncomplete: boolean;
  baseCurrency: MoneyPicture["baseCurrency"];
  onGoToGoals: () => void;
  onNewGoal: () => void;
}) {
  return (
    <section aria-label="Qué puedes aportar a metas" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={onGoToGoals}
          className="group flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Qué puedes aportar
          <ChevronRight
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </button>
        {goals.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {goals.length === 1 ? "1 activa" : `${goals.length} activas`}
          </p>
        )}
      </div>

      {freeThisMonthCop != null && !freeIncomplete && (
        <p className="mb-3 text-xs text-muted-foreground">
          Libre este mes:{" "}
          <span className="tabular text-foreground">
            {formatMoney(freeThisMonthCop, baseCurrency)}
          </span>
        </p>
      )}
      {freeIncomplete && (
        <p className="mb-3 text-xs text-muted-foreground">
          Foto incompleta: completa cuotas antes de fijar aportes.
        </p>
      )}

      {goals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-5">
          <p className="text-sm text-muted-foreground">
            Sin metas no hay hacia dónde empujar la plata libre.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 gap-1.5"
            onClick={onNewGoal}
          >
            <Target className="size-3.5" aria-hidden />
            Crear meta con el agente
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {goals.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={onGoToGoals}
                aria-label={`Ver meta ${g.title}`}
                className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card/60 px-4 py-3 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Target className="size-4 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {g.title}
                  </p>
                  <p className="tabular mt-0.5 text-xs text-muted-foreground">
                    {g.planMonthlyMinor != null
                      ? `${formatMoney(g.planMonthlyMinor, g.currency)}/mes planificado`
                      : "Sin aporte definido"}
                  </p>
                </div>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
