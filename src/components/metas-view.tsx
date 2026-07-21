import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeroGoalCard } from "@/components/hero-goal-card";
import type { HeroGoal } from "@/lib/types";

type Props = {
  goals: HeroGoal[];
  onContribute: (goalId: string, amountMinor: number) => Promise<void>;
  onAdjustPlan: (goal: HeroGoal) => void;
  onNewGoal: () => void;
};

/** Job: ver avance hacia algo concreto. Aquí viven Aportar / Ajustar plan. */
export function MetasView({
  goals,
  onContribute,
  onAdjustPlan,
  onNewGoal,
}: Props) {
  if (goals.length === 0) {
    return (
      <section className="flex flex-1 flex-col justify-center gap-4">
        <p className="text-sm font-medium text-foreground">
          Aún no tienes una meta activa
        </p>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          Dile al agente qué quieres lograr — él arma el plan de aportes que
          quepa en lo libre. Puedes tener varias a la vez.
        </p>
        <div>
          <Button size="lg" className="gap-2" onClick={onNewGoal}>
            <Target className="size-4" aria-hidden />
            Crear meta con el agente
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-1 flex-col gap-6">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {goals.length === 1
            ? "1 meta activa"
            : `${goals.length} metas activas`}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={onNewGoal}
        >
          <Target className="size-3.5" aria-hidden />
          Nueva meta
        </Button>
      </div>

      <ul className="flex flex-col gap-4">
        {goals.map((goal) => (
          <li key={goal.id}>
            <HeroGoalCard
              goal={goal}
              onContribute={onContribute}
              onAdjustPlan={onAdjustPlan}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
