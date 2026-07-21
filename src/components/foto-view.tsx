import { ChevronRight, MessageCircle, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type { MoneyPicture } from "@/lib/types";

type Props = {
  picture: MoneyPicture;
  onTalk: () => void;
  onRegisterLiquidity: () => void;
  onGoToGoals: () => void;
  onGoToObligaciones: () => void;
};

/** Job: entender la situación ahora. Un focal point: lo libre. */
export function FotoView({
  picture,
  onTalk,
  onRegisterLiquidity,
  onGoToGoals,
  onGoToObligaciones,
}: Props) {
  const empty = !picture.hasAnyData;
  const free = picture.freeThisMonthCop;

  return (
    <section className="flex flex-1 flex-col justify-center gap-10">
      <div>
        <p className="text-sm text-muted-foreground">Libre este mes</p>
        {empty || free == null ? (
          <p
            className="tabular mt-2 text-5xl font-semibold tracking-tight text-muted-foreground/50"
            aria-label="Aún sin calcular"
          >
            $ ···
          </p>
        ) : (
          <p
            className={`tabular mt-2 text-5xl font-semibold tracking-tight ${
              free < 0 ? "text-destructive" : "text-foreground"
            }`}
          >
            {formatMoney(free, "COP")}
          </p>
        )}
        <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
          {empty
            ? "Aún no hay foto. El agente te pregunta lo mínimo para armarla."
            : free == null
              ? "Falta un ingreso base para calcular lo libre."
              : free < 0
                ? "Este mes vas apretado: las obligaciones superan lo que entra."
                : `Entra ~${formatMoney(picture.incomeMonthCop, "COP")} · sale ~${formatMoney(picture.obligationsMonthCop, "COP")} en obligaciones.`}
        </p>

        {!empty &&
          (picture.runwayIncomplete ? (
            <div className="mt-3 flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground">
              <span>Runway: aún no sé.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={onRegisterLiquidity}
              >
                Registrar liquidez
              </Button>
            </div>
          ) : picture.runwayMonths != null ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Runway ≈ {picture.runwayMonths}{" "}
              {picture.runwayMonths === 1 ? "mes" : "meses"}
            </p>
          ) : null)}

        {empty && (
          <Button size="lg" className="mt-8 gap-2" onClick={onTalk}>
            <MessageCircle className="size-4" aria-hidden />
            Hablar con el agente
          </Button>
        )}
      </div>

      {!empty && picture.hasObligations && (
        <div>
          <button
            type="button"
            onClick={onGoToObligaciones}
            className="group mb-3 flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Próximas obligaciones
            <ChevronRight
              className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
              aria-hidden
            />
          </button>
          {picture.upcoming.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {picture.upcoming.map((o) => (
                <li
                  key={o.id}
                  className="flex items-baseline justify-between gap-4 text-sm"
                >
                  <span className="text-muted-foreground">
                    {o.label}
                    <span className="ml-2 text-xs opacity-70">{o.dueLabel}</span>
                  </span>
                  <span className="tabular text-foreground">
                    {formatMoney(o.amountMinorCop, "COP")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Este mes ya marcaste todo al día.
            </p>
          )}
        </div>
      )}

      {picture.heroGoal && (
        <GoalTeaser
          title={picture.heroGoal.title}
          progress={picture.heroGoal.progress}
          onClick={onGoToGoals}
        />
      )}

      <p className="text-sm text-muted-foreground">
        Base {picture.baseCurrency}
        {picture.hasAnyData ? " · datos locales listos" : ""}
      </p>
    </section>
  );
}

/** Una línea de meta: progreso + salto a Metas. Aportar vive allá. */
function GoalTeaser({
  title,
  progress,
  onClick,
}: {
  title: string;
  progress: number;
  onClick: () => void;
}) {
  const pct = Math.min(Math.round(progress * 100), 100);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ver meta ${title} (${pct}% ahorrado)`}
      className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card/60 px-4 py-3 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Target className="size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-medium text-foreground">
            {title}
          </p>
          <p className="tabular shrink-0 text-xs text-muted-foreground">
            {pct}%
          </p>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}
