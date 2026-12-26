/** Carga el snapshot del plan de pagos desde ledger + cashflow. */
import { todayIso } from "@/lib/today";
import type { CashflowSnapshot } from "@/lib/cashflow";
import { loadLedgerSnapshot, type LedgerSnapshot } from "@/lib/ledger";
import { DEFAULT_FX_RATES, type FxRates } from "@/lib/money";
import { computeMoneyPicture } from "@/lib/money-picture";
import {
  computePaymentPlan,
  type PaymentPlanSnapshot,
} from "@/lib/payment-plan";
import { getPaymentPlanRow } from "@/lib/payment-plan-store";
import type { PaymentStrategy } from "@/lib/types";

function planRates(stored: LedgerSnapshot["exchangeRates"]): FxRates {
  const rates: FxRates = {
    USDCOP: DEFAULT_FX_RATES.USDCOP,
    MXNCOP: DEFAULT_FX_RATES.MXNCOP,
  };
  for (const r of stored) {
    if (r.pair === "USDCOP") rates.USDCOP = r.rate;
    if (r.pair === "MXNCOP") rates.MXNCOP = r.rate;
    if (r.pair === "USDMXN") rates.USDMXN = r.rate;
  }
  return rates;
}

function realExpenseCopThisMonth(
  cashflow: CashflowSnapshot | null,
  rates: FxRates,
): number | null {
  if (!cashflow) return null;
  const period = todayIso().slice(0, 7);
  const m = cashflow.months.find((x) => x.periodMonth === period);
  if (!m || m.expenseUsdCents <= 0) return null;
  const usdMajor = m.expenseUsdCents / 100;
  return Math.round(usdMajor * (rates.USDCOP ?? DEFAULT_FX_RATES.USDCOP));
}

/** `ledger`: snapshot ya cargado por quien llama, para no releer la base. */
export async function loadPaymentPlanSnapshot(
  cashflow?: CashflowSnapshot | null,
  ledger?: LedgerSnapshot,
): Promise<PaymentPlanSnapshot> {
  const [snap, stored] = await Promise.all([
    ledger ?? loadLedgerSnapshot(),
    getPaymentPlanRow(),
  ]);
  const { accounts, debts, goals } = snap;
  const rates = planRates(snap.exchangeRates);
  const picture = computeMoneyPicture({ ...snap, rates });

  const strategies: Record<string, PaymentStrategy | null> = {};
  for (const acc of accounts) {
    for (const inst of acc.instruments) {
      if (inst.kind === "credit") {
        strategies[inst.id] = inst.paymentStrategy;
      }
    }
  }

  return computePaymentPlan({
    debts,
    picture,
    goals,
    strategies,
    stored,
    rates,
    realExpenseCopThisMonth: realExpenseCopThisMonth(cashflow ?? null, rates),
  });
}
