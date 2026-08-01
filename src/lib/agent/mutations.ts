import { newId } from "../ids";
import {
  addContribution,
  addDebtPayment,
  addPastDebtInstallments,
  archiveDebt,
  archiveIncome,
  closeInvestment,
  createDebt,
  createGoal,
  createIncome,
  createInvestment,
  createSubscription,
  deactivateSubscription,
  getDebt,
  getGoal,
  getIncome,
  getInvestment,
  getSubscription,
  listActiveDebts,
  listActiveIncome,
  listActiveInvestments,
  listActiveSubscriptions,
  listExchangeRates,
  listGoals,
  setGoalPlan,
  setGoalStatus,
  updateCashOnHand,
  updateDebt,
  updateGoal,
  updateIncome,
  updateInvestment,
  updatePrimaryIncome,
  updateSubscription,
} from "../ledger";
import {
  listBankAccounts,
  updateInstrumentDeclaration,
} from "../import/accounts";
import { createManualLedgerEntry } from "../import/manual-entry";
import {
  convertMinor,
  DEFAULT_FX_RATES,
  formatMoney,
  type FxRates,
} from "../money";
import {
  hasUsableInterestNote,
  mergeInterestNote,
  paysInFull,
} from "../debt-free";
import type {
  BankAccountWithInstruments,
  Currency,
  Debt,
  DebtKind,
  EntryDirection,
  Goal,
  GoalStatus,
  IncomeCertainty,
  IncomeFrequency,
  IncomeKind,
  IncomeStream,
  Instrument,
  Investment,
  InvestmentKind,
  PaymentPlanMode,
  PaymentStrategy,
  Subscription,
  SubscriptionCycle,
} from "../types";
import { snapshotAllocationsForLock } from "../payment-plan";
import { loadPaymentPlanSnapshot } from "../payment-plan-load";
import {
  clearPaymentPlan,
  getPaymentPlanRow,
  lockPaymentPlan,
  setPaymentPlanLive,
  setPaymentPlanLivingBuffer,
  setPaymentPlanPriority,
} from "../payment-plan-store";
import { rematerializeAllPaymentSchedules } from "../alerts";

const INTEREST_NOTE_HINT =
  "interestNote no usable para el plan. Usa: '2.5% mensual', '28% EA', '0% mensual', 'sin interés', o interés fijo de contrato: 'interés fijo 22494 en 24 meses sobre 80000' (montos en unidades mayores, no centavos).";

/** Valida que la nota de tasa sea usable por debt-free / plan de pagos. */
function normalizeInterestNoteOrError(
  note: string | null | undefined,
): { ok: true; note: string | null | undefined } | { ok: false; error: string } {
  if (note === undefined) return { ok: true, note: undefined };
  if (note === null) return { ok: true, note: null };
  const trimmed = note.trim();
  if (!trimmed) return { ok: true, note: null };
  if (!hasUsableInterestNote(trimmed)) {
    return { ok: false, error: INTEREST_NOTE_HINT };
  }
  return { ok: true, note: trimmed };
}

/** Acción atómica sobre el ledger (Plano A). Nunca se aplica sola: requiere confirmación. */
export type MutationAction =
  | {
      op: "update_income";
      /** Si falta, actualiza el ingreso principal (compat). */
      id?: string;
      label?: string;
      amountMinor: number;
      frequency?: IncomeFrequency;
      currency?: Currency;
      kind?: IncomeKind;
      certainty?: IncomeCertainty;
      dueDay?: number | null;
    }
  | {
      op: "create_income";
      label: string;
      amountMinor: number;
      frequency?: IncomeFrequency;
      currency?: Currency;
      kind?: IncomeKind;
      certainty?: IncomeCertainty;
      dueDay?: number | null;
    }
  | { op: "archive_income"; id: string }
  | {
      op: "update_cash";
      amountMinor: number | null;
      currency?: Currency | null;
    }
  | {
      op: "create_debt";
      label: string;
      balanceMinor: number;
      kind?: DebtKind;
      minPaymentMinor?: number | null;
      currency?: Currency;
      /** Saldo original al abrir la deuda; default = balanceMinor. */
      originalBalanceMinor?: number | null;
      /** Tasa en texto libre: "2.5% mensual", "28% EA", "sin interés". */
      interestNote?: string | null;
      dueDay?: number | null;
    }
  | {
      op: "update_debt";
      id: string;
      label?: string;
      balanceMinor?: number;
      originalBalanceMinor?: number | null;
      minPaymentMinor?: number | null;
      currency?: Currency;
      /** Tasa en texto libre: "2.5% mensual", "28% EA", "sin interés". */
      interestNote?: string | null;
      dueDay?: number | null;
    }
  | { op: "archive_debt"; id: string }
  | {
      /** Registra una cuota pagada (pasada o del mes). */
      op: "add_debt_payment";
      id: string;
      amountMinor?: number | null;
      /** YYYY-MM de la cuota. Default: mes actual. */
      periodMonth?: string;
      /** Si true, resta amountMinor del saldo actual. */
      applyToBalance?: boolean;
      note?: string;
    }
  | {
      /** Registra N cuotas históricas sin monto (ej. "ya pagué 5"). */
      op: "add_past_installments";
      id: string;
      count: number;
      /** YYYY-MM de la última cuota; default = mes anterior. */
      lastPeriodMonth?: string;
      note?: string;
    }
  | {
      op: "create_subscription";
      label: string;
      amountMinor: number;
      cycle?: SubscriptionCycle;
      currency?: Currency;
    }
  | {
      op: "update_subscription";
      id: string;
      label?: string;
      amountMinor?: number;
      currency?: Currency;
      cycle?: SubscriptionCycle;
    }
  | { op: "deactivate_subscription"; id: string }
  | {
      op: "create_goal";
      title: string;
      targetAmountMinor: number;
      currency?: Currency;
      /** ISO YYYY-MM-DD */
      deadline?: string | null;
    }
  | {
      op: "update_goal";
      id: string;
      title?: string;
      targetAmountMinor?: number;
      deadline?: string | null;
      currency?: Currency;
    }
  | { op: "set_goal_plan"; id: string; planMonthlyMinor: number | null }
  | { op: "add_contribution"; id: string; amountMinor: number; note?: string }
  | { op: "set_goal_status"; id: string; status: GoalStatus }
  | {
      /** Cajita remunerada o CDT (docs/domains/investments.md). */
      op: "create_investment";
      label: string;
      kind: Extract<InvestmentKind, "savings_pocket" | "cdt">;
      principalMinor: number;
      currency?: Currency;
      provider?: string | null;
      /** Tasa E.A. en % (12.5 = 12,5% E.A.). */
      annualRatePct?: number | null;
      /** YYYY-MM-DD */
      openedAt?: string | null;
      /** Solo CDT: YYYY-MM-DD */
      maturesAt?: string | null;
      autoRenew?: boolean;
    }
  | {
      op: "update_investment";
      id: string;
      label?: string;
      principalMinor?: number;
      currency?: Currency;
      provider?: string | null;
      annualRatePct?: number | null;
      openedAt?: string | null;
      maturesAt?: string | null;
      autoRenew?: boolean;
    }
  | {
      /** Retiro o vencimiento: la inversión sale de la foto. */
      op: "close_investment";
      id: string;
    }
  | {
      /** Registra un movimiento real en el historial (transferencia, compra, pago). */
      op: "add_movement";
      label: string;
      amountMinor: number;
      direction: EntryDirection;
      /** id de instrumento o "banco instrumento"; null = efectivo. */
      instrumentId?: string | null;
      /** Moneda del movimiento. Con instrumento se fuerza a la de la cuenta. */
      currency?: Currency;
      /** YYYY-MM-DD; default hoy. */
      bookedAt?: string;
    }
  | {
      op: "set_instrument_balance";
      /** id de instrumento, o referencia tipo "Bancolombia débito". */
      id: string;
      balanceMinor: number | null;
      /**
       * Moneda del balanceMinor que envía el agente.
       * Si difiere de la cuenta, se convierte a la moneda de la cuenta.
       * Obligatoria cuando la cuenta no es COP.
       */
      currency?: Currency;
      /** Día 1–31 del próximo pago (crédito). */
      paymentDueDay?: number | null;
      /** Día 1–31 de corte del extracto (crédito). */
      statementCloseDay?: number | null;
      /** Nombre comercial de la tarjeta. */
      productLabel?: string | null;
      /** Tasas, beneficios y contexto del producto (tras webSearch). */
      productContext?: string | null;
      /** Crédito: cómo la paga — minimum | full (la deja en 0) | agent (sugerir monto). */
      paymentStrategy?: PaymentStrategy | null;
    }
  | {
      /**
       * Plan de pagos. mode null = volver a elegir; omitir mode conserva el actual.
       * priorityDebtIds: orden de ataque del usuario (antes del avalanche). [] limpia.
       * paymentOverrides: sube/baja la cuota mínima de esas deudas y recalcula el plan.
       */
      op: "upsert_payment_plan";
      mode?: PaymentPlanMode | null;
      priorityDebtIds?: string[];
      paymentOverrides?: Array<{
        id: string;
        amountMinor: number;
        currency?: Currency;
      }>;
      /** Reserva mensual COP para vivir; null = volver al default (50% de lo libre). */
      livingBufferCop?: number | null;
    };

export type PendingChange = {
  id: string;
  summary: string;
  action: MutationAction;
  /** Si nació de una recomendación tipada. */
  recommendationId?: string;
  status: "pending" | "applied" | "dismissed";
};

export type MutationResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

const FREQ = new Set(["weekly", "biweekly", "monthly", "irregular"]);
const DEBT_KIND = new Set(["credit_card", "student", "consumer", "other"]);
const INCOME_KIND = new Set([
  "salary",
  "freelance",
  "assets",
  "bonus",
  "other",
]);
const CERTAINTY = new Set(["certain", "likely", "variable"]);
const CYCLE = new Set(["weekly", "monthly", "yearly"]);
const CURRENCY = new Set(["COP", "USD", "MXN"]);
const GOAL_STATUS = new Set(["active", "paused", "completed"]);
const PAYMENT_STRATEGY = new Set(["minimum", "full", "agent"]);
/** equity reservado: sin mutaciones en Fase 5. */
const INVESTMENT_KIND = new Set(["savings_pocket", "cdt"]);

/**
 * Minúsculas sin tildes/diacríticos, para matching tolerante:
 * "Matrícula Tec" == "matricula tec". El LLM y el usuario no siempre
 * coinciden en ortografía.
 */
function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Resuelve ingreso por UUID o por nombre. */
export async function findIncome(ref: string): Promise<IncomeStream | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getIncome(trimmed);
  if (byId) return byId;

  const incomes = await listActiveIncome();
  const needle = fold(trimmed);
  const exact = incomes.find((i) => fold(i.label) === needle);
  if (exact) return exact;
  const partial = incomes.find(
    (i) =>
      fold(i.label).includes(needle) || needle.includes(fold(i.label)),
  );
  return partial ?? null;
}

async function findIncomeInText(
  text?: string | null,
): Promise<IncomeStream | null> {
  if (!text?.trim()) return null;
  const incomes = await listActiveIncome();
  const hay = fold(text);
  return incomes.find((i) => hay.includes(fold(i.label))) ?? null;
}

/** Resuelve deuda por UUID o por nombre (el LLM a menudo manda el label). */
export async function findDebt(ref: string): Promise<Debt | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getDebt(trimmed);
  if (byId) return byId;

  const debts = await listActiveDebts();
  const needle = fold(trimmed);
  const exact = debts.find((d) => fold(d.label) === needle);
  if (exact) return exact;
  const partial = debts.find(
    (d) =>
      fold(d.label).includes(needle) || needle.includes(fold(d.label)),
  );
  return partial ?? null;
}

export async function findSubscription(
  ref: string,
): Promise<Subscription | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getSubscription(trimmed);
  if (byId) return byId;

  const subs = await listActiveSubscriptions();
  const needle = fold(trimmed);
  const exact = subs.find((s) => fold(s.label) === needle);
  if (exact) return exact;
  const partial = subs.find(
    (s) =>
      fold(s.label).includes(needle) || needle.includes(fold(s.label)),
  );
  return partial ?? null;
}

/** Si el UUID falló, busca en el texto del summary (ej. "Actualizar saldo de Préstamo Ro"). */
async function findDebtInText(text?: string | null): Promise<Debt | null> {
  if (!text?.trim()) return null;
  const debts = await listActiveDebts();
  const hay = fold(text);
  // Preferir el nombre más largo que aparezca (evita matches cortos)
  const hits = debts
    .filter((d) => hay.includes(fold(d.label)))
    .sort((a, b) => b.label.length - a.label.length);
  return hits[0] ?? null;
}

async function findSubInText(text?: string | null): Promise<Subscription | null> {
  if (!text?.trim()) return null;
  const subs = await listActiveSubscriptions();
  const hay = fold(text);
  const hits = subs
    .filter((s) => hay.includes(fold(s.label)))
    .sort((a, b) => b.label.length - a.label.length);
  return hits[0] ?? null;
}

/** Resuelve meta por UUID o por título (exacto → parcial). */
export async function findGoal(ref: string): Promise<Goal | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getGoal(trimmed);
  if (byId) return byId;

  const goals = await listGoals();
  const needle = fold(trimmed);
  const exact = goals.find((g) => fold(g.title) === needle);
  if (exact) return exact;
  const partial = goals.find(
    (g) =>
      fold(g.title).includes(needle) || needle.includes(fold(g.title)),
  );
  return partial ?? null;
}

async function findGoalInText(text?: string | null): Promise<Goal | null> {
  if (!text?.trim()) return null;
  const goals = await listGoals();
  const hay = fold(text);
  const hits = goals
    .filter((g) => hay.includes(fold(g.title)))
    .sort((a, b) => b.title.length - a.title.length);
  return hits[0] ?? null;
}

/** Resuelve inversión por UUID o por nombre (exacto → parcial). */
export async function findInvestment(ref: string): Promise<Investment | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getInvestment(trimmed);
  if (byId) return byId;

  const investments = await listActiveInvestments();
  const needle = fold(trimmed);
  const exact = investments.find((i) => fold(i.label) === needle);
  if (exact) return exact;
  const partial = investments.find(
    (i) =>
      fold(i.label).includes(needle) || needle.includes(fold(i.label)),
  );
  return partial ?? null;
}

async function findInvestmentInText(
  text?: string | null,
): Promise<Investment | null> {
  if (!text?.trim()) return null;
  const investments = await listActiveInvestments();
  const hay = fold(text);
  const hits = investments
    .filter((i) => hay.includes(fold(i.label)))
    .sort((a, b) => b.label.length - a.label.length);
  return hits[0] ?? null;
}

type InstrumentHit = {
  instrument: Instrument;
  account: BankAccountWithInstruments;
};

/** Todos los instrumentos activos con su cuenta. */
async function listAllInstruments(): Promise<InstrumentHit[]> {
  const accounts = await listBankAccounts();
  return accounts.flatMap((account) =>
    account.instruments.map((instrument) => ({ instrument, account })),
  );
}

function instrumentDisplay(hit: InstrumentHit): string {
  return `${hit.account.institution} · ${hit.instrument.label}`;
}

async function loadFxRates(): Promise<FxRates> {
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

/** Resuelve instrumento por UUID o por texto ("Bancolombia", "Nequi débito"). */
async function findInstrument(ref: string): Promise<InstrumentHit | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const hits = await listAllInstruments();

  const byId = hits.find((h) => h.instrument.id === trimmed);
  if (byId) return byId;

  const needle = fold(trimmed);
  const scored = hits
    .map((h) => {
      const inst = fold(h.account.institution);
      const label = fold(h.instrument.label);
      const full = `${inst} ${label}`;
      let score = 0;
      if (needle === full || full === needle) score = 3;
      else if (needle.includes(inst) && needle.includes(label)) score = 3;
      else if (needle.includes(inst) || inst.includes(needle)) score = 2;
      else if (needle.includes(label) || label.includes(needle)) score = 1;
      return { h, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored[0]?.h ?? null;
}

/**
 * Reescribe la acción con ids reales del ledger.
 * Evita "Deuda no encontrada" cuando el modelo inventa el UUID.
 */
export async function canonicalizeMutation(
  action: MutationAction,
  hint?: string | null,
): Promise<{ ok: true; action: MutationAction } | { ok: false; error: string }> {
  switch (action.op) {
    case "update_income": {
      // Sin id/label → ingreso principal (compat onboarding / "actualiza mi ingreso").
      if (!action.id?.trim() && !action.label?.trim()) {
        return { ok: true, action };
      }
      const income =
        (action.id ? await findIncome(action.id) : null) ??
        (action.label ? await findIncome(action.label) : null) ??
        (await findIncomeInText(hint)) ??
        (action.label ? await findIncomeInText(action.label) : null);
      if (!income) {
        const names = (await listActiveIncome())
          .map((i) => i.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Ingreso no encontrado. Activos: ${names}. Para uno NUEVO usa create_income.`
            : "No hay ingresos activos. Usa create_income.",
        };
      }
      const byExactId = action.id ? await getIncome(action.id) : null;
      const renaming =
        !!action.label &&
        action.label.toLowerCase() !== income.label.toLowerCase() &&
        !!byExactId;
      return {
        ok: true,
        action: {
          ...action,
          id: income.id,
          label: renaming ? action.label : undefined,
        },
      };
    }
    case "archive_income": {
      const income =
        (await findIncome(action.id)) ?? (await findIncomeInText(hint));
      if (!income) {
        const names = (await listActiveIncome())
          .map((i) => i.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Ingreso no encontrado. Activos: ${names}.`
            : "No hay ingresos activos.",
        };
      }
      return { ok: true, action: { ...action, id: income.id } };
    }
    case "update_debt": {
      const debt =
        (await findDebt(action.id)) ??
        (action.label ? await findDebt(action.label) : null) ??
        (await findDebtInText(hint)) ??
        (await findDebtInText(action.label));
      if (!debt) {
        const names = (await listActiveDebts()).map((d) => d.label).join(", ");
        return {
          ok: false,
          error: names
            ? `Deuda no encontrada. Activas: ${names}. Usa id de listDebts o el nombre exacto.`
            : "No hay deudas activas para actualizar.",
        };
      }
      const byExactId = await getDebt(action.id);
      const renaming =
        !!action.label &&
        action.label.toLowerCase() !== debt.label.toLowerCase() &&
        !!byExactId;
      return {
        ok: true,
        action: {
          ...action,
          id: debt.id,
          label: renaming ? action.label : undefined,
        },
      };
    }
    case "archive_debt": {
      const debt =
        (await findDebt(action.id)) ?? (await findDebtInText(hint));
      if (!debt) {
        const names = (await listActiveDebts()).map((d) => d.label).join(", ");
        return {
          ok: false,
          error: names
            ? `Deuda no encontrada. Activas: ${names}.`
            : "No hay deudas activas.",
        };
      }
      return { ok: true, action: { ...action, id: debt.id } };
    }
    case "add_debt_payment":
    case "add_past_installments": {
      const debt =
        (await findDebt(action.id)) ?? (await findDebtInText(hint));
      if (!debt) {
        const names = (await listActiveDebts()).map((d) => d.label).join(", ");
        return {
          ok: false,
          error: names
            ? `Deuda no encontrada. Activas: ${names}.`
            : "No hay deudas activas.",
        };
      }
      return { ok: true, action: { ...action, id: debt.id } };
    }
    case "update_subscription": {
      const sub =
        (await findSubscription(action.id)) ??
        (action.label ? await findSubscription(action.label) : null) ??
        (await findSubInText(hint)) ??
        (await findSubInText(action.label));
      if (!sub) {
        const names = (await listActiveSubscriptions())
          .map((s) => s.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Suscripción no encontrada. Activas: ${names}.`
            : "No hay suscripciones activas.",
        };
      }
      const byExactId = await getSubscription(action.id);
      const renaming =
        !!action.label &&
        action.label.toLowerCase() !== sub.label.toLowerCase() &&
        !!byExactId;
      return {
        ok: true,
        action: {
          ...action,
          id: sub.id,
          label: renaming ? action.label : undefined,
        },
      };
    }
    case "deactivate_subscription": {
      const sub =
        (await findSubscription(action.id)) ?? (await findSubInText(hint));
      if (!sub) {
        const names = (await listActiveSubscriptions())
          .map((s) => s.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Suscripción no encontrada. Activas: ${names}.`
            : "No hay suscripciones activas.",
        };
      }
      return { ok: true, action: { ...action, id: sub.id } };
    }
    case "update_goal": {
      // No resolver por hint del chat: eso convertía "nueva meta" en update de la vieja.
      const byId = await getGoal(action.id);
      const byTitle = action.title ? await findGoal(action.title) : null;
      const goal = byId ?? (await findGoal(action.id)) ?? byTitle;
      if (!goal) {
        const names = (await listGoals()).map((g) => g.title).join(", ");
        return {
          ok: false,
          error: names
            ? `Meta no encontrada. Activas: ${names}. Para una meta NUEVA usa op create_goal (no update_goal).`
            : "No hay metas. Usa create_goal para la primera.",
        };
      }
      const renaming =
        !!action.title &&
        action.title.toLowerCase() !== goal.title.toLowerCase() &&
        !!byId;
      return {
        ok: true,
        action: {
          ...action,
          id: goal.id,
          title: renaming ? action.title : undefined,
        },
      };
    }
    case "set_goal_plan":
    case "add_contribution":
    case "set_goal_status": {
      const goal =
        (await findGoal(action.id)) ?? (await findGoalInText(hint));
      if (!goal) {
        const names = (await listGoals()).map((g) => g.title).join(", ");
        return {
          ok: false,
          error: names
            ? `Meta no encontrada. Existen: ${names}. Usa id de listGoals o el título exacto.`
            : "No hay metas creadas todavía.",
        };
      }
      return { ok: true, action: { ...action, id: goal.id } };
    }
    case "update_investment":
    case "close_investment": {
      const inv =
        (await findInvestment(action.id)) ??
        (action.op === "update_investment" && action.label
          ? await findInvestment(action.label)
          : null) ??
        (await findInvestmentInText(hint));
      if (!inv) {
        const names = (await listActiveInvestments())
          .map((i) => i.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Inversión no encontrada. Activas: ${names}. Para una NUEVA usa create_investment.`
            : "No hay inversiones activas. Usa create_investment.",
        };
      }
      if (action.op === "close_investment") {
        return { ok: true, action: { ...action, id: inv.id } };
      }
      const byExactId = await getInvestment(action.id);
      const renaming =
        !!action.label &&
        action.label.toLowerCase() !== inv.label.toLowerCase() &&
        !!byExactId;
      return {
        ok: true,
        action: {
          ...action,
          id: inv.id,
          label: renaming ? action.label : undefined,
        },
      };
    }
    case "add_movement": {
      // Sin instrumento = efectivo; no hay nada que resolver.
      if (action.instrumentId == null) {
        return { ok: true, action: { ...action, instrumentId: null } };
      }
      const hit = await findInstrument(action.instrumentId);
      if (!hit) {
        const names = (await listAllInstruments())
          .map(instrumentDisplay)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Cuenta no encontrada. Disponibles: ${names}. Usa el id de listAccounts, "banco instrumento", o null para efectivo.`
            : "No hay cuentas de banco. Usa instrumentId null (efectivo) o crea la cuenta primero.",
        };
      }
      // El movimiento vive en la moneda de la cuenta.
      return {
        ok: true,
        action: {
          ...action,
          instrumentId: hit.instrument.id,
          currency: hit.account.currency,
        },
      };
    }
    case "set_instrument_balance": {
      const hit =
        (await findInstrument(action.id)) ??
        (hint ? await findInstrument(hint) : null);
      if (!hit) {
        const names = (await listAllInstruments())
          .map(instrumentDisplay)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Cuenta no encontrada. Disponibles: ${names}. Usa el id de listAccounts o "banco instrumento".`
            : "No hay cuentas de banco registradas. El usuario las crea al importar extractos.",
        };
      }
      const accountCcy = hit.account.currency;
      const dayOrNull = (v: number | null | undefined) => {
        if (v === undefined) return undefined;
        if (v === null) return null;
        if (!Number.isInteger(v) || v < 1 || v > 31) return undefined;
        return v;
      };
      const paymentDueDay = dayOrNull(action.paymentDueDay);
      const statementCloseDay = dayOrNull(action.statementCloseDay);
      if (action.balanceMinor == null) {
        return {
          ok: true,
          action: {
            ...action,
            id: hit.instrument.id,
            currency: accountCcy,
            paymentDueDay:
              paymentDueDay !== undefined
                ? paymentDueDay
                : action.paymentDueDay,
            statementCloseDay:
              statementCloseDay !== undefined
                ? statementCloseDay
                : action.statementCloseDay,
          },
        };
      }
      // Cuenta FX: currency obligatoria — evita guardar el equivalente COP como si fueran centavos MXN/USD.
      if (!action.currency && accountCcy !== "COP") {
        return {
          ok: false,
          error: `La cuenta ${instrumentDisplay(hit)} está en ${accountCcy}. Pasa balanceMinor en centavos de ${accountCcy} con currency:"${accountCcy}" (ej. 81.37 MXN → balanceMinor:8137, currency:"MXN"), O el equivalente en COP con currency:"COP" (el sistema convierte). NUNCA pases el equivalente COP sin currency:"COP".`,
        };
      }
      const fromCcy = action.currency ?? accountCcy;
      let balanceMinor = action.balanceMinor;
      if (fromCcy !== accountCcy) {
        const rates = await loadFxRates();
        balanceMinor = convertMinor(
          action.balanceMinor,
          fromCcy,
          accountCcy,
          rates,
        );
      }
      return {
        ok: true,
        action: {
          ...action,
          id: hit.instrument.id,
          balanceMinor,
          currency: accountCcy,
          paymentDueDay:
            paymentDueDay !== undefined ? paymentDueDay : action.paymentDueDay,
          statementCloseDay:
            statementCloseDay !== undefined
              ? statementCloseDay
              : action.statementCloseDay,
        },
      };
    }
    default:
      return { ok: true, action };
  }
}

export function describeMutation(action: MutationAction): string {
  switch (action.op) {
    case "update_income": {
      const ccy = action.currency ?? "COP";
      const name = action.label ? ` "${action.label}"` : "";
      return `Ingreso${name} → ${formatMoney(action.amountMinor, ccy)}${
        action.frequency ? ` (${action.frequency})` : ""
      }`;
    }
    case "create_income": {
      const ccy = action.currency ?? "COP";
      return `Sumar ingreso "${action.label}" · ${formatMoney(action.amountMinor, ccy)}`;
    }
    case "archive_income":
      return "Quitar ingreso de la foto";
    case "update_cash":
      if (action.amountMinor == null) return "Borrar liquidez a mano";
      return `Liquidez → ${formatMoney(action.amountMinor, action.currency ?? "COP")}`;
    case "create_debt": {
      const ccy = action.currency ?? "COP";
      return `Sumar deuda "${action.label}" · ${formatMoney(action.balanceMinor, ccy)}`;
    }
    case "update_debt": {
      const ccy = action.currency ?? "COP";
      const bits = [
        action.balanceMinor != null
          ? `saldo ${formatMoney(action.balanceMinor, ccy)}`
          : null,
        action.minPaymentMinor != null
          ? `cuota ${formatMoney(action.minPaymentMinor, ccy)}`
          : null,
        action.interestNote ? `tasa ${action.interestNote}` : null,
        action.dueDay != null ? `paga día ${action.dueDay}` : null,
        action.currency ? action.currency : null,
        action.label ? `nombre "${action.label}"` : null,
      ].filter(Boolean);
      return `Actualizar deuda${bits.length ? `: ${bits.join(" · ")}` : ""}`;
    }
    case "archive_debt":
      return "Quitar deuda de la foto";
    case "add_debt_payment": {
      const period = action.periodMonth ?? "este mes";
      if (action.amountMinor == null) {
        return `Registrar cuota de ${period} (sin monto)`;
      }
      return `Registrar pago ${formatMoney(action.amountMinor, "COP")} · ${period}${
        action.applyToBalance ? " (baja saldo)" : ""
      }`;
    }
    case "add_past_installments":
      return `Registrar ${action.count} cuota${action.count === 1 ? "" : "s"} ya pagada${action.count === 1 ? "" : "s"}`;
    case "create_subscription": {
      const ccy = action.currency ?? "COP";
      return `Sumar fijo "${action.label}" · ${formatMoney(action.amountMinor, ccy)}`;
    }
    case "update_subscription":
      return "Actualizar suscripción";
    case "deactivate_subscription":
      return "Quitar suscripción de fijos";
    case "create_goal":
      return `Crear meta "${action.title}" · ${formatMoney(action.targetAmountMinor, action.currency ?? "COP")}${
        action.deadline ? ` · para ${action.deadline}` : ""
      }`;
    case "update_goal": {
      const ccy = action.currency ?? "COP";
      const bits = [
        action.targetAmountMinor != null
          ? `target ${formatMoney(action.targetAmountMinor, ccy)}`
          : null,
        action.deadline !== undefined
          ? action.deadline
            ? `fecha ${action.deadline}`
            : "sin fecha"
          : null,
        action.currency ? action.currency : null,
        action.title ? `nombre "${action.title}"` : null,
      ].filter(Boolean);
      return `Actualizar meta${bits.length ? `: ${bits.join(" · ")}` : ""}`;
    }
    case "set_goal_plan":
      return action.planMonthlyMinor == null
        ? "Quitar plan de aportes"
        : `Plan: ahorrar ${formatMoney(action.planMonthlyMinor, "COP")}/mes`;
    case "add_contribution":
      return `Aportar ${formatMoney(action.amountMinor, "COP")} a la meta`;
    case "set_goal_status": {
      const label =
        action.status === "paused"
          ? "Pausar meta"
          : action.status === "completed"
            ? "Marcar meta cumplida"
            : "Reactivar meta";
      return label;
    }
    case "create_investment": {
      const ccy = action.currency ?? "COP";
      const kindLabel = action.kind === "cdt" ? "CDT" : "Cajita";
      const bits = [
        formatMoney(action.principalMinor, ccy),
        action.annualRatePct != null ? `${action.annualRatePct}% E.A.` : null,
        action.maturesAt ? `vence ${action.maturesAt}` : null,
      ].filter(Boolean);
      return `Sumar ${kindLabel} "${action.label}" · ${bits.join(" · ")}`;
    }
    case "update_investment": {
      const ccy = action.currency ?? "COP";
      const bits = [
        action.principalMinor != null
          ? `saldo ${formatMoney(action.principalMinor, ccy)}`
          : null,
        action.annualRatePct !== undefined
          ? action.annualRatePct == null
            ? "sin tasa"
            : `tasa ${action.annualRatePct}% E.A.`
          : null,
        action.maturesAt !== undefined
          ? action.maturesAt
            ? `vence ${action.maturesAt}`
            : "sin vencimiento"
          : null,
        action.autoRenew !== undefined
          ? action.autoRenew
            ? "renueva sola"
            : "sin renovación automática"
          : null,
        action.label ? `nombre "${action.label}"` : null,
      ].filter(Boolean);
      return `Actualizar inversión${bits.length ? `: ${bits.join(" · ")}` : ""}`;
    }
    case "close_investment":
      return "Cerrar inversión (retiro o vencimiento)";
    case "add_movement": {
      const verb = action.direction === "in" ? "Entra" : "Sale";
      return `${verb} ${formatMoney(action.amountMinor, action.currency ?? "COP")} · "${action.label}"${
        action.bookedAt ? ` · ${action.bookedAt}` : ""
      }`;
    }
    case "set_instrument_balance": {
      if (action.balanceMinor == null && !action.productLabel) {
        return "Borrar saldo / deuda de la cuenta";
      }
      const bits = [
        action.balanceMinor != null
          ? formatMoney(action.balanceMinor, action.currency ?? "COP")
          : null,
        action.paymentDueDay != null
          ? `pago día ${action.paymentDueDay}`
          : null,
        action.statementCloseDay != null
          ? `corte día ${action.statementCloseDay}`
          : null,
        action.productLabel ? action.productLabel : null,
        action.paymentStrategy === "full"
          ? "la deja en 0"
          : action.paymentStrategy === "minimum"
            ? "paga la mínima"
            : action.paymentStrategy === "agent"
              ? "el agente sugiere el pago"
              : null,
      ].filter(Boolean);
      return bits.length
        ? `Cuenta → ${bits.join(" · ")}`
        : "Actualizar cuenta";
    }
    case "upsert_payment_plan": {
      const bits: string[] = [];
      if (action.mode === "live") bits.push("modo vivo");
      else if (action.mode === "fixed") bits.push("modo fijo");
      else if (action.mode === null) bits.push("quitar modo");
      if (action.priorityDebtIds) {
        bits.push(
          action.priorityDebtIds.length === 0
            ? "sin prioridad manual"
            : `prioridad: ${action.priorityDebtIds.join(", ")}`,
        );
      }
      if (action.paymentOverrides?.length) {
        bits.push(
          `cuotas: ${action.paymentOverrides
            .map((o) => formatMoney(o.amountMinor, o.currency ?? "COP"))
            .join(", ")}`,
        );
      }
      if (action.livingBufferCop !== undefined) {
        bits.push(
          action.livingBufferCop == null
            ? "reserva vivir: default"
            : `reserva vivir: ${formatMoney(action.livingBufferCop, "COP")}`,
        );
      }
      return bits.length
        ? `Plan de pagos → ${bits.join(" · ")}`
        : "Actualizar plan de pagos";
    }
  }
}

export async function applyMutation(
  action: MutationAction,
  hint?: string | null,
): Promise<MutationResult> {
  try {
    const resolved = await canonicalizeMutation(action, hint);
    if (!resolved.ok) return resolved;
    const act = resolved.action;

    switch (act.op) {
      case "update_income": {
        if (act.amountMinor <= 0) {
          return { ok: false, error: "Monto de ingreso inválido" };
        }
        const ccy = act.currency ?? "COP";
        if (act.id) {
          await updateIncome(act.id, {
            label: act.label,
            amountMinor: act.amountMinor,
            frequency: act.frequency,
            currency: act.currency,
            kind: act.kind,
            certainty: act.certainty,
            dueDay: act.dueDay,
          });
        } else {
          await updatePrimaryIncome({
            amountMinor: act.amountMinor,
            frequency: act.frequency,
            currency: act.currency,
          });
        }
        return {
          ok: true,
          message: `Ingreso actualizado a ${formatMoney(act.amountMinor, ccy)}.`,
        };
      }
      case "create_income": {
        if (!act.label.trim() || act.amountMinor <= 0) {
          return { ok: false, error: "Ingreso inválido" };
        }
        const ccy = act.currency ?? "COP";
        await createIncome({
          label: act.label.trim(),
          amountMinor: act.amountMinor,
          currency: ccy,
          frequency: act.frequency ?? "monthly",
          kind: act.kind ?? "other",
          certainty: act.certainty ?? "certain",
          dueDay: act.dueDay ?? null,
        });
        return {
          ok: true,
          message: `Ingreso "${act.label.trim()}" registrado (${formatMoney(act.amountMinor, ccy)}).`,
        };
      }
      case "archive_income": {
        await archiveIncome(act.id);
        return { ok: true, message: "Ingreso quitado de la foto." };
      }
      case "update_cash": {
        if (act.amountMinor != null && act.amountMinor < 0) {
          return { ok: false, error: "Liquidez inválida" };
        }
        await updateCashOnHand(
          act.amountMinor,
          act.amountMinor == null ? null : (act.currency ?? "COP"),
        );
        return {
          ok: true,
          message:
            act.amountMinor == null
              ? "Liquidez borrada."
              : `Liquidez actualizada a ${formatMoney(act.amountMinor, act.currency ?? "COP")}.`,
        };
      }
      case "create_debt": {
        if (!act.label.trim() || act.balanceMinor <= 0) {
          return { ok: false, error: "Deuda incompleta" };
        }
        const noteNorm = normalizeInterestNoteOrError(act.interestNote);
        if (!noteNorm.ok) return noteNorm;
        const debt = await createDebt({
          label: act.label.trim(),
          kind: act.kind ?? "consumer",
          balanceMinor: act.balanceMinor,
          currency: act.currency ?? "COP",
          minPaymentMinor: act.minPaymentMinor ?? null,
          originalBalanceMinor: act.originalBalanceMinor ?? null,
          interestNote: noteNorm.note ?? null,
          dueDay: act.dueDay ?? null,
        });
        return {
          ok: true,
          message: `Deuda "${debt.label}" sumada (${formatMoney(debt.balanceMinor, debt.currency)}).`,
        };
      }
      case "update_debt": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        const noteNorm = normalizeInterestNoteOrError(act.interestNote);
        if (!noteNorm.ok) return noteNorm;
        const mergedNote =
          noteNorm.note === undefined
            ? undefined
            : mergeInterestNote(current.interestNote, noteNorm.note ?? null);
        await updateDebt(act.id, {
          label: act.label,
          balanceMinor: act.balanceMinor,
          originalBalanceMinor: act.originalBalanceMinor,
          minPaymentMinor: act.minPaymentMinor,
          currency: act.currency,
          interestNote: mergedNote,
          dueDay: act.dueDay,
        });
        // Alinear instrumento: "paga el total" / cuota 0 en tarjeta → strategy full.
        if (current.instrumentId) {
          const noteAfter =
            mergedNote !== undefined ? mergedNote : current.interestNote;
          const minAfter =
            act.minPaymentMinor !== undefined
              ? act.minPaymentMinor
              : current.minPaymentMinor;
          if (
            paysInFull(noteAfter) ||
            (current.kind === "credit_card" && minAfter === 0)
          ) {
            await updateInstrumentDeclaration(current.instrumentId, {
              paymentStrategy: "full",
            });
          }
        }
        const shown = act.label ?? current.label;
        const ccy = act.currency ?? current.currency;
        const balanceNote =
          act.balanceMinor != null
            ? ` Saldo: ${formatMoney(act.balanceMinor, ccy)}.`
            : "";
        return {
          ok: true,
          message: `"${shown}" actualizada.${balanceNote}`,
        };
      }
      case "archive_debt": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        await archiveDebt(act.id);
        return {
          ok: true,
          message: `"${current.label}" ya no cuenta en tu foto.`,
        };
      }
      case "add_debt_payment": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        const payment = await addDebtPayment({
          debtId: act.id,
          amountMinor: act.amountMinor ?? null,
          periodMonth: act.periodMonth,
          applyToBalance: act.applyToBalance ?? false,
          note: act.note ?? null,
          source: "agent",
        });
        const amountNote =
          payment.amountMinor == null
            ? "sin monto"
            : formatMoney(payment.amountMinor, payment.currency);
        return {
          ok: true,
          message: `Pago registrado en "${current.label}" · ${payment.periodMonth} · ${amountNote}.${
            act.applyToBalance && payment.amountMinor != null
              ? " Saldo actualizado."
              : ""
          }`,
        };
      }
      case "add_past_installments": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        if (act.count <= 0 || act.count > 120) {
          return { ok: false, error: "Número de cuotas inválido (1–120)" };
        }
        const n = await addPastDebtInstallments({
          debtId: act.id,
          count: act.count,
          lastPeriodMonth: act.lastPeriodMonth,
          note: act.note ?? null,
        });
        return {
          ok: true,
          message: `Registradas ${n} cuota${n === 1 ? "" : "s"} pagada${n === 1 ? "" : "s"} en "${current.label}".`,
        };
      }
      case "create_subscription": {
        if (!act.label.trim() || act.amountMinor <= 0) {
          return { ok: false, error: "Suscripción incompleta" };
        }
        const sub = await createSubscription({
          label: act.label.trim(),
          amountMinor: act.amountMinor,
          currency: act.currency ?? "COP",
          cycle: act.cycle ?? "monthly",
        });
        return {
          ok: true,
          message: `"${sub.label}" sumada a tus fijos (${formatMoney(sub.amountMinor, sub.currency)}).`,
        };
      }
      case "update_subscription": {
        const current = await getSubscription(act.id);
        if (!current) return { ok: false, error: "Suscripción no encontrada" };
        await updateSubscription(act.id, {
          label: act.label,
          amountMinor: act.amountMinor,
          currency: act.currency,
          cycle: act.cycle,
        });
        return {
          ok: true,
          message: `"${act.label ?? current.label}" actualizada.`,
        };
      }
      case "deactivate_subscription": {
        const current = await getSubscription(act.id);
        if (!current) return { ok: false, error: "Suscripción no encontrada" };
        await deactivateSubscription(act.id);
        return {
          ok: true,
          message: `"${current.label}" ya no cuenta en tus fijos.`,
        };
      }
      case "create_goal": {
        if (!act.title.trim() || act.targetAmountMinor <= 0) {
          return { ok: false, error: "Meta incompleta" };
        }
        const goal = await createGoal({
          title: act.title.trim(),
          targetAmountMinor: act.targetAmountMinor,
          currency: act.currency ?? "COP",
          deadline: act.deadline ?? null,
        });
        return {
          ok: true,
          message: `Meta "${goal.title}" creada (${formatMoney(goal.targetAmountMinor, goal.currency)}${
            goal.deadline ? `, para ${goal.deadline}` : ""
          }).`,
        };
      }
      case "update_goal": {
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await updateGoal(act.id, {
          title: act.title,
          targetAmountMinor: act.targetAmountMinor,
          deadline: act.deadline,
          currency: act.currency,
        });
        return {
          ok: true,
          message: `Meta "${act.title ?? current.title}" actualizada.`,
        };
      }
      case "set_goal_plan": {
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await setGoalPlan(act.id, act.planMonthlyMinor);
        return {
          ok: true,
          message:
            act.planMonthlyMinor == null
              ? `Plan de "${current.title}" borrado.`
              : `Plan listo: ${formatMoney(act.planMonthlyMinor, "COP")}/mes hacia "${current.title}".`,
        };
      }
      case "add_contribution": {
        if (act.amountMinor <= 0) {
          return { ok: false, error: "Monto de aporte inválido" };
        }
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await addContribution({
          goalId: act.id,
          amountMinor: act.amountMinor,
          note: act.note ?? null,
        });
        const after = await getGoal(act.id);
        const done = after?.status === "completed";
        return {
          ok: true,
          message: done
            ? `Aporte registrado. ¡"${current.title}" cumplida!`
            : `Aporte de ${formatMoney(act.amountMinor, current.currency)} a "${current.title}" registrado.`,
        };
      }
      case "set_goal_status": {
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await setGoalStatus(act.id, act.status);
        const verb =
          act.status === "paused"
            ? "pausada"
            : act.status === "completed"
              ? "marcada como cumplida"
              : "reactivada";
        return { ok: true, message: `Meta "${current.title}" ${verb}.` };
      }
      case "create_investment": {
        if (!act.label.trim() || act.principalMinor <= 0) {
          return { ok: false, error: "Inversión incompleta" };
        }
        if (act.kind === "cdt" && !act.maturesAt) {
          return {
            ok: false,
            error: "Un CDT necesita maturesAt (fecha de vencimiento).",
          };
        }
        const inv = await createInvestment({
          label: act.label.trim(),
          kind: act.kind,
          principalMinor: act.principalMinor,
          currency: act.currency ?? "COP",
          provider: act.provider ?? null,
          annualRateBp: pctToBp(act.annualRatePct),
          openedAt: act.openedAt ?? null,
          maturesAt: act.maturesAt ?? null,
          autoRenew: act.autoRenew ?? false,
        });
        const kindLabel = inv.kind === "cdt" ? "CDT" : "Cajita";
        return {
          ok: true,
          message: `${kindLabel} "${inv.label}" registrada (${formatMoney(inv.principalMinor, inv.currency)}${
            inv.maturesAt ? `, vence ${inv.maturesAt}` : ""
          }).`,
        };
      }
      case "update_investment": {
        const current = await getInvestment(act.id);
        if (!current) return { ok: false, error: "Inversión no encontrada" };
        await updateInvestment(act.id, {
          label: act.label,
          provider: act.provider,
          principalMinor: act.principalMinor,
          currency: act.currency,
          annualRateBp:
            act.annualRatePct !== undefined
              ? pctToBp(act.annualRatePct)
              : undefined,
          openedAt: act.openedAt,
          maturesAt: act.maturesAt,
          autoRenew: act.autoRenew,
        });
        return {
          ok: true,
          message: `"${act.label ?? current.label}" actualizada.`,
        };
      }
      case "close_investment": {
        const current = await getInvestment(act.id);
        if (!current) return { ok: false, error: "Inversión no encontrada" };
        await closeInvestment(act.id);
        return {
          ok: true,
          message: `"${current.label}" cerrada: ya no cuenta en tu foto. Si la plata fue a una cuenta, meta o deuda, regístralo aparte.`,
        };
      }
      case "add_movement": {
        const hit =
          act.instrumentId != null
            ? await findInstrument(act.instrumentId)
            : null;
        if (act.instrumentId != null && !hit) {
          return { ok: false, error: "Cuenta no encontrada" };
        }
        const currency =
          hit?.account.currency ?? act.currency ?? "COP";
        await createManualLedgerEntry({
          label: act.label,
          amountMinor: act.amountMinor,
          currency,
          direction: act.direction,
          instrumentId: hit?.instrument.id ?? null,
          bookedAt: act.bookedAt,
        });
        const place = hit ? instrumentDisplay(hit) : "Efectivo";
        return {
          ok: true,
          message: `Movimiento registrado: ${
            act.direction === "in" ? "entró" : "salió"
          } ${formatMoney(act.amountMinor, currency)} · "${act.label}" · ${place}.`,
        };
      }
      case "set_instrument_balance": {
        const hit = await findInstrument(act.id);
        if (!hit) return { ok: false, error: "Cuenta no encontrada" };
        if (act.balanceMinor != null && act.balanceMinor < 0) {
          return { ok: false, error: "Monto inválido" };
        }
        await updateInstrumentDeclaration(hit.instrument.id, {
          balanceMinor: act.balanceMinor,
          paymentDueDay: act.paymentDueDay,
          statementCloseDay: act.statementCloseDay,
          productLabel: act.productLabel,
          productContext: act.productContext,
          paymentStrategy: act.paymentStrategy,
        });
        if (hit.instrument.kind === "credit") {
          const { syncCreditInstrumentDebt } = await import(
            "../import/credit-debt-sync"
          );
          const refreshed = {
            ...hit.instrument,
            balanceMinor:
              act.balanceMinor !== undefined
                ? act.balanceMinor
                : hit.instrument.balanceMinor,
            paymentDueDay:
              act.paymentDueDay !== undefined
                ? act.paymentDueDay
                : hit.instrument.paymentDueDay,
            statementCloseDay:
              act.statementCloseDay !== undefined
                ? act.statementCloseDay
                : hit.instrument.statementCloseDay,
            productLabel:
              act.productLabel !== undefined
                ? act.productLabel
                : hit.instrument.productLabel,
            productContext:
              act.productContext !== undefined
                ? act.productContext
                : hit.instrument.productContext,
            paymentStrategy:
              act.paymentStrategy !== undefined
                ? act.paymentStrategy
                : hit.instrument.paymentStrategy,
          };
          await syncCreditInstrumentDebt(hit.account, refreshed);
        }
        const name = instrumentDisplay(hit);
        const isCredit = hit.instrument.kind === "credit";
        if (act.balanceMinor == null && act.productLabel == null) {
          return {
            ok: true,
            message: isCredit
              ? `Deuda de ${name} borrada.`
              : `Saldo de ${name} borrado.`,
          };
        }
        const bits = [
          act.balanceMinor != null
            ? `${isCredit ? "deuda" : "saldo"} ${formatMoney(act.balanceMinor, hit.account.currency)}`
            : null,
          act.paymentDueDay != null
            ? `pago día ${act.paymentDueDay}`
            : null,
          act.statementCloseDay != null
            ? `corte día ${act.statementCloseDay}`
            : null,
          act.productLabel ? act.productLabel : null,
        ].filter(Boolean);
        return {
          ok: true,
          message: `${name}: ${bits.join(" · ")}.`,
        };
      }
      case "upsert_payment_plan": {
        if (act.mode === null) {
          await clearPaymentPlan();
          await rematerializeAllPaymentSchedules().catch(() => undefined);
          return {
            ok: true,
            message: "Plan de pagos: vuelve a elegir vivo o fijo.",
          };
        }

        // 1) Overrides de cuota → update_debt minPayment (verdad del ledger).
        if (act.paymentOverrides?.length) {
          for (const o of act.paymentOverrides) {
            const debt = await findDebt(o.id);
            if (!debt) {
              const names = (await listActiveDebts())
                .map((d) => d.label)
                .join(", ");
              return {
                ok: false,
                error: names
                  ? `Deuda "${o.id}" no encontrada. Activas: ${names}.`
                  : "No hay deudas activas.",
              };
            }
            if (o.amountMinor <= 0) {
              return { ok: false, error: "Cuota del plan debe ser > 0" };
            }
            await updateDebt(debt.id, {
              minPaymentMinor: o.amountMinor,
              currency: o.currency ?? debt.currency,
            });
          }
        }

        // 2) Prioridad de ataque (antes del avalanche).
        if (act.priorityDebtIds !== undefined) {
          const resolved: string[] = [];
          for (const ref of act.priorityDebtIds) {
            const debt = await findDebt(ref);
            if (!debt) {
              const names = (await listActiveDebts())
                .map((d) => d.label)
                .join(", ");
              return {
                ok: false,
                error: names
                  ? `Deuda "${ref}" no encontrada para prioridad. Activas: ${names}.`
                  : "No hay deudas activas.",
              };
            }
            if (!resolved.includes(debt.id)) resolved.push(debt.id);
          }
          await setPaymentPlanPriority(resolved);
        }

        if (act.livingBufferCop !== undefined) {
          if (
            act.livingBufferCop != null &&
            (!Number.isFinite(act.livingBufferCop) || act.livingBufferCop < 0)
          ) {
            return { ok: false, error: "livingBufferCop inválido" };
          }
          await setPaymentPlanLivingBuffer(act.livingBufferCop);
        }

        const current = await getPaymentPlanRow();
        const mode = act.mode ?? current.mode ?? "live";

        if (mode === "live") {
          await setPaymentPlanLive();
          const live = await loadPaymentPlanSnapshot();
          await rematerializeAllPaymentSchedules().catch(() => undefined);
          if (live.status === "ok") {
            const top = live.allocations[0]?.label ?? "tus deudas";
            return {
              ok: true,
              message: `Plan vivo: primero ${top}. Libre de deudas en ${live.monthLabel}.`,
            };
          }
          if (live.status === "incomplete") {
            const parts = live.missing.map(
              (m) => `${m.needs.join(" y ")} de ${m.label}`,
            );
            return {
              ok: false,
              error: `Faltan datos para el plan: ${parts.join(" · ")}`,
            };
          }
          return {
            ok: true,
            message: "Plan de pagos en modo vivo: se recalcula solo.",
          };
        }

        // fixed: recalcular con prioridad/cuotas actuales y congelar
        await setPaymentPlanLive();
        const live = await loadPaymentPlanSnapshot();
        if (live.status !== "ok") {
          const incompleteDetail =
            live.status === "incomplete"
              ? `Faltan datos para fijar el plan: ${live.missing
                  .map((m) => `${m.needs.join(" y ")} de ${m.label}`)
                  .join(" · ")}`
              : null;
          return {
            ok: false,
            error:
              incompleteDetail ??
              (live.status === "no_income"
                ? "Falta ingreso para fijar el plan"
                : live.status === "no_debts"
                  ? "No hay deudas para fijar el plan"
                  : live.status === "stalled"
                    ? `Con estas cuotas el saldo no baja (${live.labels.join(", ")})`
                    : "No se puede fijar el plan ahora"),
          };
        }
        await lockPaymentPlan(snapshotAllocationsForLock(live));
        await rematerializeAllPaymentSchedules().catch(() => undefined);
        const top = live.allocations[0]?.label ?? "tus deudas";
        return {
          ok: true,
          message: `Plan fijo: primero ${top}. Libre de deudas en ${live.monthLabel} (${live.months} meses).`,
        };
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "No pude aplicar el cambio",
    };
  }
}

/** Extrae mutación de payload de recomendación si viene tipada. */
export function mutationFromPayload(payload: unknown): MutationAction | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const raw = p.mutation ?? p.action;
  if (!raw || typeof raw !== "object") return null;
  return parseMutationAction(raw as Record<string, unknown>);
}

export function parseMutationAction(
  raw: Record<string, unknown>,
): MutationAction | null {
  const op = raw.op;
  if (typeof op !== "string") return null;

  const num = (v: unknown): number | null => {
    if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
    if (typeof v === "string" && v.trim()) {
      const n = Number(v.replace(/\./g, "").replace(",", "."));
      if (Number.isFinite(n)) return Math.round(n);
    }
    return null;
  };

  switch (op) {
    case "update_income": {
      const amountMinor = num(raw.amountMinor);
      if (amountMinor == null || amountMinor <= 0) return null;
      const frequency =
        typeof raw.frequency === "string" && FREQ.has(raw.frequency)
          ? (raw.frequency as IncomeFrequency)
          : undefined;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const kind =
        typeof raw.kind === "string" && INCOME_KIND.has(raw.kind)
          ? (raw.kind as IncomeKind)
          : undefined;
      const certainty =
        typeof raw.certainty === "string" && CERTAINTY.has(raw.certainty)
          ? (raw.certainty as IncomeCertainty)
          : undefined;
      const id = typeof raw.id === "string" ? raw.id.trim() : undefined;
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      let dueDay: number | null | undefined;
      if (raw.dueDay === null) dueDay = null;
      else if (raw.dueDay !== undefined) {
        const d = num(raw.dueDay);
        dueDay = d != null && d >= 1 && d <= 31 ? d : undefined;
      }
      return {
        op,
        amountMinor,
        frequency,
        currency,
        kind,
        certainty,
        dueDay,
        id: id || undefined,
        label: label || undefined,
      };
    }
    case "create_income": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const amountMinor = num(raw.amountMinor);
      if (!label || amountMinor == null || amountMinor <= 0) return null;
      const frequency =
        typeof raw.frequency === "string" && FREQ.has(raw.frequency)
          ? (raw.frequency as IncomeFrequency)
          : undefined;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const kind =
        typeof raw.kind === "string" && INCOME_KIND.has(raw.kind)
          ? (raw.kind as IncomeKind)
          : undefined;
      const certainty =
        typeof raw.certainty === "string" && CERTAINTY.has(raw.certainty)
          ? (raw.certainty as IncomeCertainty)
          : undefined;
      let dueDay: number | null | undefined;
      if (raw.dueDay === null) dueDay = null;
      else if (raw.dueDay !== undefined) {
        const d = num(raw.dueDay);
        dueDay = d != null && d >= 1 && d <= 31 ? d : undefined;
      }
      return {
        op,
        label,
        amountMinor,
        frequency,
        currency,
        kind,
        certainty,
        dueDay,
      };
    }
    case "archive_income": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      if (!id) return null;
      return { op, id };
    }
    case "update_cash": {
      if (raw.amountMinor === null) {
        return { op, amountMinor: null, currency: null };
      }
      const amountMinor = num(raw.amountMinor);
      if (amountMinor == null || amountMinor < 0) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : "COP";
      return { op, amountMinor, currency };
    }
    case "create_debt": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const balanceMinor = num(raw.balanceMinor);
      if (!label || balanceMinor == null || balanceMinor <= 0) return null;
      const kind =
        typeof raw.kind === "string" && DEBT_KIND.has(raw.kind)
          ? (raw.kind as DebtKind)
          : "consumer";
      const minPaymentMinor =
        raw.minPaymentMinor === null || raw.minPaymentMinor === undefined
          ? null
          : num(raw.minPaymentMinor);
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const originalBalanceMinor =
        raw.originalBalanceMinor === null ||
        raw.originalBalanceMinor === undefined
          ? undefined
          : (num(raw.originalBalanceMinor) ?? undefined);
      return {
        op,
        label,
        balanceMinor,
        kind,
        currency,
        minPaymentMinor:
          minPaymentMinor != null && minPaymentMinor > 0
            ? minPaymentMinor
            : null,
        originalBalanceMinor,
        interestNote: parseInterestNote(raw.interestNote),
        dueDay: parseDayOfMonth(raw.dueDay, num),
      };
    }
    case "update_debt": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      // id o label sirven como referencia (el modelo a menudo manda el nombre)
      const ref = id || label;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return {
        op,
        id: ref,
        label,
        balanceMinor: num(raw.balanceMinor) ?? undefined,
        originalBalanceMinor:
          raw.originalBalanceMinor === null
            ? null
            : (num(raw.originalBalanceMinor) ?? undefined),
        minPaymentMinor:
          raw.minPaymentMinor === null
            ? null
            : (num(raw.minPaymentMinor) ?? undefined),
        currency,
        interestNote: parseInterestNote(raw.interestNote),
        dueDay: parseDayOfMonth(raw.dueDay, num),
      };
    }
    case "archive_debt": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      return ref ? { op, id: ref } : null;
    }
    case "add_debt_payment": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      if (!ref) return null;
      const periodMonth =
        typeof raw.periodMonth === "string" &&
        /^\d{4}-\d{2}$/.test(raw.periodMonth.trim())
          ? raw.periodMonth.trim()
          : undefined;
      const amountMinor =
        raw.amountMinor === null
          ? null
          : (num(raw.amountMinor) ?? undefined);
      const note =
        typeof raw.note === "string" && raw.note.trim()
          ? raw.note.trim()
          : undefined;
      return {
        op,
        id: ref,
        amountMinor,
        periodMonth,
        applyToBalance: raw.applyToBalance === true,
        note,
      };
    }
    case "add_past_installments": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      const count = num(raw.count);
      if (!ref || count == null || count <= 0) return null;
      const lastPeriodMonth =
        typeof raw.lastPeriodMonth === "string" &&
        /^\d{4}-\d{2}$/.test(raw.lastPeriodMonth.trim())
          ? raw.lastPeriodMonth.trim()
          : undefined;
      const note =
        typeof raw.note === "string" && raw.note.trim()
          ? raw.note.trim()
          : undefined;
      return { op, id: ref, count, lastPeriodMonth, note };
    }
    case "create_subscription": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const amountMinor = num(raw.amountMinor);
      if (!label || amountMinor == null || amountMinor <= 0) return null;
      const cycle =
        typeof raw.cycle === "string" && CYCLE.has(raw.cycle)
          ? (raw.cycle as SubscriptionCycle)
          : "monthly";
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return { op, label, amountMinor, cycle, currency };
    }
    case "update_subscription": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const cycle =
        typeof raw.cycle === "string" && CYCLE.has(raw.cycle)
          ? (raw.cycle as SubscriptionCycle)
          : undefined;
      return {
        op,
        id: ref,
        label,
        amountMinor: num(raw.amountMinor) ?? undefined,
        currency,
        cycle,
      };
    }
    case "deactivate_subscription": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      return ref ? { op, id: ref } : null;
    }
    case "create_goal": {
      const title = typeof raw.title === "string" ? raw.title.trim() : "";
      const targetAmountMinor = num(raw.targetAmountMinor);
      if (!title || targetAmountMinor == null || targetAmountMinor <= 0) {
        return null;
      }
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : "COP";
      return {
        op,
        title,
        targetAmountMinor,
        currency,
        deadline: parseDeadline(raw.deadline),
      };
    }
    case "update_goal": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const title =
        typeof raw.title === "string" ? raw.title.trim() : undefined;
      const ref = id || title;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return {
        op,
        id: ref,
        title,
        targetAmountMinor: num(raw.targetAmountMinor) ?? undefined,
        deadline:
          raw.deadline === undefined ? undefined : parseDeadline(raw.deadline),
        currency,
      };
    }
    case "set_goal_plan": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const titleRef =
        typeof raw.title === "string" ? raw.title.trim() : "";
      const ref = id || titleRef;
      if (!ref) return null;
      if (raw.planMonthlyMinor === null) {
        return { op, id: ref, planMonthlyMinor: null };
      }
      const planMonthlyMinor = num(raw.planMonthlyMinor);
      if (planMonthlyMinor == null || planMonthlyMinor <= 0) return null;
      return { op, id: ref, planMonthlyMinor };
    }
    case "add_contribution": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const titleRef =
        typeof raw.title === "string" ? raw.title.trim() : "";
      const ref = id || titleRef;
      const amountMinor = num(raw.amountMinor);
      if (!ref || amountMinor == null || amountMinor <= 0) return null;
      const note =
        typeof raw.note === "string" && raw.note.trim()
          ? raw.note.trim()
          : undefined;
      return { op, id: ref, amountMinor, note };
    }
    case "set_goal_status": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const titleRef =
        typeof raw.title === "string" ? raw.title.trim() : "";
      const ref = id || titleRef;
      const status =
        typeof raw.status === "string" && GOAL_STATUS.has(raw.status)
          ? (raw.status as GoalStatus)
          : null;
      if (!ref || !status) return null;
      return { op, id: ref, status };
    }
    case "create_investment": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const principalMinor = num(raw.principalMinor) ?? num(raw.amountMinor);
      const kind =
        typeof raw.kind === "string" && INVESTMENT_KIND.has(raw.kind)
          ? (raw.kind as "savings_pocket" | "cdt")
          : null;
      if (!label || !kind || principalMinor == null || principalMinor <= 0) {
        return null;
      }
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const provider =
        typeof raw.provider === "string" && raw.provider.trim()
          ? raw.provider.trim()
          : undefined;
      return {
        op,
        label,
        kind,
        principalMinor,
        currency,
        provider,
        annualRatePct: parseRatePct(raw.annualRatePct),
        openedAt: parseIsoDate(raw.openedAt),
        maturesAt: parseIsoDate(raw.maturesAt),
        autoRenew: raw.autoRenew === true ? true : undefined,
      };
    }
    case "update_investment": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const provider =
        raw.provider === null
          ? null
          : typeof raw.provider === "string" && raw.provider.trim()
            ? raw.provider.trim()
            : undefined;
      return {
        op,
        id: ref,
        label,
        principalMinor:
          num(raw.principalMinor) ?? num(raw.amountMinor) ?? undefined,
        currency,
        provider,
        annualRatePct:
          raw.annualRatePct === undefined
            ? undefined
            : parseRatePct(raw.annualRatePct),
        openedAt:
          raw.openedAt === undefined ? undefined : parseIsoDate(raw.openedAt),
        maturesAt:
          raw.maturesAt === undefined
            ? undefined
            : parseIsoDate(raw.maturesAt),
        autoRenew:
          typeof raw.autoRenew === "boolean" ? raw.autoRenew : undefined,
      };
    }
    case "close_investment": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      return ref ? { op, id: ref } : null;
    }
    case "add_movement": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const amountMinor = num(raw.amountMinor);
      const direction =
        raw.direction === "in" || raw.direction === "out"
          ? raw.direction
          : null;
      if (!label || amountMinor == null || amountMinor <= 0 || !direction) {
        return null;
      }
      const instrumentId =
        raw.instrumentId === null
          ? null
          : typeof raw.instrumentId === "string" && raw.instrumentId.trim()
            ? raw.instrumentId.trim()
            : null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const bookedAt =
        typeof raw.bookedAt === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw.bookedAt.trim())
          ? raw.bookedAt.trim()
          : undefined;
      return {
        op,
        label,
        amountMinor,
        direction,
        instrumentId,
        currency,
        bookedAt,
      };
    }
    case "set_instrument_balance": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const labelRef =
        typeof raw.label === "string" ? raw.label.trim() : "";
      const ref = id || labelRef;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const dayField = (key: string): number | null | undefined => {
        if (!(key in raw)) return undefined;
        if (raw[key] === null) return null;
        const d = num(raw[key]);
        return d != null && d >= 1 && d <= 31 ? d : undefined;
      };
      const paymentDueDay = dayField("paymentDueDay");
      const statementCloseDay = dayField("statementCloseDay");
      const productLabel =
        raw.productLabel === null
          ? null
          : typeof raw.productLabel === "string"
            ? raw.productLabel.trim() || null
            : undefined;
      const productContext =
        raw.productContext === null
          ? null
          : typeof raw.productContext === "string"
            ? raw.productContext.trim() || null
            : undefined;
      const paymentStrategy =
        raw.paymentStrategy === null
          ? null
          : typeof raw.paymentStrategy === "string" &&
              PAYMENT_STRATEGY.has(raw.paymentStrategy)
            ? (raw.paymentStrategy as PaymentStrategy)
            : undefined;
      if (raw.balanceMinor === null) {
        return {
          op,
          id: ref,
          balanceMinor: null,
          currency,
          paymentDueDay,
          statementCloseDay,
          productLabel,
          productContext,
          paymentStrategy,
        };
      }
      const balanceMinor = num(raw.balanceMinor);
      if (balanceMinor == null || balanceMinor < 0) return null;
      return {
        op,
        id: ref,
        balanceMinor,
        currency,
        paymentDueDay,
        statementCloseDay,
        productLabel,
        productContext,
        paymentStrategy,
      };
    }
    case "upsert_payment_plan": {
      const mode =
        raw.mode === null
          ? null
          : raw.mode === "live" || raw.mode === "fixed"
            ? (raw.mode as PaymentPlanMode)
            : undefined;

      let priorityDebtIds: string[] | undefined;
      if (Array.isArray(raw.priorityDebtIds)) {
        priorityDebtIds = raw.priorityDebtIds
          .filter((x): x is string => typeof x === "string")
          .map((x) => x.trim())
          .filter(Boolean);
      } else if (raw.priorityDebtIds === null) {
        priorityDebtIds = [];
      }

      let paymentOverrides:
        | Array<{ id: string; amountMinor: number; currency?: Currency }>
        | undefined;
      if (Array.isArray(raw.paymentOverrides)) {
        paymentOverrides = [];
        for (const item of raw.paymentOverrides) {
          if (!item || typeof item !== "object") continue;
          const row = item as Record<string, unknown>;
          const id =
            typeof row.id === "string"
              ? row.id.trim()
              : typeof row.debtId === "string"
                ? row.debtId.trim()
                : "";
          const amountMinor = num(row.amountMinor);
          if (!id || amountMinor == null || amountMinor <= 0) continue;
          const currency =
            typeof row.currency === "string" && CURRENCY.has(row.currency)
              ? (row.currency as Currency)
              : undefined;
          paymentOverrides.push({ id, amountMinor, currency });
        }
        if (paymentOverrides.length === 0) paymentOverrides = undefined;
      }

      let livingBufferCop: number | null | undefined;
      if (raw.livingBufferCop === null) livingBufferCop = null;
      else if (raw.livingBufferCop !== undefined) {
        const n = num(raw.livingBufferCop);
        if (n != null && n >= 0) livingBufferCop = n;
      }

      if (
        mode === undefined &&
        priorityDebtIds === undefined &&
        paymentOverrides === undefined &&
        livingBufferCop === undefined
      ) {
        return null;
      }
      return { op, mode, priorityDebtIds, paymentOverrides, livingBufferCop };
    }
    default:
      return null;
  }
}

/** Tasa E.A. en % (12.5 = 12,5%) → basis points para la DB. null limpia. */
function pctToBp(pct: number | null | undefined): number | null | undefined {
  if (pct === undefined) return undefined;
  if (pct === null) return null;
  return Math.round(pct * 100);
}

/** % E.A. razonable (0–100); null borra; inválido se ignora. */
function parseRatePct(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  const n =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim()
        ? Number(raw.replace(",", "."))
        : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 100) return undefined;
  return n;
}

/** YYYY-MM-DD; null borra; inválido se ignora. */
function parseIsoDate(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : undefined;
}

/** null borra la tasa; string no vacío la guarda; cualquier otra cosa se ignora. */
function parseInterestNote(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw === "string") return raw.trim() || undefined;
  return undefined;
}

/** Día 1–31; null borra; inválido se ignora. */
function parseDayOfMonth(
  raw: unknown,
  num: (v: unknown) => number | null,
): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const d = num(raw);
  return d != null && d >= 1 && d <= 31 ? d : undefined;
}

/** Acepta YYYY-MM-DD; cualquier otra cosa → null (sin fecha). */
function parseDeadline(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

export function makePendingChange(input: {
  summary: string;
  action: MutationAction;
  recommendationId?: string;
}): PendingChange {
  return {
    id: newId(),
    summary: input.summary.trim(),
    action: input.action,
    recommendationId: input.recommendationId,
    status: "pending",
  };
}
