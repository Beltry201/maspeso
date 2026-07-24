/**
 * Sincroniza instrumento crédito ↔ Debt en Obligaciones.
 * La tarjeta se paga; debe vivir en el módulo de obligaciones.
 */
import { archiveDebt, createDebt, getDebt } from "../ledger";
import { getDb } from "../db";
import type {
  BankAccountWithInstruments,
  Currency,
  Debt,
  Instrument,
} from "../types";
import { listBankAccounts } from "./accounts";

type DebtInstrumentRow = {
  id: string;
};

function creditDebtLabel(
  institution: string,
  instrument: Instrument,
): string {
  if (instrument.productLabel?.trim()) {
    return `${institution} · ${instrument.productLabel.trim()}`;
  }
  return `${institution} · Crédito`;
}

function interestFromContext(context: string | null): string | null {
  if (!context?.trim()) return null;
  const line = context
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return line ? line.slice(0, 240) : null;
}

async function findDebtIdByInstrument(
  instrumentId: string,
): Promise<string | null> {
  const db = await getDb();
  const rows = await db.select<DebtInstrumentRow[]>(
    `SELECT id FROM debt
     WHERE instrument_id = $1 AND archived_at IS NULL
     LIMIT 1`,
    [instrumentId],
  );
  return rows[0]?.id ?? null;
}

/** Crea o actualiza la deuda ligada a un instrumento crédito. */
export async function syncCreditInstrumentDebt(
  account: { institution: string; currency: Currency },
  instrument: Instrument,
): Promise<Debt | null> {
  if (instrument.kind !== "credit") return null;

  const existingId = await findDebtIdByInstrument(instrument.id);

  if (instrument.balanceMinor == null) {
    if (existingId) await archiveDebt(existingId);
    return null;
  }

  const label = creditDebtLabel(account.institution, instrument);
  const dueDay = instrument.paymentDueDay;
  // "full" = transactor: la nota le dice a la proyección que se liquida con el próximo pago.
  const interestNote =
    instrument.paymentStrategy === "full"
      ? "paga el total cada mes"
      : interestFromContext(instrument.productContext);
  const db = await getDb();

  if (existingId) {
    // No tocar satisfied_month: sincronizar deuda ≠ marcar pagada.
    await db.execute(
      `UPDATE debt
       SET label = $1, kind = 'credit_card', balance_minor = $2, currency = $3,
           due_day = $4, interest_note = COALESCE($5, interest_note),
           updated_at = datetime('now')
       WHERE id = $6 AND archived_at IS NULL`,
      [
        label,
        instrument.balanceMinor,
        account.currency,
        dueDay,
        interestNote,
        existingId,
      ],
    );
    return getDebt(existingId);
  }

  const debt = await createDebt({
    label,
    kind: "credit_card",
    balanceMinor: instrument.balanceMinor,
    currency: account.currency,
    dueDay,
  });

  await db.execute(
    `UPDATE debt SET instrument_id = $1, interest_note = $2, updated_at = datetime('now')
     WHERE id = $3`,
    [instrument.id, interestNote, debt.id],
  );

  return getDebt(debt.id);
}

/** Backfill: todas las tarjetas con deuda declarada → Obligaciones. */
export async function syncAllCreditDebts(
  accounts?: BankAccountWithInstruments[],
): Promise<void> {
  const list = accounts ?? (await listBankAccounts());
  for (const account of list) {
    for (const instrument of account.instruments) {
      if (instrument.kind !== "credit") continue;
      await syncCreditInstrumentDebt(account, instrument);
    }
  }
}
