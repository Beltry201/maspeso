import { getDb } from "../db";
import { newId } from "../ids";
import type {
  BankAccount,
  BankAccountWithInstruments,
  Currency,
  Instrument,
  InstrumentKind,
  PaymentStrategy,
} from "../types";

/** Bancos frecuentes CO para el picker (el usuario puede escribir otro). */
export const INSTITUTION_SUGGESTIONS = [
  "Bancolombia",
  "Davivienda",
  "Banco de Bogotá",
  "BBVA",
  "Nequi",
  "Daviplata",
  "Nu",
  "Lulo Bank",
  "Scotiabank Colpatria",
] as const;

type AccountRow = {
  id: string;
  institution: string;
  label: string | null;
  currency: Currency;
  archived_at: string | null;
};

type InstrumentRow = {
  id: string;
  bank_account_id: string;
  kind: InstrumentKind;
  label: string;
  last4: string | null;
  archived_at: string | null;
  balance_minor: number | null;
  balance_updated_at: string | null;
  payment_due_day: number | null;
  statement_close_day: number | null;
  product_label: string | null;
  product_context: string | null;
  payment_strategy: PaymentStrategy | null;
};

function mapAccount(row: AccountRow): BankAccount {
  return {
    id: row.id,
    institution: row.institution,
    label: row.label,
    currency: row.currency,
    archivedAt: row.archived_at,
  };
}

function mapInstrument(row: InstrumentRow): Instrument {
  return {
    id: row.id,
    bankAccountId: row.bank_account_id,
    kind: row.kind,
    label: row.label,
    last4: row.last4,
    archivedAt: row.archived_at,
    balanceMinor: row.balance_minor,
    balanceUpdatedAt: row.balance_updated_at,
    paymentDueDay: row.payment_due_day ?? null,
    statementCloseDay: row.statement_close_day ?? null,
    productLabel: row.product_label ?? null,
    productContext: row.product_context ?? null,
    paymentStrategy: row.payment_strategy ?? null,
  };
}

export async function listBankAccounts(): Promise<
  BankAccountWithInstruments[]
> {
  const db = await getDb();
  const accounts = await db.select<AccountRow[]>(
    "SELECT * FROM bank_account WHERE archived_at IS NULL ORDER BY created_at",
  );
  const instruments = await db.select<InstrumentRow[]>(
    "SELECT * FROM instrument WHERE archived_at IS NULL ORDER BY created_at",
  );
  const byAccount = new Map<string, Instrument[]>();
  for (const row of instruments) {
    const list = byAccount.get(row.bank_account_id) ?? [];
    list.push(mapInstrument(row));
    byAccount.set(row.bank_account_id, list);
  }
  return accounts.map((a) => ({
    ...mapAccount(a),
    instruments: byAccount.get(a.id) ?? [],
  }));
}

export async function getInstrument(id: string): Promise<Instrument | null> {
  const db = await getDb();
  const rows = await db.select<InstrumentRow[]>(
    "SELECT * FROM instrument WHERE id = $1",
    [id],
  );
  const row = rows[0];
  return row ? mapInstrument(row) : null;
}

/** Divisa de la cuenta bancaria dueña del instrumento (fuente de verdad del extracto). */
export async function currencyForInstrument(
  instrumentId: string,
): Promise<Currency> {
  const db = await getDb();
  const rows = await db.select<{ currency: Currency }[]>(
    `SELECT ba.currency AS currency
     FROM instrument i
     JOIN bank_account ba ON ba.id = i.bank_account_id
     WHERE i.id = $1`,
    [instrumentId],
  );
  return rows[0]?.currency ?? "COP";
}

/** Crea la cuenta con sus dos instrumentos por defecto (débito + crédito). */
export async function createBankAccount(input: {
  institution: string;
  currency?: Currency;
  label?: string | null;
}): Promise<BankAccountWithInstruments> {
  const db = await getDb();
  const id = newId();
  const currency = input.currency ?? "COP";
  const label = input.label?.trim() || null;

  await db.execute(
    `INSERT INTO bank_account (id, institution, label, currency)
     VALUES ($1, $2, $3, $4)`,
    [id, input.institution.trim(), label, currency],
  );

  const instruments: Instrument[] = [];
  for (const kind of ["debit", "credit"] as const) {
    const instId = newId();
    const instLabel = kind === "debit" ? "Débito" : "Crédito";
    await db.execute(
      `INSERT INTO instrument (id, bank_account_id, kind, label)
       VALUES ($1, $2, $3, $4)`,
      [instId, id, kind, instLabel],
    );
    instruments.push({
      id: instId,
      bankAccountId: id,
      kind,
      label: instLabel,
      last4: null,
      archivedAt: null,
      balanceMinor: null,
      balanceUpdatedAt: null,
      paymentDueDay: null,
      statementCloseDay: null,
      productLabel: null,
      productContext: null,
      paymentStrategy: null,
    });
  }

  return {
    id,
    institution: input.institution.trim(),
    label,
    currency,
    archivedAt: null,
    instruments,
  };
}

/** Declara (o borra con null) el saldo / deuda a la fecha de un instrumento. */
export async function setInstrumentBalance(
  id: string,
  balanceMinor: number | null,
): Promise<void> {
  await updateInstrumentDeclaration(id, { balanceMinor });
}

export type InstrumentDeclarationPatch = {
  balanceMinor?: number | null;
  paymentDueDay?: number | null;
  statementCloseDay?: number | null;
  productLabel?: string | null;
  productContext?: string | null;
  paymentStrategy?: PaymentStrategy | null;
};

/** Actualiza saldo/deuda y metadatos de crédito (fechas, ficha del producto). */
export async function updateInstrumentDeclaration(
  id: string,
  patch: InstrumentDeclarationPatch,
): Promise<void> {
  const db = await getDb();
  const current = await getInstrument(id);
  if (!current) return;

  const balanceMinor =
    patch.balanceMinor !== undefined ? patch.balanceMinor : current.balanceMinor;
  const paymentDueDay =
    patch.paymentDueDay !== undefined
      ? patch.paymentDueDay
      : current.paymentDueDay;
  const statementCloseDay =
    patch.statementCloseDay !== undefined
      ? patch.statementCloseDay
      : current.statementCloseDay;
  const productLabel =
    patch.productLabel !== undefined ? patch.productLabel : current.productLabel;
  const productContext =
    patch.productContext !== undefined
      ? patch.productContext
      : current.productContext;
  const paymentStrategy =
    patch.paymentStrategy !== undefined
      ? patch.paymentStrategy
      : current.paymentStrategy;

  await db.execute(
    `UPDATE instrument
     SET balance_minor = $1,
         balance_updated_at = CASE
           WHEN $1 IS NULL THEN NULL
           WHEN $2 = 1 THEN datetime('now')
           ELSE balance_updated_at
         END,
         payment_due_day = $3,
         statement_close_day = $4,
         product_label = $5,
         product_context = $6,
         payment_strategy = $7,
         updated_at = datetime('now')
     WHERE id = $8 AND archived_at IS NULL`,
    [
      balanceMinor,
      patch.balanceMinor !== undefined ? 1 : 0,
      paymentDueDay,
      statementCloseDay,
      productLabel,
      productContext,
      paymentStrategy,
      id,
    ],
  );
}

export async function archiveInstrument(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE instrument SET archived_at = datetime('now'), updated_at = datetime('now')
     WHERE id = $1 AND archived_at IS NULL`,
    [id],
  );
}

export async function archiveBankAccount(id: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE bank_account SET archived_at = datetime('now'), updated_at = datetime('now')
     WHERE id = $1 AND archived_at IS NULL`,
    [id],
  );
}

/** Meses ya confirmados para un instrumento (dedupe por periodo). */
export async function confirmedMonthsFor(
  instrumentId: string,
): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.select<{ period_month: string }[]>(
    `SELECT period_month FROM import_batch
     WHERE instrument_id = $1 AND status = 'confirmed'`,
    [instrumentId],
  );
  return new Set(rows.map((r) => r.period_month));
}

/** ¿Este archivo exacto ya fue confirmado? */
export async function isFileAlreadyImported(
  fileHash: string,
): Promise<boolean> {
  const db = await getDb();
  const rows = await db.select<{ c: number }[]>(
    `SELECT COUNT(*) AS c FROM import_batch
     WHERE file_hash = $1 AND status = 'confirmed'`,
    [fileHash],
  );
  return (rows[0]?.c ?? 0) > 0;
}

export async function hashFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
