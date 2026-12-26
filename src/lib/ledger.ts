import { todayIso } from "./today";
import { getDb } from "./db";
import { newId } from "./ids";
import {
  listBankAccounts,
  updateInstrumentDeclaration,
} from "./import/accounts";
import { syncAllCreditDebts } from "./import/credit-debt-sync";
import {
  advanceChargeDate,
  rollbackChargeDate,
} from "./obligations/cycle";
import type {
  AgentTone,
  Currency,
  Debt,
  DebtKind,
  DebtPayment,
  DebtPaymentSource,
  ExchangeRate,
  Goal,
  GoalContribution,
  GoalStatus,
  IncomeCertainty,
  IncomeFrequency,
  IncomeKind,
  IncomeStream,
  Investment,
  InvestmentKind,
  InvestmentStatus,
  Profile,
  ProfileActivity,
  Subscription,
  SubscriptionCycle,
} from "./types";

/** Mes corriente en America/Bogota (YYYY-MM). */
export function currentPeriodMonth(): string {
  return todayIso().slice(0, 7);
}

type ProfileRow = {
  id: number;
  base_currency: Currency;
  timezone: string;
  display_name: string | null;
  age: number | null;
  activity: ProfileActivity | null;
  profession: string | null;
  intention: string | null;
  agent_tone: AgentTone | null;
  cash_on_hand_minor: number | null;
  cash_on_hand_currency: Currency | null;
};

type IncomeRow = {
  id: string;
  label: string;
  kind: IncomeKind;
  amount_minor: number;
  currency: Currency;
  frequency: IncomeFrequency;
  certainty: IncomeCertainty;
  due_day: number | null;
  next_date: string | null;
  archived_at: string | null;
};

type DebtRow = {
  id: string;
  label: string;
  kind: DebtKind;
  balance_minor: number;
  original_balance_minor: number | null;
  currency: Currency;
  min_payment_minor: number | null;
  interest_note: string | null;
  due_day: number | null;
  archived_at: string | null;
  satisfied_month: string | null;
  instrument_id: string | null;
  payments_count: number | null;
  paid_total_minor: number | null;
  last_paid_at: string | null;
};

type DebtPaymentRow = {
  id: string;
  debt_id: string;
  amount_minor: number | null;
  currency: Currency;
  period_month: string;
  paid_at: string;
  note: string | null;
  source: DebtPaymentSource;
};

const DEBT_SELECT = `
  SELECT d.id, d.label, d.kind, d.balance_minor, d.original_balance_minor,
         d.currency, d.min_payment_minor, d.interest_note, d.due_day,
         d.archived_at, d.satisfied_month, d.instrument_id,
         (SELECT COUNT(*) FROM debt_payment p WHERE p.debt_id = d.id) AS payments_count,
         (SELECT COALESCE(SUM(p.amount_minor), 0) FROM debt_payment p
          WHERE p.debt_id = d.id AND p.amount_minor IS NOT NULL) AS paid_total_minor,
         (SELECT p.paid_at FROM debt_payment p
          WHERE p.debt_id = d.id AND p.period_month = d.satisfied_month
          ORDER BY p.paid_at DESC LIMIT 1) AS last_paid_at
  FROM debt d`;

type SubRow = {
  id: string;
  label: string;
  amount_minor: number;
  currency: Currency;
  cycle: SubscriptionCycle;
  next_charge: string | null;
  active: number;
  satisfied_month: string | null;
  satisfied_at: string | null;
};

function mapProfile(row: ProfileRow): Profile {
  return {
    id: 1,
    baseCurrency: row.base_currency,
    timezone: row.timezone,
    displayName: row.display_name,
    age: row.age ?? null,
    activity: row.activity ?? null,
    profession: row.profession ?? null,
    intention: row.intention ?? null,
    agentTone: row.agent_tone ?? null,
    cashOnHandMinor: row.cash_on_hand_minor,
    cashOnHandCurrency: row.cash_on_hand_currency,
  };
}

function mapIncome(row: IncomeRow): IncomeStream {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind ?? "other",
    amountMinor: row.amount_minor,
    currency: row.currency,
    frequency: row.frequency,
    certainty: row.certainty,
    dueDay: row.due_day ?? null,
    nextDate: row.next_date,
    archivedAt: row.archived_at,
  };
}

function mapDebt(row: DebtRow): Debt {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    balanceMinor: row.balance_minor,
    originalBalanceMinor: row.original_balance_minor ?? null,
    currency: row.currency,
    minPaymentMinor: row.min_payment_minor,
    interestNote: row.interest_note,
    dueDay: row.due_day,
    archivedAt: row.archived_at,
    satisfiedMonth: row.satisfied_month ?? null,
    instrumentId: row.instrument_id ?? null,
    paymentsCount: row.payments_count ?? 0,
    paidTotalMinor: row.paid_total_minor ?? 0,
    lastPaidAt: row.last_paid_at ?? null,
  };
}

function mapDebtPayment(row: DebtPaymentRow): DebtPayment {
  return {
    id: row.id,
    debtId: row.debt_id,
    amountMinor: row.amount_minor,
    currency: row.currency,
    periodMonth: row.period_month,
    paidAt: row.paid_at,
    note: row.note,
    source: row.source,
  };
}

function mapSub(row: SubRow): Subscription {
  return {
    id: row.id,
    label: row.label,
    amountMinor: row.amount_minor,
    currency: row.currency,
    cycle: row.cycle,
    nextCharge: row.next_charge,
    active: row.active === 1,
    satisfiedMonth: row.satisfied_month ?? null,
    satisfiedAt: row.satisfied_at ?? null,
  };
}

export async function loadProfile(): Promise<Profile> {
  const db = await getDb();
  const rows = await db.select<ProfileRow[]>(
    `SELECT id, base_currency, timezone, display_name, age, activity, profession,
            intention, agent_tone, cash_on_hand_minor, cash_on_hand_currency
     FROM profile WHERE id = 1`,
  );
  const row = rows[0];
  if (!row) {
    throw new Error("Perfil no encontrado");
  }
  return mapProfile(row);
}

export type ProfilePersonaInput = {
  displayName: string | null;
  age: number | null;
  activity: ProfileActivity | null;
  profession: string | null;
  intention: string | null;
  agentTone: AgentTone | null;
};

export async function updateProfilePersona(
  input: ProfilePersonaInput,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE profile SET
       display_name = $1,
       age = $2,
       activity = $3,
       profession = $4,
       intention = $5,
       agent_tone = $6,
       updated_at = datetime('now')
     WHERE id = 1`,
    [
      input.displayName,
      input.age,
      input.activity,
      input.profession,
      input.intention,
      input.agentTone,
    ],
  );
}

/** Moneda base global: consolida la foto y equivalentes. */
export async function updateBaseCurrency(currency: Currency): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE profile SET base_currency = $1, updated_at = datetime('now') WHERE id = 1`,
    [currency],
  );
}

export async function listActiveIncome(): Promise<IncomeStream[]> {
  const db = await getDb();
  const rows = await db.select<IncomeRow[]>(
    "SELECT * FROM income_stream WHERE archived_at IS NULL ORDER BY created_at",
  );
  return rows.map(mapIncome);
}

export async function listActiveDebts(): Promise<Debt[]> {
  const db = await getDb();
  const rows = await db.select<DebtRow[]>(
    `${DEBT_SELECT} WHERE d.archived_at IS NULL ORDER BY d.created_at`,
  );
  return rows.map(mapDebt);
}

export async function listActiveSubscriptions(): Promise<Subscription[]> {
  const db = await getDb();
  const rows = await db.select<SubRow[]>(
    "SELECT * FROM subscription WHERE active = 1 ORDER BY created_at",
  );
  return rows.map(mapSub);
}

export async function createIncome(input: {
  label: string;
  amountMinor: number;
  currency: Currency;
  frequency: IncomeFrequency;
  certainty?: IncomeCertainty;
  kind?: IncomeKind;
  dueDay?: number | null;
}): Promise<IncomeStream> {
  const db = await getDb();
  const id = newId();
  const certainty = input.certainty ?? "certain";
  const kind = input.kind ?? "other";
  const dueDay = input.dueDay ?? null;
  await db.execute(
    `INSERT INTO income_stream (id, label, kind, amount_minor, currency, frequency, certainty, due_day)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      input.label,
      kind,
      input.amountMinor,
      input.currency,
      input.frequency,
      certainty,
      dueDay,
    ],
  );
  return {
    id,
    label: input.label,
    kind,
    amountMinor: input.amountMinor,
    currency: input.currency,
    frequency: input.frequency,
    certainty,
    dueDay,
    nextDate: null,
    archivedAt: null,
  };
}

export async function createDebt(input: {
  label: string;
  kind: DebtKind;
  balanceMinor: number;
  currency: Currency;
  minPaymentMinor?: number | null;
  dueDay?: number | null;
  /** Texto libre: "2.5% mensual", "28% EA", "sin interés". */
  interestNote?: string | null;
  /** Si no viene, se asume igual al saldo actual (deuda recién abierta). */
  originalBalanceMinor?: number | null;
}): Promise<Debt> {
  const db = await getDb();
  const id = newId();
  const minPayment = input.minPaymentMinor ?? null;
  const dueDay = input.dueDay ?? null;
  const interestNote = input.interestNote ?? null;
  const original =
    input.originalBalanceMinor != null
      ? input.originalBalanceMinor
      : input.balanceMinor;
  await db.execute(
    `INSERT INTO debt (id, label, kind, balance_minor, original_balance_minor, currency, min_payment_minor, due_day, interest_note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      input.label,
      input.kind,
      input.balanceMinor,
      original,
      input.currency,
      minPayment,
      dueDay,
      interestNote,
    ],
  );
  return {
    id,
    label: input.label,
    kind: input.kind,
    balanceMinor: input.balanceMinor,
    originalBalanceMinor: original,
    currency: input.currency,
    minPaymentMinor: minPayment,
    interestNote,
    dueDay,
    archivedAt: null,
    satisfiedMonth: null,
    instrumentId: null,
    paymentsCount: 0,
    paidTotalMinor: 0,
    lastPaidAt: null,
  };
}

export async function createSubscription(input: {
  label: string;
  amountMinor: number;
  currency: Currency;
  cycle?: SubscriptionCycle;
  nextCharge?: string | null;
}): Promise<Subscription> {
  const db = await getDb();
  const id = newId();
  const cycle = input.cycle ?? "monthly";
  const nextCharge = input.nextCharge ?? null;
  await db.execute(
    `INSERT INTO subscription (id, label, amount_minor, currency, cycle, next_charge, active)
     VALUES ($1, $2, $3, $4, $5, $6, 1)`,
    [id, input.label, input.amountMinor, input.currency, cycle, nextCharge],
  );
  return {
    id,
    label: input.label,
    amountMinor: input.amountMinor,
    currency: input.currency,
    cycle,
    nextCharge,
    active: true,
    satisfiedMonth: null,
    satisfiedAt: null,
  };
}

export async function updateCashOnHand(
  amountMinor: number | null,
  currency: Currency | null = "COP",
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE profile SET cash_on_hand_minor = $1, cash_on_hand_currency = $2, updated_at = datetime('now') WHERE id = 1`,
    [amountMinor, amountMinor == null ? null : currency],
  );
}

/** Actualiza el ingreso principal más reciente (o el primero activo). */
export async function updatePrimaryIncome(input: {
  amountMinor: number;
  frequency?: IncomeFrequency;
  currency?: Currency;
}): Promise<void> {
  const rows = await listActiveIncome();
  const row = rows[0];
  const currency = input.currency ?? "COP";
  if (!row) {
    await createIncome({
      label: "Ingreso principal",
      kind: "salary",
      amountMinor: input.amountMinor,
      currency,
      frequency: input.frequency ?? "monthly",
      certainty: "certain",
    });
    return;
  }
  await updateIncome(row.id, {
    amountMinor: input.amountMinor,
    frequency: input.frequency,
    currency: input.currency,
  });
}

export async function getIncome(id: string): Promise<IncomeStream | null> {
  const db = await getDb();
  const rows = await db.select<IncomeRow[]>(
    "SELECT * FROM income_stream WHERE id = $1 AND archived_at IS NULL",
    [id],
  );
  const row = rows[0];
  return row ? mapIncome(row) : null;
}

export async function updateIncome(
  id: string,
  patch: {
    label?: string;
    kind?: IncomeKind;
    amountMinor?: number;
    currency?: Currency;
    frequency?: IncomeFrequency;
    certainty?: IncomeCertainty;
    dueDay?: number | null;
  },
): Promise<void> {
  const current = await getIncome(id);
  if (!current) throw new Error("Ingreso no encontrado");
  const label = patch.label ?? current.label;
  const kind = patch.kind ?? current.kind;
  const amountMinor = patch.amountMinor ?? current.amountMinor;
  const currency = patch.currency ?? current.currency;
  const frequency = patch.frequency ?? current.frequency;
  const certainty = patch.certainty ?? current.certainty;
  const dueDay =
    patch.dueDay !== undefined ? patch.dueDay : current.dueDay;
  const db = await getDb();
  await db.execute(
    `UPDATE income_stream
     SET label = $1, kind = $2, amount_minor = $3, currency = $4,
         frequency = $5, certainty = $6, due_day = $7, updated_at = datetime('now')
     WHERE id = $8`,
    [label, kind, amountMinor, currency, frequency, certainty, dueDay, id],
  );
}

export async function archiveIncome(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE income_stream
     SET archived_at = datetime('now'), updated_at = datetime('now')
     WHERE id = $1 AND archived_at IS NULL`,
    [id],
  );
}

export async function getDebt(id: string): Promise<Debt | null> {
  const db = await getDb();
  const rows = await db.select<DebtRow[]>(
    `${DEBT_SELECT} WHERE d.id = $1 AND d.archived_at IS NULL`,
    [id],
  );
  const row = rows[0];
  return row ? mapDebt(row) : null;
}

export async function updateDebt(
  id: string,
  patch: {
    label?: string;
    kind?: DebtKind;
    balanceMinor?: number;
    originalBalanceMinor?: number | null;
    minPaymentMinor?: number | null;
    currency?: Currency;
    dueDay?: number | null;
    interestNote?: string | null;
  },
): Promise<void> {
  const current = await getDebt(id);
  if (!current) throw new Error("Deuda no encontrada");

  const label = patch.label ?? current.label;
  const kind = patch.kind ?? current.kind;
  const balanceMinor = patch.balanceMinor ?? current.balanceMinor;
  const originalBalanceMinor =
    patch.originalBalanceMinor !== undefined
      ? patch.originalBalanceMinor
      : current.originalBalanceMinor;
  const minPaymentMinor =
    patch.minPaymentMinor !== undefined
      ? patch.minPaymentMinor
      : current.minPaymentMinor;
  const currency = patch.currency ?? current.currency;
  const dueDay =
    patch.dueDay !== undefined ? patch.dueDay : current.dueDay;
  const interestNote =
    patch.interestNote !== undefined
      ? patch.interestNote
      : current.interestNote;

  // Saldo 0 → pagada este mes. Subir/editar saldo con deuda > 0 no pisa el toggle
  // Pendiente/Pagada (el editor no es “marcar pagada”).
  let satisfiedMonth = current.satisfiedMonth;
  if (patch.balanceMinor !== undefined && balanceMinor <= 0) {
    satisfiedMonth = currentPeriodMonth();
  } else if (
    patch.balanceMinor === undefined &&
    patch.minPaymentMinor !== undefined
  ) {
    // Solo cuota: “al día” este mes (fallback de pagada en la foto).
    satisfiedMonth = currentPeriodMonth();
  }

  const db = await getDb();
  await db.execute(
    `UPDATE debt
     SET label = $1, kind = $2, balance_minor = $3, original_balance_minor = $4,
         min_payment_minor = $5, currency = $6, due_day = $7, satisfied_month = $8,
         interest_note = $9, updated_at = datetime('now')
     WHERE id = $10 AND archived_at IS NULL`,
    [
      label,
      kind,
      balanceMinor,
      originalBalanceMinor,
      minPaymentMinor,
      currency,
      dueDay,
      satisfiedMonth,
      interestNote,
      id,
    ],
  );

  // Tarjeta ligada: el refresh re-sincroniza debt ← instrument; hay que
  // escribir el saldo al instrumento o el sync lo pisa con el valor viejo.
  if (current.instrumentId && patch.balanceMinor !== undefined) {
    await updateInstrumentDeclaration(current.instrumentId, {
      balanceMinor,
    });
  }
}

/** Soft-delete: sale de la foto; el registro queda archivado. */
export async function archiveDebt(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE debt SET archived_at = datetime('now'), updated_at = datetime('now')
     WHERE id = $1 AND archived_at IS NULL`,
    [id],
  );
}

export async function getSubscription(id: string): Promise<Subscription | null> {
  const db = await getDb();
  const rows = await db.select<SubRow[]>(
    "SELECT * FROM subscription WHERE id = $1 AND active = 1",
    [id],
  );
  const row = rows[0];
  return row ? mapSub(row) : null;
}

export async function updateSubscription(
  id: string,
  patch: {
    label?: string;
    amountMinor?: number;
    currency?: Currency;
    cycle?: SubscriptionCycle;
    nextCharge?: string | null;
  },
): Promise<void> {
  const current = await getSubscription(id);
  if (!current) throw new Error("Suscripción no encontrada");

  const label = patch.label ?? current.label;
  const amountMinor = patch.amountMinor ?? current.amountMinor;
  const currency = patch.currency ?? current.currency;
  const cycle = patch.cycle ?? current.cycle;
  const nextCharge =
    patch.nextCharge !== undefined ? patch.nextCharge : current.nextCharge;
  const moneyTouched =
    patch.amountMinor !== undefined || patch.cycle !== undefined;
  const satisfiedMonth = moneyTouched
    ? currentPeriodMonth()
    : current.satisfiedMonth;
  const satisfiedAt = moneyTouched ? todayIso() : current.satisfiedAt;

  const db = await getDb();
  await db.execute(
    `UPDATE subscription
     SET label = $1, amount_minor = $2, currency = $3, cycle = $4,
         next_charge = $5, satisfied_month = $6, satisfied_at = $7,
         updated_at = datetime('now')
     WHERE id = $8 AND active = 1`,
    [
      label,
      amountMinor,
      currency,
      cycle,
      nextCharge,
      satisfiedMonth,
      satisfiedAt,
      id,
    ],
  );
}

/** Marca deuda/suscripción como pagada (o al día) este mes. */
export async function markObligationSatisfied(
  kind: "debt" | "subscription",
  id: string,
  month: string = currentPeriodMonth(),
): Promise<void> {
  const db = await getDb();
  if (kind === "debt") {
    const debt = await getDebt(id);
    if (!debt) throw new Error("Deuda no encontrada");
    await db.execute(
      `UPDATE debt SET satisfied_month = $1, updated_at = datetime('now')
       WHERE id = $2 AND archived_at IS NULL`,
      [month, id],
    );
    // Registra la cuota del mes si aún no hay pago para ese período.
    const existing = await db.select<{ c: number }[]>(
      `SELECT COUNT(*) AS c FROM debt_payment
       WHERE debt_id = $1 AND period_month = $2`,
      [id, month],
    );
    if ((existing[0]?.c ?? 0) === 0) {
      await addDebtPayment({
        debtId: id,
        amountMinor: debt.minPaymentMinor,
        periodMonth: month,
        paidAt: todayIso(),
        source: "quick",
        note: "Marcada pagada este mes",
      });
    }
  } else {
    const sub = await getSubscription(id);
    if (!sub) throw new Error("Suscripción no encontrada");
    const paidAt = todayIso();
    const nextCharge =
      sub.nextCharge != null
        ? advanceChargeDate(sub.nextCharge, sub.cycle)
        : null;
    await db.execute(
      `UPDATE subscription
       SET satisfied_month = $1, satisfied_at = $2, next_charge = $3,
           updated_at = datetime('now')
       WHERE id = $4 AND active = 1`,
      [month, paidAt, nextCharge ?? sub.nextCharge, id],
    );
  }
}

/** Quita la marca de pagada/al día del mes. */
export async function clearObligationSatisfied(
  kind: "debt" | "subscription",
  id: string,
): Promise<void> {
  const db = await getDb();
  if (kind === "debt") {
    const month = currentPeriodMonth();
    await db.execute(
      `UPDATE debt SET satisfied_month = NULL, updated_at = datetime('now')
       WHERE id = $1 AND archived_at IS NULL`,
      [id],
    );
    // Solo borra el pago quick del mes (no toca historial del agente/manual).
    await db.execute(
      `DELETE FROM debt_payment
       WHERE debt_id = $1 AND period_month = $2 AND source = 'quick'`,
      [id, month],
    );
  } else {
    const sub = await getSubscription(id);
    if (!sub) throw new Error("Suscripción no encontrada");
    // Si se avanzó next_charge al marcar, revertir un ciclo.
    const nextCharge =
      sub.satisfiedAt != null && sub.nextCharge != null
        ? rollbackChargeDate(sub.nextCharge, sub.cycle)
        : sub.nextCharge;
    await db.execute(
      `UPDATE subscription
       SET satisfied_month = NULL, satisfied_at = NULL, next_charge = $1,
           updated_at = datetime('now')
       WHERE id = $2 AND active = 1`,
      [nextCharge, id],
    );
  }
}

/** Soft-delete: deja de contar en obligaciones. */
export async function deactivateSubscription(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE subscription SET active = 0, updated_at = datetime('now')
     WHERE id = $1 AND active = 1`,
    [id],
  );
}

// --- Pagos de deuda ---

export async function listDebtPayments(
  debtId: string,
): Promise<DebtPayment[]> {
  const db = await getDb();
  const rows = await db.select<DebtPaymentRow[]>(
    `SELECT * FROM debt_payment WHERE debt_id = $1
     ORDER BY period_month DESC, paid_at DESC`,
    [debtId],
  );
  return rows.map(mapDebtPayment);
}

/**
 * Registra una cuota pagada. No baja el saldo por sí sola —
 * si el pago también reduce el saldo, el agente/UI llama updateDebt aparte.
 */
export async function addDebtPayment(input: {
  debtId: string;
  amountMinor?: number | null;
  periodMonth?: string;
  paidAt?: string;
  note?: string | null;
  source?: DebtPaymentSource;
  /** Si true, baja balance_minor por amountMinor (nunca bajo 0). */
  applyToBalance?: boolean;
}): Promise<DebtPayment> {
  const debt = await getDebt(input.debtId);
  if (!debt) throw new Error("Deuda no encontrada");

  const periodMonth = input.periodMonth ?? currentPeriodMonth();
  const paidAt = input.paidAt ?? todayIso();
  const amountMinor =
    input.amountMinor !== undefined ? input.amountMinor : null;
  const source = input.source ?? "manual";
  const id = newId();

  const db = await getDb();
  await db.execute(
    `INSERT INTO debt_payment
       (id, debt_id, amount_minor, currency, period_month, paid_at, note, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      input.debtId,
      amountMinor,
      debt.currency,
      periodMonth,
      paidAt,
      input.note ?? null,
      source,
    ],
  );

  if (
    input.applyToBalance &&
    amountMinor != null &&
    amountMinor > 0
  ) {
    const next = Math.max(0, debt.balanceMinor - amountMinor);
    await db.execute(
      `UPDATE debt SET balance_minor = $1, updated_at = datetime('now')
       WHERE id = $2 AND archived_at IS NULL`,
      [next, input.debtId],
    );
  }

  // Si el pago es del mes corriente, marca satisfied.
  if (periodMonth === currentPeriodMonth()) {
    await db.execute(
      `UPDATE debt SET satisfied_month = $1, updated_at = datetime('now')
       WHERE id = $2 AND archived_at IS NULL`,
      [periodMonth, input.debtId],
    );
  }

  return {
    id,
    debtId: input.debtId,
    amountMinor,
    currency: debt.currency,
    periodMonth,
    paidAt,
    note: input.note ?? null,
    source,
  };
}

/**
 * Registra N cuotas pasadas sin monto (cuando el usuario dice
 * "ya pagué 5 cuotas" sin detallar montos).
 */
export async function addPastDebtInstallments(input: {
  debtId: string;
  count: number;
  /** Mes de la última cuota pagada (YYYY-MM); default = mes anterior. */
  lastPeriodMonth?: string;
  note?: string | null;
}): Promise<number> {
  if (input.count <= 0) return 0;
  const debt = await getDebt(input.debtId);
  if (!debt) throw new Error("Deuda no encontrada");

  let cursor = input.lastPeriodMonth;
  if (!cursor) {
    const [y, m] = currentPeriodMonth().split("-").map(Number);
    const d = new Date(y, m - 2, 1); // mes anterior
    cursor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  for (let i = 0; i < input.count; i++) {
    const [y, m] = cursor.split("-").map(Number);
    const period = new Date(y, m - 1 - i, 1);
    const periodMonth = `${period.getFullYear()}-${String(period.getMonth() + 1).padStart(2, "0")}`;
    await addDebtPayment({
      debtId: input.debtId,
      amountMinor: null,
      periodMonth,
      paidAt: `${periodMonth}-01`,
      source: "agent",
      note: input.note ?? `Cuota histórica (${i + 1}/${input.count})`,
    });
  }
  return input.count;
}

/**
 * Ajusta el total de cuotas registradas al número declarado.
 * Suma cuotas históricas si faltan; borra las más antiguas si sobran.
 * No toca el saldo.
 */
export async function setDebtPaymentsCount(
  debtId: string,
  targetCount: number,
): Promise<void> {
  if (!Number.isInteger(targetCount) || targetCount < 0 || targetCount > 360) {
    throw new Error("Cuotas pagadas: usa un entero entre 0 y 360.");
  }
  const debt = await getDebt(debtId);
  if (!debt) throw new Error("Deuda no encontrada");

  const current = debt.paymentsCount;
  if (targetCount === current) return;

  if (targetCount > current) {
    const toAdd = targetCount - current;
    // Colocar las nuevas antes de las existentes (o mes anterior si no hay).
    const payments = await listDebtPayments(debtId);
    let lastPeriodMonth: string | undefined;
    if (payments.length > 0) {
      const oldest = [...payments].sort((a, b) =>
        a.periodMonth < b.periodMonth ? -1 : a.periodMonth > b.periodMonth ? 1 : 0,
      )[0];
      const [y, m] = oldest.periodMonth.split("-").map(Number);
      const prev = new Date(y, m - 2, 1);
      lastPeriodMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
    }
    await addPastDebtInstallments({
      debtId,
      count: toAdd,
      lastPeriodMonth,
      note: "Cuotas ya pagadas (ajuste manual)",
    });
    return;
  }

  // target < current: borrar las más antiguas primero.
  const payments = await listDebtPayments(debtId);
  const sorted = [...payments].sort((a, b) =>
    a.periodMonth < b.periodMonth
      ? -1
      : a.periodMonth > b.periodMonth
        ? 1
        : a.paidAt < b.paidAt
          ? -1
          : 1,
  );
  const toRemove = sorted.slice(0, current - targetCount);
  const db = await getDb();
  for (const p of toRemove) {
    await db.execute(`DELETE FROM debt_payment WHERE id = $1`, [p.id]);
  }
}

// --- Metas ---

type GoalRow = {
  id: string;
  title: string;
  target_amount_minor: number;
  currency: Currency;
  deadline: string | null;
  status: GoalStatus;
  plan_monthly_minor: number | null;
  saved_minor: number | null;
};

const GOAL_SELECT = `
  SELECT g.id, g.title, g.target_amount_minor, g.currency, g.deadline, g.status, g.plan_monthly_minor,
         (SELECT COALESCE(SUM(c.amount_minor), 0) FROM goal_contribution c WHERE c.goal_id = g.id) AS saved_minor
  FROM goal g`;

function mapGoal(row: GoalRow): Goal {
  return {
    id: row.id,
    title: row.title,
    targetAmountMinor: row.target_amount_minor,
    currency: row.currency,
    deadline: row.deadline,
    status: row.status,
    planMonthlyMinor: row.plan_monthly_minor,
    savedMinor: row.saved_minor ?? 0,
  };
}

export async function listGoals(): Promise<Goal[]> {
  const db = await getDb();
  const rows = await db.select<GoalRow[]>(
    `${GOAL_SELECT} ORDER BY g.created_at`,
  );
  return rows.map(mapGoal);
}

export async function listActiveGoals(): Promise<Goal[]> {
  const db = await getDb();
  const rows = await db.select<GoalRow[]>(
    `${GOAL_SELECT} WHERE g.status = 'active' ORDER BY g.created_at`,
  );
  return rows.map(mapGoal);
}

export async function getGoal(id: string): Promise<Goal | null> {
  const db = await getDb();
  const rows = await db.select<GoalRow[]>(`${GOAL_SELECT} WHERE g.id = $1`, [
    id,
  ]);
  const row = rows[0];
  return row ? mapGoal(row) : null;
}

export async function createGoal(input: {
  title: string;
  targetAmountMinor: number;
  currency?: Currency;
  deadline?: string | null;
}): Promise<Goal> {
  const db = await getDb();
  const id = newId();
  const currency = input.currency ?? "COP";
  const deadline = input.deadline ?? null;
  await db.execute(
    `INSERT INTO goal (id, title, target_amount_minor, currency, deadline)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, input.title, input.targetAmountMinor, currency, deadline],
  );
  return {
    id,
    title: input.title,
    targetAmountMinor: input.targetAmountMinor,
    currency,
    deadline,
    status: "active",
    planMonthlyMinor: null,
    savedMinor: 0,
  };
}

export async function updateGoal(
  id: string,
  patch: {
    title?: string;
    targetAmountMinor?: number;
    deadline?: string | null;
    currency?: Currency;
  },
): Promise<void> {
  const current = await getGoal(id);
  if (!current) throw new Error("Meta no encontrada");

  const title = patch.title ?? current.title;
  const target = patch.targetAmountMinor ?? current.targetAmountMinor;
  const deadline =
    patch.deadline !== undefined ? patch.deadline : current.deadline;
  const currency = patch.currency ?? current.currency;

  const db = await getDb();
  await db.execute(
    `UPDATE goal
     SET title = $1, target_amount_minor = $2, deadline = $3, currency = $4,
         updated_at = datetime('now')
     WHERE id = $5`,
    [title, target, deadline, currency, id],
  );
}

export async function setGoalPlan(
  id: string,
  planMonthlyMinor: number | null,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE goal SET plan_monthly_minor = $1, updated_at = datetime('now') WHERE id = $2`,
    [planMonthlyMinor, id],
  );
}

export async function setGoalStatus(
  id: string,
  status: GoalStatus,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE goal SET status = $1, updated_at = datetime('now') WHERE id = $2`,
    [status, id],
  );
}

/** Registra aporte; si con esto se llega al target, marca la meta completed. */
export async function addContribution(input: {
  goalId: string;
  amountMinor: number;
  note?: string | null;
}): Promise<GoalContribution> {
  const goal = await getGoal(input.goalId);
  if (!goal) throw new Error("Meta no encontrada");

  const db = await getDb();
  const id = newId();
  await db.execute(
    `INSERT INTO goal_contribution (id, goal_id, amount_minor, currency, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, input.goalId, input.amountMinor, goal.currency, input.note ?? null],
  );

  if (
    goal.status === "active" &&
    goal.savedMinor + input.amountMinor >= goal.targetAmountMinor
  ) {
    await setGoalStatus(input.goalId, "completed");
  }

  return {
    id,
    goalId: input.goalId,
    amountMinor: input.amountMinor,
    currency: goal.currency,
    contributedAt: new Date().toISOString(),
    note: input.note ?? null,
  };
}

// --- Inversiones (cajitas + CDT; docs/domains/investments.md) ---

type InvestmentRow = {
  id: string;
  label: string;
  kind: InvestmentKind;
  provider: string | null;
  principal_minor: number;
  currency: Currency;
  annual_rate_bp: number | null;
  opened_at: string | null;
  matures_at: string | null;
  auto_renew: number;
  bank_account_id: string | null;
  status: InvestmentStatus;
  closed_at: string | null;
};

function mapInvestment(row: InvestmentRow): Investment {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    provider: row.provider,
    principalMinor: row.principal_minor,
    currency: row.currency,
    annualRateBp: row.annual_rate_bp,
    openedAt: row.opened_at,
    maturesAt: row.matures_at,
    autoRenew: row.auto_renew === 1,
    bankAccountId: row.bank_account_id,
    status: row.status,
    closedAt: row.closed_at,
  };
}

export async function listActiveInvestments(): Promise<Investment[]> {
  const db = await getDb();
  const rows = await db.select<InvestmentRow[]>(
    `SELECT * FROM investment WHERE status = 'active'
     ORDER BY matures_at IS NULL, matures_at, created_at`,
  );
  return rows.map(mapInvestment);
}

export async function getInvestment(id: string): Promise<Investment | null> {
  const db = await getDb();
  const rows = await db.select<InvestmentRow[]>(
    "SELECT * FROM investment WHERE id = $1 AND status = 'active'",
    [id],
  );
  const row = rows[0];
  return row ? mapInvestment(row) : null;
}

export async function createInvestment(input: {
  label: string;
  kind: InvestmentKind;
  principalMinor: number;
  currency?: Currency;
  provider?: string | null;
  annualRateBp?: number | null;
  openedAt?: string | null;
  maturesAt?: string | null;
  autoRenew?: boolean;
  bankAccountId?: string | null;
}): Promise<Investment> {
  const db = await getDb();
  const id = newId();
  const currency = input.currency ?? "COP";
  await db.execute(
    `INSERT INTO investment
       (id, label, kind, provider, principal_minor, currency, annual_rate_bp,
        opened_at, matures_at, auto_renew, bank_account_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      id,
      input.label,
      input.kind,
      input.provider ?? null,
      input.principalMinor,
      currency,
      input.annualRateBp ?? null,
      input.openedAt ?? null,
      input.maturesAt ?? null,
      input.autoRenew ? 1 : 0,
      input.bankAccountId ?? null,
    ],
  );
  return {
    id,
    label: input.label,
    kind: input.kind,
    provider: input.provider ?? null,
    principalMinor: input.principalMinor,
    currency,
    annualRateBp: input.annualRateBp ?? null,
    openedAt: input.openedAt ?? null,
    maturesAt: input.maturesAt ?? null,
    autoRenew: input.autoRenew ?? false,
    bankAccountId: input.bankAccountId ?? null,
    status: "active",
    closedAt: null,
  };
}

export async function updateInvestment(
  id: string,
  patch: {
    label?: string;
    provider?: string | null;
    principalMinor?: number;
    currency?: Currency;
    annualRateBp?: number | null;
    openedAt?: string | null;
    maturesAt?: string | null;
    autoRenew?: boolean;
  },
): Promise<void> {
  const current = await getInvestment(id);
  if (!current) throw new Error("Inversión no encontrada");

  const label = patch.label ?? current.label;
  const provider =
    patch.provider !== undefined ? patch.provider : current.provider;
  const principalMinor = patch.principalMinor ?? current.principalMinor;
  const currency = patch.currency ?? current.currency;
  const annualRateBp =
    patch.annualRateBp !== undefined
      ? patch.annualRateBp
      : current.annualRateBp;
  const openedAt =
    patch.openedAt !== undefined ? patch.openedAt : current.openedAt;
  const maturesAt =
    patch.maturesAt !== undefined ? patch.maturesAt : current.maturesAt;
  const autoRenew = patch.autoRenew ?? current.autoRenew;

  const db = await getDb();
  await db.execute(
    `UPDATE investment
     SET label = $1, provider = $2, principal_minor = $3, currency = $4,
         annual_rate_bp = $5, opened_at = $6, matures_at = $7, auto_renew = $8,
         updated_at = datetime('now')
     WHERE id = $9 AND status = 'active'`,
    [
      label,
      provider,
      principalMinor,
      currency,
      annualRateBp,
      openedAt,
      maturesAt,
      autoRenew ? 1 : 0,
      id,
    ],
  );
}

/** Retiro o vencimiento: sale de la foto; el registro queda cerrado. */
export async function closeInvestment(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE investment
     SET status = 'closed', closed_at = datetime('now'), updated_at = datetime('now')
     WHERE id = $1 AND status = 'active'`,
    [id],
  );
}

// --- Tasas de cambio ---

type RateRow = {
  pair: ExchangeRate["pair"];
  rate: number;
  as_of: string;
  source: string;
};

export async function listExchangeRates(): Promise<ExchangeRate[]> {
  const db = await getDb();
  const rows = await db.select<RateRow[]>(
    "SELECT pair, rate, as_of, source FROM exchange_rate",
  );
  return rows.map((r) => ({
    pair: r.pair,
    rate: r.rate,
    asOf: r.as_of,
    source: r.source,
  }));
}

export async function upsertExchangeRate(rate: ExchangeRate): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO exchange_rate (pair, rate, as_of, source, updated_at)
     VALUES ($1, $2, $3, $4, datetime('now'))
     ON CONFLICT(pair) DO UPDATE SET
       rate = excluded.rate, as_of = excluded.as_of,
       source = excluded.source, updated_at = excluded.updated_at`,
    [rate.pair, rate.rate, rate.asOf, rate.source],
  );
}

export async function loadLedgerSnapshot() {
  const [
    profile,
    incomes,
    subscriptions,
    goals,
    accounts,
    investments,
    exchangeRates,
  ] = await Promise.all([
    loadProfile(),
    listActiveIncome(),
    listActiveSubscriptions(),
    listActiveGoals(),
    listBankAccounts(),
    listActiveInvestments(),
    listExchangeRates(),
  ]);

  // Tarjetas con deuda declarada → aparecen en Obligaciones.
  const debts = await syncAllCreditDebts(accounts);

  const rates: { USDCOP?: number; MXNCOP?: number } = {};
  for (const r of exchangeRates) {
    if (r.pair === "USDCOP") rates.USDCOP = r.rate;
    if (r.pair === "MXNCOP") rates.MXNCOP = r.rate;
  }

  return {
    profile,
    incomes,
    debts,
    subscriptions,
    goals,
    accounts,
    investments,
    rates,
    exchangeRates,
  };
}

export type LedgerSnapshot = Awaited<ReturnType<typeof loadLedgerSnapshot>>;
