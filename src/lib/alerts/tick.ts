import { formatMoney, toCopMinor, type FxRates } from "../money";
import { loadLedgerSnapshot } from "../ledger";
import { loadPaymentPlanSnapshot } from "../payment-plan-load";
import type { Currency, Debt, Instrument, Subscription } from "../types";
import { bogotaDateIso, dueDateInMonth, parseYmd } from "./dates";
import { deliverDueAlerts } from "./deliver";
import {
  evaluateBalanceStale,
  materializeObligationDigest,
  subscriptionDueDay,
} from "./evaluators";
import { materializePaymentSchedule } from "./materialize";
import { loadNotificationPrefs } from "./prefs";

function flattenInstruments(
  accounts: Awaited<ReturnType<typeof loadLedgerSnapshot>>["accounts"],
): Instrument[] {
  return accounts.flatMap((a) =>
    a.instruments.map((i) => ({
      ...i,
    })),
  );
}

/** Montos del plan por deuda (solo si hay modo vivo/fijo y snapshot ok). */
async function plannedDebtAmounts(): Promise<
  Map<string, { amountMinor: number; currency: Currency }>
> {
  const plan = await loadPaymentPlanSnapshot();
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

/**
 * Rematerializa agenda de pagos + digest + stale + entrega due.
 * Llamar al boot, al focus (~15 min), tras mutar obligaciones o el plan.
 */
export async function runAlertsTick(): Promise<{ deliveredOs: number }> {
  const prefs = loadNotificationPrefs();
  const today = bogotaDateIso();
  const snap = await loadLedgerSnapshot();
  const instruments = flattenInstruments(snap.accounts);
  const plannedByDebt = await plannedDebtAmounts();

  for (const debt of snap.debts) {
    if (debt.archivedAt) continue;
    const planned = plannedByDebt.get(debt.id);
    await materializePaymentSchedule(
      {
        entityType: "debt",
        entity: debt,
        plannedAmountMinor: planned?.amountMinor ?? null,
      },
      prefs,
      today,
    );
  }

  for (const sub of snap.subscriptions) {
    const dueDay = subscriptionDueDay(sub);
    if (dueDay == null) continue;
    await materializePaymentSchedule(
      { entityType: "subscription", entity: sub, dueDay },
      prefs,
      today,
    );
  }

  for (const inst of instruments) {
    if (inst.kind !== "credit" || inst.paymentDueDay == null) continue;
    const linked = snap.debts.find((d) => d.instrumentId === inst.id);
    if (linked) continue;
    const account = snap.accounts.find((a) =>
      a.instruments.some((i) => i.id === inst.id),
    );
    await materializePaymentSchedule(
      {
        entityType: "credit",
        id: inst.id,
        label: inst.label,
        paymentDueDay: inst.paymentDueDay,
        amountMinor: null,
        currency: account?.currency ?? "COP",
        satisfiedMonth: null,
      },
      prefs,
      today,
    );
  }

  await materializeObligationDigest({
    debts: snap.debts,
    subscriptions: snap.subscriptions,
    prefs,
    todayYmd: today,
    formatTotal: (d, s, from, to) =>
      weekObligationsTotal(d, s, from, to, snap.rates, plannedByDebt),
  });

  await evaluateBalanceStale({ instruments, todayYmd: today });

  const delivered = await deliverDueAlerts();
  return { deliveredOs: delivered.osIds.length };
}

export async function rematerializeAllPaymentSchedules(): Promise<void> {
  await runAlertsTick();
}
