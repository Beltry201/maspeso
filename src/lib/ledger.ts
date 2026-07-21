import { todayIso } from "./agent/environment";
import { getDb } from "./db";
import { newId } from "./ids";
import type {
  Currency,
  Debt,
  DebtKind,
  ExchangeRate,
  Goal,
  GoalContribution,
  GoalStatus,
  IncomeCertainty,
  IncomeFrequency,
  IncomeStream,
  Profile,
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
  cash_on_hand_minor: number | null;
  cash_on_hand_currency: Currency | null;
};

type IncomeRow = {
  id: string;
  label: string;
  amount_minor: number;
  currency: Currency;
  frequency: IncomeFrequency;
  certainty: IncomeCertainty;
  next_date: string | null;
  archived_at: string | null;
};

type DebtRow = {
  id: string;
  label: string;
  kind: DebtKind;
  balance_minor: number;
  currency: Currency;
  min_payment_minor: number | null;
  interest_note: string | null;
  due_day: number | null;
  archived_at: string | null;
  satisfied_month: string | null;
};

type SubRow = {
  id: string;
  label: string;
  amount_minor: number;
  currency: Currency;
  cycle: SubscriptionCycle;
  next_charge: string | null;
  active: number;
  satisfied_month: string | null;
};

function mapProfile(row: ProfileRow): Profile {
  return {
    id: 1,
    baseCurrency: row.base_currency,
    timezone: row.timezone,
    displayName: row.display_name,
    cashOnHandMinor: row.cash_on_hand_minor,
    cashOnHandCurrency: row.cash_on_hand_currency,
  };
}

function mapIncome(row: IncomeRow): IncomeStream {
  return {
    id: row.id,
    label: row.label,
    amountMinor: row.amount_minor,
    currency: row.currency,
    frequency: row.frequency,
    certainty: row.certainty,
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
    currency: row.currency,
    minPaymentMinor: row.min_payment_minor,
    interestNote: row.interest_note,
    dueDay: row.due_day,
    archivedAt: row.archived_at,
    satisfiedMonth: row.satisfied_month ?? null,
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
  };
}

export async function loadProfile(): Promise<Profile> {
  const db = await getDb();
  const rows = await db.select<ProfileRow[]>(
    "SELECT id, base_currency, timezone, display_name, cash_on_hand_minor, cash_on_hand_currency FROM profile WHERE id = 1",
  );
  const row = rows[0];
  if (!row) {
    throw new Error("Perfil no encontrado");
  }
  return mapProfile(row);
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
    "SELECT * FROM debt WHERE archived_at IS NULL ORDER BY created_at",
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
}): Promise<IncomeStream> {
  const db = await getDb();
  const id = newId();
  const certainty = input.certainty ?? "certain";
  await db.execute(
    `INSERT INTO income_stream (id, label, amount_minor, currency, frequency, certainty)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, input.label, input.amountMinor, input.currency, input.frequency, certainty],
  );
  return {
    id,
    label: input.label,
    amountMinor: input.amountMinor,
    currency: input.currency,
    frequency: input.frequency,
    certainty,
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
}): Promise<Debt> {
  const db = await getDb();
  const id = newId();
  const minPayment = input.minPaymentMinor ?? null;
  const dueDay = input.dueDay ?? null;
  await db.execute(
    `INSERT INTO debt (id, label, kind, balance_minor, currency, min_payment_minor, due_day)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      input.label,
      input.kind,
      input.balanceMinor,
      input.currency,
      minPayment,
      dueDay,
    ],
  );
  return {
    id,
    label: input.label,
    kind: input.kind,
    balanceMinor: input.balanceMinor,
    currency: input.currency,
    minPaymentMinor: minPayment,
    interestNote: null,
    dueDay,
    archivedAt: null,
    satisfiedMonth: null,
  };
}

export async function createSubscription(input: {
  label: string;
  amountMinor: number;
  currency: Currency;
  cycle?: SubscriptionCycle;
}): Promise<Subscription> {
  const db = await getDb();
  const id = newId();
  const cycle = input.cycle ?? "monthly";
  await db.execute(
    `INSERT INTO subscription (id, label, amount_minor, currency, cycle, active)
     VALUES ($1, $2, $3, $4, $5, 1)`,
    [id, input.label, input.amountMinor, input.currency, cycle],
  );
  return {
    id,
    label: input.label,
    amountMinor: input.amountMinor,
    currency: input.currency,
    cycle,
    nextCharge: null,
    active: true,
    satisfiedMonth: null,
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
  const db = await getDb();
  const rows = await db.select<{ id: string }[]>(
    "SELECT id FROM income_stream WHERE archived_at IS NULL ORDER BY created_at LIMIT 1",
  );
  const row = rows[0];
  const currency = input.currency ?? "COP";
  if (!row) {
    await createIncome({
      label: "Ingreso principal",
      amountMinor: input.amountMinor,
      currency,
      frequency: input.frequency ?? "monthly",
      certainty: "certain",
    });
    return;
  }
  if (input.frequency) {
    await db.execute(
      `UPDATE income_stream
       SET amount_minor = $1, frequency = $2, currency = $3, updated_at = datetime('now')
       WHERE id = $4`,
      [input.amountMinor, input.frequency, currency, row.id],
    );
  } else if (input.currency) {
    await db.execute(
      `UPDATE income_stream
       SET amount_minor = $1, currency = $2, updated_at = datetime('now')
       WHERE id = $3`,
      [input.amountMinor, currency, row.id],
    );
  } else {
    await db.execute(
      `UPDATE income_stream SET amount_minor = $1, updated_at = datetime('now') WHERE id = $2`,
      [input.amountMinor, row.id],
    );
  }
}

export async function getDebt(id: string): Promise<Debt | null> {
  const db = await getDb();
  const rows = await db.select<DebtRow[]>(
    "SELECT * FROM debt WHERE id = $1 AND archived_at IS NULL",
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
    minPaymentMinor?: number | null;
    currency?: Currency;
    dueDay?: number | null;
  },
): Promise<void> {
  const current = await getDebt(id);
  if (!current) throw new Error("Deuda no encontrada");

  const label = patch.label ?? current.label;
  const kind = patch.kind ?? current.kind;
  const balanceMinor = patch.balanceMinor ?? current.balanceMinor;
  const minPaymentMinor =
    patch.minPaymentMinor !== undefined
      ? patch.minPaymentMinor
      : current.minPaymentMinor;
  const currency = patch.currency ?? current.currency;
  const dueDay =
    patch.dueDay !== undefined ? patch.dueDay : current.dueDay;

  // Actualizar saldo/cuota = “al día” este mes (fallback de pagada).
  const moneyTouched =
    patch.balanceMinor !== undefined || patch.minPaymentMinor !== undefined;
  const satisfiedMonth = moneyTouched
    ? currentPeriodMonth()
    : current.satisfiedMonth;

  const db = await getDb();
  await db.execute(
    `UPDATE debt
     SET label = $1, kind = $2, balance_minor = $3, min_payment_minor = $4,
         currency = $5, due_day = $6, satisfied_month = $7,
         updated_at = datetime('now')
     WHERE id = $8 AND archived_at IS NULL`,
    [
      label,
      kind,
      balanceMinor,
      minPaymentMinor,
      currency,
      dueDay,
      satisfiedMonth,
      id,
    ],
  );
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
  },
): Promise<void> {
  const current = await getSubscription(id);
  if (!current) throw new Error("Suscripción no encontrada");

  const label = patch.label ?? current.label;
  const amountMinor = patch.amountMinor ?? current.amountMinor;
  const currency = patch.currency ?? current.currency;
  const cycle = patch.cycle ?? current.cycle;
  const moneyTouched =
    patch.amountMinor !== undefined || patch.cycle !== undefined;
  const satisfiedMonth = moneyTouched
    ? currentPeriodMonth()
    : current.satisfiedMonth;

  const db = await getDb();
  await db.execute(
    `UPDATE subscription
     SET label = $1, amount_minor = $2, currency = $3, cycle = $4,
         satisfied_month = $5, updated_at = datetime('now')
     WHERE id = $6 AND active = 1`,
    [label, amountMinor, currency, cycle, satisfiedMonth, id],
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
    await db.execute(
      `UPDATE debt SET satisfied_month = $1, updated_at = datetime('now')
       WHERE id = $2 AND archived_at IS NULL`,
      [month, id],
    );
  } else {
    await db.execute(
      `UPDATE subscription SET satisfied_month = $1, updated_at = datetime('now')
       WHERE id = $2 AND active = 1`,
      [month, id],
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
    await db.execute(
      `UPDATE debt SET satisfied_month = NULL, updated_at = datetime('now')
       WHERE id = $1 AND archived_at IS NULL`,
      [id],
    );
  } else {
    await db.execute(
      `UPDATE subscription SET satisfied_month = NULL, updated_at = datetime('now')
       WHERE id = $1 AND active = 1`,
      [id],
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
  const [profile, incomes, debts, subscriptions, goals, exchangeRates] =
    await Promise.all([
      loadProfile(),
      listActiveIncome(),
      listActiveDebts(),
      listActiveSubscriptions(),
      listActiveGoals(),
      listExchangeRates(),
    ]);

  const rates: { USDCOP?: number; MXNCOP?: number } = {};
  for (const r of exchangeRates) {
    if (r.pair === "USDCOP") rates.USDCOP = r.rate;
    if (r.pair === "MXNCOP") rates.MXNCOP = r.rate;
  }

  return { profile, incomes, debts, subscriptions, goals, rates };
}
