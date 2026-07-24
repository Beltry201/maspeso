/** Persistencia del plan de pagos (fila única id=1). */
import { getDb } from "@/lib/db";
import type {
  Currency,
  PaymentPlanAllocation,
  PaymentPlanMode,
  PaymentPlanRow,
} from "@/lib/types";

type Row = {
  mode: string | null;
  locked_at: string | null;
  allocations_json: string;
  priority_debt_ids_json: string | null;
  living_buffer_cop: number | null;
  goal_id: string | null;
  goal_amount_minor: number | null;
  income_anchor_cop: number | null;
  free_anchor_cop: number | null;
  updated_at: string;
};

function parseAllocations(json: string): PaymentPlanAllocation[] {
  try {
    const raw = JSON.parse(json) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (a): a is PaymentPlanAllocation =>
          !!a &&
          typeof a === "object" &&
          typeof (a as PaymentPlanAllocation).debtId === "string" &&
          typeof (a as PaymentPlanAllocation).amountMinor === "number" &&
          ((a as PaymentPlanAllocation).currency === "COP" ||
            (a as PaymentPlanAllocation).currency === "USD" ||
            (a as PaymentPlanAllocation).currency === "MXN"),
      )
      .map((a) => ({
        debtId: a.debtId,
        amountMinor: a.amountMinor,
        currency: a.currency as Currency,
      }));
  } catch {
    return [];
  }
}

function parsePriorityIds(json: string | null): string[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is string => typeof id === "string" && !!id.trim());
  } catch {
    return [];
  }
}

function mapRow(row: Row): PaymentPlanRow {
  const mode =
    row.mode === "live" || row.mode === "fixed"
      ? (row.mode as PaymentPlanMode)
      : null;
  return {
    mode,
    lockedAt: row.locked_at,
    allocations: parseAllocations(row.allocations_json),
    priorityDebtIds: parsePriorityIds(row.priority_debt_ids_json),
    livingBufferCop: row.living_buffer_cop ?? null,
    goalId: row.goal_id,
    goalAmountMinor: row.goal_amount_minor,
    incomeAnchorCop: row.income_anchor_cop,
    freeAnchorCop: row.free_anchor_cop,
    updatedAt: row.updated_at,
  };
}

const SELECT = `SELECT mode, locked_at, allocations_json, priority_debt_ids_json,
            living_buffer_cop, goal_id, goal_amount_minor, income_anchor_cop,
            free_anchor_cop, updated_at
     FROM payment_plan WHERE id = 1`;

export async function getPaymentPlanRow(): Promise<PaymentPlanRow> {
  const db = await getDb();
  const rows = await db.select<Row[]>(SELECT);
  if (rows[0]) return mapRow(rows[0]);
  await db.execute(
    `INSERT OR IGNORE INTO payment_plan (id, mode, allocations_json) VALUES (1, NULL, '[]')`,
  );
  return {
    mode: null,
    lockedAt: null,
    allocations: [],
    priorityDebtIds: [],
    livingBufferCop: null,
    goalId: null,
    goalAmountMinor: null,
    incomeAnchorCop: null,
    freeAnchorCop: null,
    updatedAt: new Date().toISOString(),
  };
}

/** Pasa a vivo: limpia allocations fijas, conserva prioridad y buffer de vida. */
export async function setPaymentPlanLive(): Promise<PaymentPlanRow> {
  const db = await getDb();
  await db.execute(
    `UPDATE payment_plan SET
       mode = 'live',
       locked_at = NULL,
       allocations_json = '[]',
       goal_id = NULL,
       goal_amount_minor = NULL,
       income_anchor_cop = NULL,
       free_anchor_cop = NULL,
       updated_at = datetime('now')
     WHERE id = 1`,
  );
  return getPaymentPlanRow();
}

export async function setPaymentPlanPriority(
  debtIds: string[],
): Promise<PaymentPlanRow> {
  const db = await getDb();
  await db.execute(
    `UPDATE payment_plan SET
       priority_debt_ids_json = $1,
       updated_at = datetime('now')
     WHERE id = 1`,
    [JSON.stringify(debtIds)],
  );
  return getPaymentPlanRow();
}

export async function setPaymentPlanLivingBuffer(
  livingBufferCop: number | null,
): Promise<PaymentPlanRow> {
  const db = await getDb();
  await db.execute(
    `UPDATE payment_plan SET
       living_buffer_cop = $1,
       updated_at = datetime('now')
     WHERE id = 1`,
    [livingBufferCop],
  );
  return getPaymentPlanRow();
}

export async function lockPaymentPlan(input: {
  allocations: PaymentPlanAllocation[];
  goalId: string | null;
  goalAmountMinor: number | null;
  incomeAnchorCop: number;
  freeAnchorCop: number;
}): Promise<PaymentPlanRow> {
  const db = await getDb();
  await db.execute(
    `UPDATE payment_plan SET
       mode = 'fixed',
       locked_at = datetime('now'),
       allocations_json = $1,
       goal_id = $2,
       goal_amount_minor = $3,
       income_anchor_cop = $4,
       free_anchor_cop = $5,
       updated_at = datetime('now')
     WHERE id = 1`,
    [
      JSON.stringify(input.allocations),
      input.goalId,
      input.goalAmountMinor,
      input.incomeAnchorCop,
      input.freeAnchorCop,
    ],
  );
  return getPaymentPlanRow();
}

export async function setPaymentPlanMode(
  mode: PaymentPlanMode,
): Promise<PaymentPlanRow> {
  if (mode === "live") return setPaymentPlanLive();
  const db = await getDb();
  await db.execute(
    `UPDATE payment_plan SET
       mode = 'fixed',
       updated_at = datetime('now')
     WHERE id = 1`,
  );
  return getPaymentPlanRow();
}

export async function clearPaymentPlan(): Promise<PaymentPlanRow> {
  const db = await getDb();
  await db.execute(
    `UPDATE payment_plan SET
       mode = NULL,
       locked_at = NULL,
       allocations_json = '[]',
       priority_debt_ids_json = '[]',
       living_buffer_cop = NULL,
       goal_id = NULL,
       goal_amount_minor = NULL,
       income_anchor_cop = NULL,
       free_anchor_cop = NULL,
       updated_at = datetime('now')
     WHERE id = 1`,
  );
  return getPaymentPlanRow();
}
