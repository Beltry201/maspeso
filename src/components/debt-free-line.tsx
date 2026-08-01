import {
  formatDebtFreeMonth,
  projectDebtFree,
  type DebtFreeMissing,
} from "@/lib/debt-free";
import type { Debt, PaymentStrategy } from "@/lib/types";

type Props = {
  debts: Debt[];
  /** paymentStrategy por instrumentId (tarjetas crédito). */
  strategies?: Record<string, PaymentStrategy | null>;
  /** Abre el agente con un prompt sembrado. */
  onSeed: (seed: string) => void;
  /** Navega a la vista Plan de pagos. */
  onGoToPlan?: () => void;
};

function missingLabel(m: DebtFreeMissing): string {
  return `${m.needs.join(" y ")} de ${m.label}`;
}

/**
 * Fecha "libre de deudas" (ADR 004, amarre 2): una línea derivada bajo el
 * orden de pago. Si falta información, dice qué falta en vez de inventar.
 */
export function DebtFreeLine({
  debts,
  strategies,
  onSeed,
  onGoToPlan,
}: Props) {
  const projection = projectDebtFree(debts, new Date(), strategies ?? {});
  if (projection.status === "no_debts") return null;

  const seedButton = (label: string, seed: string) => (
    <button
      type="button"
      onClick={() => onSeed(seed)}
      className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
    </button>
  );

  const planLink = onGoToPlan ? (
    <>
      {" "}
      <button
        type="button"
        onClick={onGoToPlan}
        className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Ver plan
      </button>
    </>
  ) : null;

  if (projection.status === "incomplete") {
    const parts = projection.missing.map(missingLabel);
    return (
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Para calcular tu fecha libre de deudas falta: {parts.join(" · ")}.{" "}
        {seedButton(
          "Completar con el agente",
          `Para calcular mi fecha libre de deudas falta: ${parts.join(", ")}. Pregúntame lo que falta una deuda a la vez y actualízala con lo que te diga.`,
        )}
        {planLink}
      </p>
    );
  }

  if (projection.status === "stalled") {
    const labels = projection.labels.join(" y ");
    return (
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Con la cuota actual, {labels} no baja: los intereses se comen el pago.{" "}
        {seedButton(
          "Ver qué hago",
          `La cuota de ${labels} no alcanza a cubrir sus intereses y el saldo no baja. ¿Qué opciones tengo?`,
        )}
        {planLink}
      </p>
    );
  }

  return (
    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
      A este ritmo quedas libre de deudas en{" "}
      <span className="font-medium text-foreground">
        {formatDebtFreeMonth(projection.month)}
      </span>
      .{" "}
      {seedButton(
        "¿Cómo la adelanto?",
        "Mi fecha libre de deudas a ritmo de cuotas actuales ya está calculada (usa getDebtFreeProjection). ¿Cómo la adelanto con lo libre que tengo? Mira también getPaymentPlan.",
      )}
      {planLink}
    </p>
  );
}
