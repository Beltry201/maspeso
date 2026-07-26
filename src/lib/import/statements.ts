/**
 * Historial de extractos por instrumento: metadatos en SQLite,
 * archivos en AppData/statements, apertura con biometría (Touch ID).
 */
import { BaseDirectory, appDataDir, join } from "@tauri-apps/api/path";
import { exists, mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  authenticate,
  checkStatus,
} from "@choochmeque/tauri-plugin-biometry-api";
import { getDb } from "../db";
import { DEFAULT_FX_RATES, toUsdCents, type FxRates } from "../money";
import { listExchangeRates } from "../ledger";
import { categoryLabel } from "./categories";
import type {
  Currency,
  EntryDirection,
  ImportBrief,
  ImportSourceKind,
} from "../types";

export type StoredStatement = {
  id: string;
  instrumentId: string | null;
  periodMonth: string;
  sourceKind: ImportSourceKind;
  sourceName: string | null;
  displayName: string;
  currency: Currency;
  fileHash: string | null;
  storedRelpath: string | null;
  hasFile: boolean;
  confirmedAt: string | null;
  headline: string | null;
  incomeTotalMinor: number | null;
  expenseTotalMinor: number | null;
  entryCount: number;
};

export type InstrumentSubscription = {
  label: string;
  amountMinor: number;
  currency: Currency;
  monthsSeen: number;
};

export type InstrumentOverview = {
  instrumentId: string;
  statementCount: number;
  entryCount: number;
  incomeUsdCents: number;
  expenseUsdCents: number;
  netUsdCents: number;
  currency: Currency;
  /** Flujo neto en la moneda de la cuenta (suma cruda; no es saldo bancario). */
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  subscriptions: InstrumentSubscription[];
  statements: StoredStatement[];
};

type BatchRow = {
  id: string;
  instrument_id: string | null;
  period_month: string;
  source_kind: ImportSourceKind;
  source_name: string | null;
  display_name: string | null;
  currency: Currency;
  file_hash: string | null;
  stored_relpath: string | null;
  confirmed_at: string | null;
  brief_json: string | null;
};

function monthTitle(periodMonth: string): string {
  const [y, m] = periodMonth.split("-").map(Number);
  const d = new Date(y, (m ?? 1) - 1, 1);
  return new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(d);
}

/** Nombre legible por defecto: "mayo 2026" (capitalizado). */
export function suggestDisplayName(
  periodMonth: string,
  sourceName?: string | null,
): string {
  const base = monthTitle(periodMonth);
  const titled = base.charAt(0).toUpperCase() + base.slice(1);
  if (!sourceName?.trim()) return titled;
  // Si el archivo ya es corto y legible, respétalo
  const bare = sourceName.replace(/\.[^.]+$/, "").trim();
  if (bare.length > 0 && bare.length <= 28 && !/^\d{4}/.test(bare)) {
    return bare;
  }
  return titled;
}

function parseBriefMeta(briefJson: string | null): {
  headline: string | null;
  incomeTotalMinor: number | null;
  expenseTotalMinor: number | null;
} {
  if (!briefJson) {
    return { headline: null, incomeTotalMinor: null, expenseTotalMinor: null };
  }
  try {
    const j = JSON.parse(briefJson) as Partial<ImportBrief> & {
      headline?: string;
    };
    return {
      headline: typeof j.headline === "string" ? j.headline : null,
      incomeTotalMinor:
        typeof j.incomeTotalMinor === "number" ? j.incomeTotalMinor : null,
      expenseTotalMinor:
        typeof j.expenseTotalMinor === "number" ? j.expenseTotalMinor : null,
    };
  } catch {
    return { headline: null, incomeTotalMinor: null, expenseTotalMinor: null };
  }
}

function mapStatement(row: BatchRow, entryCount: number): StoredStatement {
  const meta = parseBriefMeta(row.brief_json);
  return {
    id: row.id,
    instrumentId: row.instrument_id,
    periodMonth: row.period_month,
    sourceKind: row.source_kind,
    sourceName: row.source_name,
    displayName:
      row.display_name?.trim() ||
      suggestDisplayName(row.period_month, row.source_name),
    currency: row.currency,
    fileHash: row.file_hash,
    storedRelpath: row.stored_relpath,
    hasFile: Boolean(row.stored_relpath),
    confirmedAt: row.confirmed_at,
    headline: meta.headline,
    incomeTotalMinor: meta.incomeTotalMinor,
    expenseTotalMinor: meta.expenseTotalMinor,
    entryCount,
  };
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
}

function safeSegment(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
}

/** Guarda el archivo del extracto bajo AppData/statements/{instrument}/{batch}.ext */
export async function storeStatementFile(input: {
  instrumentId: string;
  batchId: string;
  file: File;
}): Promise<string> {
  const ext = extOf(input.file.name) || "bin";
  const rel = `statements/${safeSegment(input.instrumentId)}/${safeSegment(input.batchId)}.${ext}`;
  const dir = `statements/${safeSegment(input.instrumentId)}`;

  if (!(await exists(dir, { baseDir: BaseDirectory.AppData }))) {
    await mkdir(dir, {
      baseDir: BaseDirectory.AppData,
      recursive: true,
    });
  }

  const buf = new Uint8Array(await input.file.arrayBuffer());
  await writeFile(rel, buf, { baseDir: BaseDirectory.AppData });
  return rel;
}

export async function renameStatement(
  batchId: string,
  displayName: string,
): Promise<void> {
  const name = displayName.trim();
  if (!name) throw new Error("El nombre no puede quedar vacío.");
  const db = await getDb();
  await db.execute(
    `UPDATE import_batch SET display_name = $1 WHERE id = $2 AND status = 'confirmed'`,
    [name, batchId],
  );
}

/** Preview liviano para el listado “Tus cuentas”. */
export type InstrumentPreview = {
  instrumentId: string;
  statementCount: number;
  entryCount: number;
  subscriptionCount: number;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  lastPeriodMonth: string | null;
};

export async function listInstrumentPreviews(): Promise<
  Map<string, InstrumentPreview>
> {
  const db = await getDb();

  const batchRows = await db.select<
    { instrument_id: string; c: number; last_month: string | null }[]
  >(
    `SELECT instrument_id,
            COUNT(*) AS c,
            MAX(period_month) AS last_month
     FROM import_batch
     WHERE status = 'confirmed' AND instrument_id IS NOT NULL
     GROUP BY instrument_id`,
  );

  const flowRows = await db.select<
    {
      instrument_id: string;
      income_minor: number;
      expense_minor: number;
      entry_count: number;
      sub_count: number;
    }[]
  >(
    `SELECT instrument_id,
       COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_minor ELSE 0 END), 0) AS income_minor,
       COALESCE(SUM(CASE WHEN direction = 'out' THEN amount_minor ELSE 0 END), 0) AS expense_minor,
       COUNT(*) AS entry_count,
       COUNT(DISTINCT CASE WHEN is_subscription = 1 AND direction = 'out'
             THEN lower(label) END) AS sub_count
     FROM ledger_entry
     WHERE excluded = 0 AND instrument_id IS NOT NULL
     GROUP BY instrument_id`,
  );

  const map = new Map<string, InstrumentPreview>();
  for (const b of batchRows) {
    map.set(b.instrument_id, {
      instrumentId: b.instrument_id,
      statementCount: b.c,
      entryCount: 0,
      subscriptionCount: 0,
      incomeMinor: 0,
      expenseMinor: 0,
      netMinor: 0,
      lastPeriodMonth: b.last_month,
    });
  }
  for (const f of flowRows) {
    const prev = map.get(f.instrument_id);
    const income = f.income_minor;
    const expense = f.expense_minor;
    map.set(f.instrument_id, {
      instrumentId: f.instrument_id,
      statementCount: prev?.statementCount ?? 0,
      entryCount: f.entry_count,
      subscriptionCount: f.sub_count,
      incomeMinor: income,
      expenseMinor: expense,
      netMinor: income - expense,
      lastPeriodMonth: prev?.lastPeriodMonth ?? null,
    });
  }
  return map;
}

export async function listStatementsForInstrument(
  instrumentId: string,
): Promise<StoredStatement[]> {
  const db = await getDb();
  const rows = await db.select<BatchRow[]>(
    `SELECT id, instrument_id, period_month, source_kind, source_name, display_name,
            currency, file_hash, stored_relpath, confirmed_at, brief_json
     FROM import_batch
     WHERE instrument_id = $1 AND status = 'confirmed'
     ORDER BY period_month DESC`,
    [instrumentId],
  );
  const counts = await db.select<{ batch_id: string; c: number }[]>(
    `SELECT batch_id, COUNT(*) AS c FROM ledger_entry
     WHERE instrument_id = $1 AND excluded = 0 AND batch_id IS NOT NULL
     GROUP BY batch_id`,
    [instrumentId],
  );
  const countBy = new Map(counts.map((r) => [r.batch_id, r.c]));
  return rows.map((r) => mapStatement(r, countBy.get(r.id) ?? 0));
}

async function loadFx(): Promise<FxRates> {
  const stored = await listExchangeRates();
  const rates: FxRates = { ...DEFAULT_FX_RATES };
  for (const r of stored) {
    if (r.pair === "USDCOP") rates.USDCOP = r.rate;
    if (r.pair === "MXNCOP") rates.MXNCOP = r.rate;
    if (r.pair === "USDMXN") rates.USDMXN = r.rate;
  }
  return rates;
}

export async function getInstrumentOverview(
  instrumentId: string,
): Promise<InstrumentOverview> {
  const db = await getDb();
  const statements = await listStatementsForInstrument(instrumentId);
  const rates = await loadFx();

  const entries = await db.select<
    {
      direction: EntryDirection;
      amount_minor: number;
      currency: Currency;
      label: string;
      is_subscription: number;
    }[]
  >(
    `SELECT direction, amount_minor, currency, label, is_subscription
     FROM ledger_entry
     WHERE instrument_id = $1 AND excluded = 0`,
    [instrumentId],
  );

  let incomeUsdCents = 0;
  let expenseUsdCents = 0;
  let incomeMinor = 0;
  let expenseMinor = 0;
  // Suscripciones: etiqueta → montos vistos
  const subMap = new Map<
    string,
    { label: string; amounts: number[]; currency: Currency }
  >();

  for (const e of entries) {
    const usd = toUsdCents(e.amount_minor, e.currency, rates);
    if (e.direction === "in") {
      incomeUsdCents += usd;
      incomeMinor += e.amount_minor;
    } else {
      expenseUsdCents += usd;
      expenseMinor += e.amount_minor;
    }
    if (e.is_subscription === 1 && e.direction === "out") {
      const key = e.label.toLowerCase();
      const prev = subMap.get(key);
      if (prev) {
        prev.amounts.push(e.amount_minor);
      } else {
        subMap.set(key, {
          label: e.label,
          amounts: [e.amount_minor],
          currency: e.currency,
        });
      }
    }
  }

  const accountCurrency =
    statements[0]?.currency ??
    (
      await db.select<{ currency: Currency }[]>(
        `SELECT ba.currency AS currency
         FROM instrument i
         JOIN bank_account ba ON ba.id = i.bank_account_id
         WHERE i.id = $1`,
        [instrumentId],
      )
    )[0]?.currency ??
    "COP";

  const subscriptions: InstrumentSubscription[] = [...subMap.values()]
    .map((s) => ({
      label: s.label,
      amountMinor: s.amounts[s.amounts.length - 1]!,
      currency: s.currency,
      monthsSeen: s.amounts.length,
    }))
    .sort((a, b) => b.monthsSeen - a.monthsSeen || b.amountMinor - a.amountMinor);

  return {
    instrumentId,
    statementCount: statements.length,
    entryCount: entries.length,
    incomeUsdCents,
    expenseUsdCents,
    netUsdCents: incomeUsdCents - expenseUsdCents,
    currency: accountCurrency,
    incomeMinor,
    expenseMinor,
    netMinor: incomeMinor - expenseMinor,
    subscriptions,
    statements,
  };
}

export type StatementDetail = {
  statement: StoredStatement;
  brief: Partial<ImportBrief> | null;
  entries: Array<{
    id: string;
    bookedAt: string;
    direction: EntryDirection;
    amountMinor: number;
    currency: Currency;
    category: string;
    categoryLabel: string;
    label: string;
    isSubscription: boolean;
  }>;
};

export async function getStatementDetail(
  batchId: string,
): Promise<StatementDetail | null> {
  const db = await getDb();
  const rows = await db.select<BatchRow[]>(
    `SELECT id, instrument_id, period_month, source_kind, source_name, display_name,
            currency, file_hash, stored_relpath, confirmed_at, brief_json
     FROM import_batch WHERE id = $1 AND status = 'confirmed'`,
    [batchId],
  );
  const row = rows[0];
  if (!row) return null;

  const entryRows = await db.select<
    {
      id: string;
      booked_at: string;
      direction: EntryDirection;
      amount_minor: number;
      currency: Currency;
      category: string;
      label: string;
      is_subscription: number;
    }[]
  >(
    `SELECT id, booked_at, direction, amount_minor, currency, category, label, is_subscription
     FROM ledger_entry
     WHERE batch_id = $1 AND excluded = 0
     ORDER BY booked_at DESC, created_at DESC`,
    [batchId],
  );

  let brief: Partial<ImportBrief> | null = null;
  if (row.brief_json) {
    try {
      brief = JSON.parse(row.brief_json) as Partial<ImportBrief>;
    } catch {
      brief = null;
    }
  }

  return {
    statement: mapStatement(row, entryRows.length),
    brief,
    entries: entryRows.map((e) => ({
      id: e.id,
      bookedAt: e.booked_at,
      direction: e.direction,
      amountMinor: e.amount_minor,
      currency: e.currency,
      category: e.category,
      categoryLabel: categoryLabel(e.category),
      label: e.label,
      isSubscription: e.is_subscription === 1,
    })),
  };
}

/**
 * Pide Touch ID / Windows Hello / credencial del sistema y abre el archivo original.
 * Si no hay biometría, abre igual (archivo ya está en AppData local).
 */
export async function openStatementFile(relpath: string): Promise<void> {
  try {
    const status = await checkStatus();
    if (status.isAvailable) {
      await authenticate("Desbloquear extracto bancario", {
        allowDeviceCredential: true,
        fallbackTitle: "Usar PIN o contraseña del equipo",
        cancelTitle: "Cancelar",
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/cancel|Cancel|userCancel/i.test(msg)) {
      throw new Error("Cancelaste el desbloqueo.");
    }
    // Sin biometría enrolada / plugin: seguimos (dev builds a veces fallan)
    if (!/notAvailable|notEnrolled|notSupported|isAvailable/i.test(msg)) {
      // authenticationFailed etc.
      throw new Error("No pude verificar tu identidad.");
    }
  }

  const base = await appDataDir();
  const absolute = await join(base, relpath);
  await openPath(absolute);
}

