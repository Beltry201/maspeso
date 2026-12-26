import { formatMoney } from "../money";
import type { Currency, Debt, Subscription } from "../types";
import {
  bogotaDateIso,
  firesAtIso,
  PAYMENT_OFFSETS,
  paymentDedupeKey,
  upcomingDueDates,
  type PaymentOffset,
} from "./dates";
import type { UpsertAlertInput } from "./sync-plan";
import type { NotificationPrefs } from "./types";

const OFFSET_COPY: Record<
  PaymentOffset,
  (
    label: string,
    money: string,
    fromPlan: boolean,
  ) => { title: string; body: string }
> = {
  t3: (label, money, fromPlan) => ({
    title: `En 3 días: ${label}`,
    body: fromPlan
      ? `${money} · según tu plan`
      : `${money} · prepárate para el pago`,
  }),
  t1: (label, money, fromPlan) => ({
    title: `Mañana: ${label}`,
    body: fromPlan ? `${money} · según tu plan` : `${money}`,
  }),
  t0: (label, money, fromPlan) => ({
    title: `Hoy: ${label}`,
    body: fromPlan ? `${money} · según tu plan` : `${money}`,
  }),
};

export type MaterializeTarget =
  | {
      entityType: "debt";
      entity: Debt;
      /** Monto del plan (mín + extra). Si null/omit → minPayment. */
      plannedAmountMinor?: number | null;
    }
  | {
      entityType: "subscription";
      entity: Subscription;
      /** Día 1–31 derivado de nextCharge o fallback. */
      dueDay: number;
    }
  | {
      entityType: "credit";
      id: string;
      label: string;
      paymentDueDay: number;
      amountMinor: number | null;
      currency: Currency;
      satisfiedMonth: string | null;
    };

function moneyLabel(amountMinor: number | null, currency: Currency): string {
  if (amountMinor == null) return "monto por confirmar";
  return formatMoney(amountMinor, currency);
}

/**
 * Ventanas T−3/T−1/T0 que debe tener una obligación con fecha.
 * Horizonte: mes actual + siguiente. Puro: quien llama sincroniza con la base.
 */
export function buildPaymentSchedule(
  target: MaterializeTarget,
  prefs: NotificationPrefs,
  todayYmd: string = bogotaDateIso(),
): UpsertAlertInput[] {
  let dueDay: number | null = null;
  let entityId: string;
  let label: string;
  let amountMinor: number | null;
  let currency: Currency;
  let satisfiedMonth: string | null;
  let fromPlan = false;

  if (target.entityType === "debt") {
    dueDay = target.entity.dueDay;
    entityId = target.entity.id;
    label = target.entity.label;
    if (
      target.plannedAmountMinor != null &&
      Number.isFinite(target.plannedAmountMinor) &&
      target.plannedAmountMinor > 0
    ) {
      amountMinor = Math.round(target.plannedAmountMinor);
      fromPlan = true;
    } else {
      amountMinor = target.entity.minPaymentMinor;
    }
    currency = target.entity.currency;
    satisfiedMonth = target.entity.satisfiedMonth;
    if (target.entity.archivedAt) return [];
  } else if (target.entityType === "subscription") {
    if (!target.entity.active) return [];
    dueDay = target.dueDay;
    entityId = target.entity.id;
    label = target.entity.label;
    amountMinor = target.entity.amountMinor;
    currency = target.entity.currency;
    satisfiedMonth = target.entity.satisfiedMonth;
  } else {
    dueDay = target.paymentDueDay;
    entityId = target.id;
    label = target.label;
    amountMinor = target.amountMinor;
    currency = target.currency;
    satisfiedMonth = target.satisfiedMonth;
  }

  if (dueDay == null || dueDay < 1 || dueDay > 31) return [];

  const dues = upcomingDueDates({
    dueDay,
    todayYmd,
    satisfiedMonth,
    horizonMonths: 2,
  });

  const schedule: UpsertAlertInput[] = [];
  const money = moneyLabel(amountMinor, currency);

  for (const due of dues) {
    for (const offset of PAYMENT_OFFSETS) {
      const firesAt = firesAtIso(due, offset, prefs.paymentHour);
      const fireDay = firesAt.slice(0, 10);
      // Solo ventanas futuras o de hoy (no materializar T−3 ya pasado sin sentido de entrega)
      if (fireDay < todayYmd) continue;

      const copy = OFFSET_COPY[offset](label, money, fromPlan);
      schedule.push({
        kind: "payment_due",
        priority: offset === "t0" ? "high" : "normal",
        title: copy.title,
        body: copy.body,
        dedupeKey: paymentDedupeKey(target.entityType, entityId, due, offset),
        firesAt,
        expiresAt: `${due}T23:59:59-05:00`,
        payload: {
          route: "obligaciones",
          entityType: target.entityType,
          entityId,
          amountMinor: amountMinor ?? undefined,
          currency,
          label,
          offset,
          dueDate: due,
          fromPlan: fromPlan || undefined,
          seed: fromPlan
            ? `Voy a pagar ${label} (${money}) según el plan`
            : `Quiero ver el pago de ${label}`,
        },
      });
    }
  }

  return schedule;
}

/** dueDay desde nextCharge YYYY-MM-DD, o null. */
export function dueDayFromNextCharge(nextCharge: string | null): number | null {
  if (!nextCharge || nextCharge.length < 10) return null;
  const day = Number(nextCharge.slice(8, 10));
  return Number.isFinite(day) && day >= 1 && day <= 31 ? day : null;
}
