import { getDb } from "../db";
import { errorMessage, logError } from "../diagnostics";
import { newId } from "../ids";
import { createSubscription, listActiveSubscriptions } from "../ledger";
import type {
  ImportBrief,
  ImportSourceKind,
  SubscriptionCycle,
} from "../types";
import { storeStatementFile, suggestDisplayName } from "./statements";

/** Suscripción que el usuario dejó lista en el lote (editable: nombre, monto, ciclo). */
export type SubscriptionToCreate = {
  key: string;
  label: string;
  amountMinor: number;
  cycle: SubscriptionCycle;
};

export type ConfirmImportResult = {
  batchId: string;
  entriesSaved: number;
  subscriptionsCreated: number;
};

export async function confirmImport(input: {
  brief: ImportBrief;
  sourceKind: ImportSourceKind;
  sourceName: string;
  /** Suscripciones que el usuario quiere sumar a fijos, ya editadas (ciclo incluido). */
  subscriptions: SubscriptionToCreate[];
  instrumentId?: string | null;
  fileHash?: string | null;
  /** Archivo original; se guarda en AppData para reabrirlo con biometría. */
  file?: File | null;
  displayName?: string | null;
}): Promise<ConfirmImportResult> {
  const { brief } = input;
  const active = brief.entries.filter((e) => !e.excluded);
  const db = await getDb();
  const batchId = newId();
  const instrumentId = input.instrumentId ?? null;
  const displayName =
    input.displayName?.trim() ||
    suggestDisplayName(brief.periodMonth, input.sourceName);

  if (instrumentId) {
    const dup = await db.select<{ c: number }[]>(
      `SELECT COUNT(*) AS c FROM import_batch
       WHERE instrument_id = $1 AND period_month = $2 AND status = 'confirmed'`,
      [instrumentId, brief.periodMonth],
    );
    if ((dup[0]?.c ?? 0) > 0) {
      throw new Error(
        `Ya guardaste ${brief.periodMonth} para este instrumento. Si necesitas re-importarlo, primero habría que quitar ese mes.`,
      );
    }
  }

  let storedRelpath: string | null = null;
  if (input.file && instrumentId) {
    try {
      storedRelpath = await storeStatementFile({
        instrumentId,
        batchId,
        file: input.file,
      });
    } catch {
      // Metadatos sí; archivo opcional si el FS falla
      storedRelpath = null;
    }
  }

  await db.execute(
    `INSERT INTO import_batch
      (id, source_kind, source_name, period_month, status, brief_json, currency,
       instrument_id, file_hash, display_name, stored_relpath, confirmed_at)
     VALUES ($1, $2, $3, $4, 'confirmed', $5, $6, $7, $8, $9, $10, datetime('now'))`,
    [
      batchId,
      input.sourceKind,
      input.sourceName,
      brief.periodMonth,
      JSON.stringify({
        headline: brief.headline,
        bullets: brief.bullets,
        bankHint: brief.bankHint,
        incomeTotalMinor: brief.incomeTotalMinor,
        expenseTotalMinor: brief.expenseTotalMinor,
        byCategory: brief.byCategory,
        subscriptionsDetected: brief.subscriptionsDetected,
        warnings: brief.warnings,
      }),
      brief.currency,
      instrumentId,
      input.fileHash ?? null,
      displayName,
      storedRelpath,
    ],
  );

  const existing = await listActiveSubscriptions();
  const byLabel = new Map(existing.map((s) => [s.label.toLowerCase(), s]));
  let subscriptionsCreated = 0;

  // Crear suscripciones que el usuario dejó marcadas (con su ciclo editado)
  const subIdByKey = new Map<string, string>();
  for (const sub of input.subscriptions) {
    const existingSub = byLabel.get(sub.label.toLowerCase());
    if (existingSub) {
      subIdByKey.set(sub.key, existingSub.id);
      continue;
    }
    const created = await createSubscription({
      label: sub.label,
      amountMinor: sub.amountMinor,
      currency: brief.currency,
      cycle: sub.cycle,
    });
    subIdByKey.set(sub.key, created.id);
    byLabel.set(sub.label.toLowerCase(), created);
    subscriptionsCreated += 1;
  }

  for (const e of active) {
    const key = e.merchantKey ?? e.label.toLowerCase();
    const subscriptionId =
      e.isSubscription && subIdByKey.has(key)
        ? (subIdByKey.get(key) ?? null)
        : null;
    await db.execute(
      `INSERT INTO ledger_entry
        (id, batch_id, period_month, booked_at, direction, amount_minor, currency,
         category, label, raw_description, merchant_key, is_subscription, subscription_id, instrument_id, excluded, source_kind)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0,'import')`,
      [
        newId(),
        batchId,
        brief.periodMonth,
        e.bookedAt,
        e.direction,
        e.amountMinor,
        e.currency,
        e.category,
        e.label,
        e.rawDescription || null,
        e.merchantKey,
        e.isSubscription ? 1 : 0,
        subscriptionId,
        instrumentId,
      ],
    );
  }

  return {
    batchId,
    entriesSaved: active.length,
    subscriptionsCreated,
  };
}

/** Confirma varios briefs listos en serie; un mes que falle no frena el resto. */
export async function confirmMany(input: {
  items: Array<{
    brief: ImportBrief;
    sourceKind: ImportSourceKind;
    sourceName: string;
    fileHash: string | null;
    file?: File | null;
  }>;
  instrumentId: string;
  subscriptions: SubscriptionToCreate[];
}): Promise<{
  confirmed: number;
  entriesSaved: number;
  subscriptionsCreated: number;
  failures: Array<{ sourceName: string; error: string }>;
}> {
  let confirmed = 0;
  let entriesSaved = 0;
  let subscriptionsCreated = 0;
  const failures: Array<{ sourceName: string; error: string }> = [];

  for (const item of input.items) {
    try {
      const res = await confirmImport({
        brief: item.brief,
        sourceKind: item.sourceKind,
        sourceName: item.sourceName,
        subscriptions: input.subscriptions,
        instrumentId: input.instrumentId,
        fileHash: item.fileHash,
        file: item.file,
      });
      confirmed += 1;
      entriesSaved += res.entriesSaved;
      subscriptionsCreated += res.subscriptionsCreated;
    } catch (err) {
      logError("import", errorMessage(err), {
        kind: "confirm",
        sourceName: item.sourceName,
      });
      failures.push({
        sourceName: item.sourceName,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { confirmed, entriesSaved, subscriptionsCreated, failures };
}

export async function listMonthSummaries(): Promise<
  Array<{
    periodMonth: string;
    incomeMinor: number;
    expenseMinor: number;
    netMinor: number;
    entryCount: number;
  }>
> {
  const db = await getDb();
  const rows = await db.select<
    {
      period_month: string;
      income_minor: number;
      expense_minor: number;
      entry_count: number;
    }[]
  >(
    `SELECT period_month,
       COALESCE(SUM(CASE WHEN direction = 'in' AND excluded = 0 THEN amount_minor ELSE 0 END), 0) AS income_minor,
       COALESCE(SUM(CASE WHEN direction = 'out' AND excluded = 0 THEN amount_minor ELSE 0 END), 0) AS expense_minor,
       COUNT(*) AS entry_count
     FROM ledger_entry
     WHERE excluded = 0
     GROUP BY period_month
     ORDER BY period_month DESC`,
  );
  return rows.map((r) => ({
    periodMonth: r.period_month,
    incomeMinor: r.income_minor,
    expenseMinor: r.expense_minor,
    netMinor: r.income_minor - r.expense_minor,
    entryCount: r.entry_count,
  }));
}

export async function listEntriesForMonth(periodMonth: string) {
  const db = await getDb();
  return db.select<
    {
      id: string;
      booked_at: string;
      direction: "in" | "out";
      amount_minor: number;
      currency: string;
      category: string;
      label: string;
      is_subscription: number;
    }[]
  >(
    `SELECT id, booked_at, direction, amount_minor, currency, category, label, is_subscription
     FROM ledger_entry
     WHERE period_month = $1 AND excluded = 0
     ORDER BY booked_at DESC, created_at DESC`,
    [periodMonth],
  );
}
