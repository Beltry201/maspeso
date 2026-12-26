import { formatMoney, toCopMinor, type FxRates } from "../money";
import { loadLedgerSnapshot, type LedgerSnapshot } from "../ledger";
import { loadPaymentPlanSnapshot } from "../payment-plan-load";
import { coalesce } from "../single-flight";
import type { Currency, Debt, Subscription } from "../types";
import { bogotaDateIso, dueDateInMonth, parseYmd } from "./dates";
import { deliverDueAlerts } from "./deliver";
import {
  buildBalanceStaleAlerts,
  buildObligationDigest,
  subscriptionDueDay,
} from "./evaluators";
import { buildPaymentSchedule } from "./materialize";
import { loadNotificationPrefs } from "./prefs";
import { applyAlertSync, listActiveAlerts, listHandledAlertKeys } from "./store";
import { planAlertSync, type UpsertAlertInput } from "./sync-plan";
import type { AlertKind } from "./types";

/** Tipos que se recalculan completos en cada tick: lo que ya no aplica expira. */
const MANAGED_KINDS: readonly AlertKind[] = [
  "payment_due",
  "obligation_digest",
  "balance_stale",
];

/** Montos del plan por deuda (solo si hay modo vivo/fijo y snapshot ok). */
async function plannedDebtAmounts(
  snap: LedgerSnapshot,
): Promise<Map<string, { amountMinor: number; currency: Currency }>> {
  const plan = await loadPaymentPlanSnapshot(null, snap);
  if (plan.status !== "ok") return new Map();
  const map = new Map<string, { amountMinor: number; currency: Currency }>();
  for (const a of plan.allocations) {
    if (a.amountMinor > 0) {
      map.set(a.debtId, {
        amountMinor: a.amountMinor,
        currency: a.currency,
      });
    }
  }
  return map;
}

function weekObligationsTotal(
  debts: Debt[],
  subscriptions: Subscription[],
  from: string,
  to: string,
  rates: FxRates,
  plannedByDebt: Map<string, { amountMinor: number; currency: Currency }>,
): { count: number; totalLabel: string } {
  let count = 0;
  let totalCop = 0;

  const candidateMonths: { year: number; month: number }[] = [];
  const start = parseYmd(from);
  const end = parseYmd(to);
  candidateMonths.push({ year: start.year, month: start.month });
  if (end.month !== start.month || end.year !== start.year) {
    candidateMonths.push({ year: end.year, month: end.month });
  }

  for (const d of debts) {
    if (d.archivedAt || d.dueDay == null) continue;
    for (const { year, month } of candidateMonths) {
      const due = dueDateInMonth(year, month, d.dueDay);
      if (due < from || due > to) continue;
      if (d.satisfiedMonth === due.slice(0, 7)) continue;
      count += 1;
      const planned = plannedByDebt.get(d.id);
      const amount = planned?.amountMinor ?? d.minPaymentMinor ?? 0;
      const currency = planned?.currency ?? d.currency;
      totalCop += toCopMinor(amount, currency, rates);
      break;
    }
  }

  for (const s of subscriptions) {
    if (!s.active) continue;
    const day = subscriptionDueDay(s);
    if (day == null) continue;
    for (const { year, month } of candidateMonths) {
      const due = dueDateInMonth(year, month, day);
      if (due < from || due > to) continue;
      if (s.satisfiedMonth === due.slice(0, 7)) continue;
      count += 1;
      totalCop += toCopMinor(s.amountMinor, s.currency, rates);
      break;
    }
  }

  return {
    count,
    totalLabel:
      count === 0
        ? "Sin pagos esta semana"
        : `~${formatMoney(totalCop, "COP")} en total`,
  };
}

async function desiredAlerts(): Promise<UpsertAlertInput[]> {
  const prefs = loadNotificationPrefs();
  const today = bogotaDateIso();
  const snap = await loadLedgerSnapshot();
  const plannedByDebt = await plannedDebtAmounts(snap);
  const desired: UpsertAlertInput[] = [];

  for (const debt of snap.debts) {
    desired.push(
      ...buildPaymentSchedule(
        {
          entityType: "debt",
          entity: debt,
          plannedAmountMinor: plannedByDebt.get(debt.id)?.amountMinor ?? null,
        },
        prefs,
        today,
      ),
    );
  }

  for (const sub of snap.subscriptions) {
    const dueDay = subscriptionDueDay(sub);
    if (dueDay == null) continue;
    desired.push(
      ...buildPaymentSchedule(
        { entityType: "subscription", entity: sub, dueDay },
        prefs,
        today,
      ),
    );
  }

  const debtInstruments = new Set(snap.debts.map((d) => d.instrumentId));
  for (const account of snap.accounts) {
    for (const inst of account.instruments) {
      if (inst.kind !== "credit" || inst.paymentDueDay == null) continue;
      if (debtInstruments.has(inst.id)) continue;
      desired.push(
        ...buildPaymentSchedule(
          {
            entityType: "credit",
            id: inst.id,
            label: inst.label,
            paymentDueDay: inst.paymentDueDay,
            amountMinor: null,
            currency: account.currency,
            satisfiedMonth: null,
          },
          prefs,
          today,
        ),
      );
    }
  }

  desired.push(
    ...buildObligationDigest({
      debts: snap.debts,
      subscriptions: snap.subscriptions,
      prefs,
      todayYmd: today,
      formatTotal: (d, s, from, to) =>
        weekObligationsTotal(d, s, from, to, snap.rates, plannedByDebt),
    }),
    ...buildBalanceStaleAlerts({
      instruments: snap.accounts.flatMap((a) => a.instruments),
      todayYmd: today,
    }),
  );
  return desired;
}

/**
 * Recalcula agenda de pagos + digest + saldos viejos y entrega lo que toca hoy.
 * Llamar al boot, al volver a la app y tras mutar obligaciones o el plan. Las
 * llamadas simultáneas comparten corrida; si nada cambió no escribe nada.
 */
export const runAlertsTick = coalesce(
  async (): Promise<{ deliveredOs: number }> => {
    const [desired, active, handledKeys] = await Promise.all([
      desiredAlerts(),
      listActiveAlerts(),
      listHandledAlertKeys(MANAGED_KINDS),
    ]);
    await applyAlertSync(
      planAlertSync({
        active,
        handledKeys,
        desired,
        managedKinds: MANAGED_KINDS,
      }),
    );
    const delivered = await deliverDueAlerts();
    return { deliveredOs: delivered.osIds.length };
  },
);

export async function rematerializeAllPaymentSchedules(): Promise<void> {
  await runAlertsTick();
}
