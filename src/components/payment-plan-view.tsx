import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CalendarClock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PaymentPlanTrend } from "@/components/payment-plan-trend";
import type { CashflowSnapshot } from "@/lib/cashflow";
import { formatMoney } from "@/lib/money";
import {
  planDebtColor,
  snapshotAllocationsForLock,
  type PaymentPlanSnapshot,
} from "@/lib/payment-plan";
import { loadPaymentPlanSnapshot } from "@/lib/payment-plan-load";
import {
  lockPaymentPlan,
  setPaymentPlanLive,
  setPaymentPlanMode,
} from "@/lib/payment-plan-store";
import { rematerializeAllPaymentSchedules } from "@/lib/alerts";
import type { PaymentPlanMode } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  cashflow: CashflowSnapshot | null;
  /** Se incrementa cuando el ledger cambia. */
  refreshKey?: number;
  onSeed: (seed: string) => void;
  onGoToMetas: () => void;
};

function missingLabel(needs: string[], label: string): string {
  return `${needs.join(" y ")} de ${label}`;
}

/**
 * Vista Plan: countdown + asignación avalanche + tendencia.
 * Modos vivo / fijo sticky.
 */
export function PaymentPlanView({
  cashflow,
  refreshKey = 0,
  onSeed,
  onGoToMetas,
}: Props) {
  const [plan, setPlan] = useState<PaymentPlanSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const snap = await loadPaymentPlanSnapshot(cashflow);
    setPlan(snap);
  }, [cashflow]);

  useEffect(() => {
    void reload().catch(() => undefined);
  }, [reload, refreshKey]);

  const chooseMode = async (mode: PaymentPlanMode) => {
    setBusy(true);
    try {
      if (mode === "live") {
        await setPaymentPlanLive();
      } else {
        // Primero live compute, luego lock.
        await setPaymentPlanMode("live");
        const live = await loadPaymentPlanSnapshot(cashflow);
        if (live.status === "ok") {
          const snap = snapshotAllocationsForLock(live);
          await lockPaymentPlan(snap);
        } else {
          await setPaymentPlanMode("fixed");
        }
      }
      await rematerializeAllPaymentSchedules().catch(() => undefined);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const switchToLive = async () => {
    setBusy(true);
    try {
      await setPaymentPlanLive();
      await rematerializeAllPaymentSchedules().catch(() => undefined);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const lockCurrent = async () => {
    setBusy(true);
    try {
      // Intentar congelar montos actuales; si el plan no está ok, igual
      // persistir modo fijo (sin allocations) para que el chip no se trabe.
      await setPaymentPlanLive();
      const live = await loadPaymentPlanSnapshot(cashflow);
      if (live.status === "ok") {
        await lockPaymentPlan(snapshotAllocationsForLock(live));
      } else {
        await setPaymentPlanMode("fixed");
      }
      await rematerializeAllPaymentSchedules().catch(() => undefined);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  if (!plan) {
    return (
      <section className="flex flex-1 flex-col gap-3">
        <div className="h-10 w-48 animate-pulse rounded bg-muted" />
        <div className="h-24 w-full animate-pulse rounded bg-muted" />
      </section>
    );
  }

  if (plan.status === "no_mode") {
    return (
      <section className="flex flex-1 flex-col justify-center gap-6">
        <div className="max-w-md space-y-2">
          <p className="text-sm font-medium text-foreground">
            ¿Cómo quieres tu plan?
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Puedes cambiar después. El plan reparte lo libre entre tus deudas
            (primero las que cobran interés).
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            size="lg"
            disabled={busy}
            onClick={() => void chooseMode("live")}
            className="h-auto flex-col items-start gap-1 whitespace-normal py-3 text-left"
          >
            <span>Vivo</span>
            <span className="text-xs font-normal opacity-80">
              Se actualiza solo cuando cambia tu plata
            </span>
          </Button>
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() => void chooseMode("fixed")}
            className="h-auto flex-col items-start gap-1 whitespace-normal py-3 text-left"
          >
            <span>Fijo</span>
            <span className="text-xs font-normal opacity-80">
              Congelas estos montos como compromiso mensual
            </span>
          </Button>
        </div>
        <p className="max-w-md text-xs text-muted-foreground">
          Misma lógica de pagos en ambos. La diferencia es si el plan se mueve
          solo (vivo) o se queda quieto hasta que lo cambies (fijo).
        </p>
      </section>
    );
  }

  if (plan.status === "no_debts") {
    return (
      <EmptyState
        title="No tienes deudas activas"
        body="Cuando registres una, aquí verás cuánto pagar a cada una y cuándo quedas libre."
        mode={plan.mode}
        onToLive={() => void switchToLive()}
        onToFixed={() => void lockCurrent()}
        busy={busy}
      />
    );
  }

  if (plan.status === "no_income") {
    return (
      <EmptyState
        title="Falta tu ingreso"
        body="Sin lo que ganas no podemos armar el plan. Dile al agente tu salario o lo que entra."
        mode={plan.mode}
        cta={
          <Button
            onClick={() =>
              onSeed(
                "Necesito registrar mi ingreso para armar el plan de pagos. Pregúntame lo mínimo y usa proposeChange.",
              )
            }
          >
            Completar con el agente
          </Button>
        }
        onToLive={() => void switchToLive()}
        onToFixed={() => void lockCurrent()}
        busy={busy}
      />
    );
  }

  if (plan.status === "incomplete") {
    const parts = plan.missing.map((m) => missingLabel(m.needs, m.label));
    return (
      <EmptyState
        title="Faltan datos para el plan"
        body={`Necesitamos: ${parts.join(" · ")}.`}
        mode={plan.mode}
        cta={
          <Button
            onClick={() =>
              onSeed(
                `Para armar mi plan de pagos falta: ${parts.join(", ")}. Pregúntame lo que falta una deuda a la vez y actualízala con update_debt.`,
              )
            }
          >
            Completar con el agente
          </Button>
        }
        onToLive={() => void switchToLive()}
        onToFixed={() => void lockCurrent()}
        busy={busy}
      />
    );
  }

  if (plan.status === "stalled") {
    const labels = plan.labels.join(" y ");
    return (
      <EmptyState
        title="Con estas cuotas el saldo no baja"
        body={`Los intereses de ${labels} se comen el pago. Hay que subir la cuota o renegociar.`}
        mode={plan.mode}
        cta={
          <Button
            onClick={() =>
              onSeed(
                `La cuota de ${labels} no cubre intereses y el saldo no baja. ¿Qué opciones tengo? Usa getPaymentPlan.`,
              )
            }
          >
            Ver qué hago
          </Button>
        }
        onToLive={() => void switchToLive()}
        onToFixed={() => void lockCurrent()}
        busy={busy}
      />
    );
  }

  // ok
  return (
    <section className="flex flex-1 flex-col gap-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <ModeChip
            mode={plan.mode}
            lockedAt={plan.lockedAt}
            disabled={busy}
            onToLive={() => void switchToLive()}
            onToFixed={() => void lockCurrent()}
          />
        </div>
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
          {plan.mode === "live"
            ? "Vivo: si cambian tus ingresos o cuotas, estos montos se recalculan solos."
            : `Fijo: te comprometes a estos montos${
                plan.lockedAt
                  ? ` (desde ${plan.lockedAt.slice(0, 10)})`
                  : ""
              }. No se mueven hasta que digas recalcular.`}
        </p>

        {plan.needsRecalc && plan.mode === "fixed" && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <span>Hay datos nuevos que no están en tu plan fijo.</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={busy}
              className="gap-1"
              onClick={() => void lockCurrent()}
            >
              <RefreshCw className="size-3" aria-hidden />
              Recalcular
            </Button>
          </div>
        )}

        <div>
          <p className="text-sm text-muted-foreground">Libre de deudas en</p>
          <p className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {plan.monthLabel}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarClock className="size-3.5 shrink-0" aria-hidden />
            Faltan {plan.months}{" "}
            {plan.months === 1 ? "mes" : "meses"}
            {plan.monthsSaved != null && plan.monthsSaved > 0
              ? ` · ${plan.monthsSaved} menos que a ritmo mínimo`
              : null}
          </p>
        </div>
      </header>

      <div className="space-y-4">
        <Row
          label="Ganas"
          value={formatMoney(plan.incomeCop, "COP")}
        />
        <div>
          <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Pagas
          </p>
          <ul className="divide-y divide-border/50">
            {plan.allocations.map((a, i) => (
              <li
                key={a.debtId}
                className="flex items-baseline justify-between gap-3 py-2.5"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className="mt-1.5 size-2 shrink-0 rounded-[2px]"
                    style={{ background: planDebtColor(i) }}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {a.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {a.reasonLabel}
                      {a.months != null
                        ? ` · ~${a.months} ${a.months === 1 ? "mes" : "meses"}`
                        : null}
                    </p>
                  </div>
                </div>
                <p className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                  {formatMoney(a.amountMinor, a.currency)}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-1 border-t border-border/50 pt-4">
          <Row
            label="Para vivir"
            value={formatMoney(plan.leftoverCop, "COP")}
          />
          <p className="text-xs text-muted-foreground">
            {plan.livingBufferIsDefault
              ? "Reservamos ~la mitad de lo libre para comida, transporte y salidas; el resto acelera deudas. Ajústalo con el agente."
              : "Reserva que fijaste para el mes (comida, transporte, salidas)."}
          </p>
          {plan.goalSuggestion && (
            <p className="text-sm text-muted-foreground">
              Además,{" "}
              <span className="font-medium text-foreground">
                {formatMoney(plan.goalSuggestion.amountCop, "COP")}
              </span>{" "}
              a{" "}
              <button
                type="button"
                className="font-medium text-foreground underline underline-offset-2 hover:text-foreground/80"
                onClick={onGoToMetas}
              >
                {plan.goalSuggestion.goal.title}
              </button>
            </p>
          )}
        </div>
      </div>

      <PaymentPlanTrend
        curve={plan.curve}
        baselineCurve={plan.baselineCurve}
        allocations={plan.allocations}
        baseCurrency="COP"
      />

      {plan.realDeviation && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Este mes vas{" "}
          {plan.realDeviation.deltaCop > 0
            ? `${formatMoney(plan.realDeviation.deltaCop, "COP")} arriba`
            : plan.realDeviation.deltaCop < 0
              ? `${formatMoney(-plan.realDeviation.deltaCop, "COP")} abajo`
              : "al día"}{" "}
          del plan (extractos vs lo planeado). No mueve la fecha libre de
          deudas.
        </p>
      )}

      <div className="flex flex-col gap-2 border-t border-border/50 pt-4">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Con el agente
        </p>
        <div className="flex flex-col gap-1.5">
          <SeedLink
            onClick={() =>
              onSeed(
                "Explícame por qué este orden de ataque en mi plan de pagos (usa getPaymentPlan). Sin jerga.",
              )
            }
          >
            ¿Por qué este orden?
          </SeedLink>
          <SeedLink
            onClick={() =>
              onSeed(
                "Con getPaymentPlan y getMoneyPicture: ¿puedo ir más rápido a libre de deudas sin romper lo libre? Propón montos concretos.",
              )
            }
          >
            ¿Puedo ir más rápido?
          </SeedLink>
          {plan.mode === "live" ? (
            <SeedLink onClick={() => void lockCurrent()}>
              Fijar estos montos
            </SeedLink>
          ) : (
            <SeedLink onClick={() => void switchToLive()}>
              Pasar a plan vivo
            </SeedLink>
          )}
        </div>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-sm font-medium tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function SeedLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-fit text-left text-sm text-foreground underline underline-offset-2 hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}

function ModeChip({
  mode,
  lockedAt,
  disabled,
  onToLive,
  onToFixed,
}: {
  mode: PaymentPlanMode;
  lockedAt: string | null;
  disabled?: boolean;
  onToLive: () => void;
  onToFixed: () => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-md border border-border/60 p-0.5 text-xs">
      <button
        type="button"
        disabled={disabled}
        onClick={onToLive}
        className={cn(
          "rounded px-2 py-1 transition-colors",
          mode === "live"
            ? "bg-foreground text-background"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        Vivo
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onToFixed}
        className={cn(
          "rounded px-2 py-1 transition-colors",
          mode === "fixed"
            ? "bg-foreground text-background"
            : "text-muted-foreground hover:text-foreground",
        )}
        title={lockedAt ? `Desde ${lockedAt.slice(0, 10)}` : undefined}
      >
        Fijo
      </button>
    </div>
  );
}

function EmptyState({
  title,
  body,
  mode,
  cta,
  onToLive,
  onToFixed,
  busy,
}: {
  title: string;
  body: string;
  mode: PaymentPlanMode;
  cta?: ReactNode;
  onToLive: () => void;
  onToFixed: () => void;
  busy: boolean;
}) {
  return (
    <section className="flex flex-1 flex-col justify-center gap-4">
      <ModeChip
        mode={mode}
        lockedAt={null}
        disabled={busy}
        onToLive={onToLive}
        onToFixed={onToFixed}
      />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        {body}
      </p>
      {cta}
    </section>
  );
}
