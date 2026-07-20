import { getDb } from "./db";
import { newId } from "./ids";
import type {
  Currency,
  Debt,
  DebtKind,
  IncomeCertainty,
  IncomeFrequency,
  IncomeStream,
  Profile,
  Subscription,
  SubscriptionCycle,
} from "./types";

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
};

type SubRow = {
  id: string;
  label: string;
  amount_minor: number;
  currency: Currency;
  cycle: SubscriptionCycle;
  next_charge: string | null;
  active: number;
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
}): Promise<Debt> {
  const db = await getDb();
  const id = newId();
  const minPayment = input.minPaymentMinor ?? null;
  await db.execute(
    `INSERT INTO debt (id, label, kind, balance_minor, currency, min_payment_minor)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, input.label, input.kind, input.balanceMinor, input.currency, minPayment],
  );
  return {
    id,
    label: input.label,
    kind: input.kind,
    balanceMinor: input.balanceMinor,
    currency: input.currency,
    minPaymentMinor: minPayment,
    interestNote: null,
    dueDay: null,
    archivedAt: null,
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
}): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ id: string }[]>(
    "SELECT id FROM income_stream WHERE archived_at IS NULL ORDER BY created_at LIMIT 1",
  );
  const row = rows[0];
  if (!row) {
    await createIncome({
      label: "Ingreso principal",
      amountMinor: input.amountMinor,
      currency: "COP",
      frequency: input.frequency ?? "monthly",
      certainty: "certain",
    });
    return;
  }
  if (input.frequency) {
    await db.execute(
      `UPDATE income_stream SET amount_minor = $1, frequency = $2, updated_at = datetime('now') WHERE id = $3`,
      [input.amountMinor, input.frequency, row.id],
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
    balanceMinor?: number;
    minPaymentMinor?: number | null;
  },
): Promise<void> {
  const current = await getDebt(id);
  if (!current) throw new Error("Deuda no encontrada");

  const label = patch.label ?? current.label;
  const balanceMinor = patch.balanceMinor ?? current.balanceMinor;
  const minPaymentMinor =
    patch.minPaymentMinor !== undefined
      ? patch.minPaymentMinor
      : current.minPaymentMinor;

  const db = await getDb();
  await db.execute(
    `UPDATE debt
     SET label = $1, balance_minor = $2, min_payment_minor = $3, updated_at = datetime('now')
     WHERE id = $4 AND archived_at IS NULL`,
    [label, balanceMinor, minPaymentMinor, id],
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
  },
): Promise<void> {
  const current = await getSubscription(id);
  if (!current) throw new Error("Suscripción no encontrada");

  const label = patch.label ?? current.label;
  const amountMinor = patch.amountMinor ?? current.amountMinor;

  const db = await getDb();
  await db.execute(
    `UPDATE subscription
     SET label = $1, amount_minor = $2, updated_at = datetime('now')
     WHERE id = $3 AND active = 1`,
    [label, amountMinor, id],
  );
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

export async function loadLedgerSnapshot() {
  const [profile, incomes, debts, subscriptions] = await Promise.all([
    loadProfile(),
    listActiveIncome(),
    listActiveDebts(),
    listActiveSubscriptions(),
  ]);
  return { profile, incomes, debts, subscriptions };
}
