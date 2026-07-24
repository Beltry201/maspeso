/** Carga el snapshot del plan de pagos desde ledger + cashflow. */
import { todayIso } from "@/lib/agent/environment";
import type { CashflowSnapshot } from "@/lib/cashflow";
import { listBankAccounts } from "@/lib/import/accounts";
import {
  listActiveDebts,
  listActiveGoals,
  listExchangeRates,
  loadLedgerSnapshot,
} from "@/lib/ledger";
import { DEFAULT_FX_RATES, type FxRates } from "@/lib/money";
import { computeMoneyPicture } from "@/lib/money-picture";
import {
  computePaymentPlan,
  type PaymentPlanSnapshot,
} from "@/lib/payment-plan";
import { getPaymentPlanRow } from "@/lib/payment-plan-store";
import type { PaymentStrategy } from "@/lib/types";

async function loadRates(): Promise<FxRates> {
  const stored = await listExchangeRates();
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

export async function loadPaymentPlanSnapshot(
  cashflow?: CashflowSnapshot | null,
): Promise<PaymentPlanSnapshot> {
  const [snap, stored, accounts, rates, debts, goals] = await Promise.all([
    loadLedgerSnapshot(),
    getPaymentPlanRow(),
    listBankAccounts(),
    loadRates(),
    listActiveDebts(),
    listActiveGoals(),
  ]);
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
