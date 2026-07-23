import { useState } from "react";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/money";
import { parseAmountToMinor } from "@/lib/parse-amount";
import type { HeroGoal } from "@/lib/types";

function deadlineLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat("es-CO", {
    month: "short",
    year: "numeric",
  }).format(date);
}

export function HeroGoalCard({
  goal,
  onContribute,
  onAdjustPlan,
}: {
  goal: HeroGoal;
  onContribute: (goalId: string, amountMinor: number) => Promise<void>;
  onAdjustPlan: (goal: HeroGoal) => void;
}) {
  const [contributing, setContributing] = useState(false);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pct = Math.min(Math.round(goal.progress * 100), 100);

  async function submitContribution() {
    const amountMinor = parseAmountToMinor(amount, goal.currency);
    if (amountMinor == null || amountMinor <= 0) {
      setError("Ese monto no me cuadró. Prueba algo como 200.000");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onContribute(goal.id, amountMinor);
      setContributing(false);
      setAmount("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No pude guardar el aporte.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card/60 p-4">
      <div className="flex items-baseline justify-between gap-4">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Target className="size-4 text-primary" aria-hidden />
          {goal.title}
        </p>
        <p className="tabular text-sm text-muted-foreground">
          {formatMoney(goal.savedMinor, goal.currency)} /{" "}
          {formatMoney(goal.targetAmountMinor, goal.currency)}
        </p>
      </div>

      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progreso de ${goal.title}`}
        className="mt-3 h-2 overflow-hidden rounded-full bg-border"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        {pct}% ahorrado
        {goal.planMonthlyMinor != null &&
          ` · plan: ${formatMoney(goal.planMonthlyMinor, goal.currency)}/mes`}
        {goal.deadline && ` · para ${deadlineLabel(goal.deadline)}`}
      </p>

      {contributing ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submitContribution();
          }}
        >
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Ej. 200.000"
            disabled={saving}
            autoFocus
            className="h-8 bg-background text-sm"
          />
          <Button type="submit" size="sm" disabled={saving || !amount.trim()}>
            Guardar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setContributing(false);
              setAmount("");
              setError(null);
            }}
          >
            Cancelar
          </Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setContributing(true)}>
            Aportar
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onAdjustPlan(goal)}
          >
            Ajustar plan
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}
