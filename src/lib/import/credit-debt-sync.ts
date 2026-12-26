/**
 * Sincroniza instrumento crédito ↔ Debt en Obligaciones.
 * La tarjeta se paga; debe vivir en el módulo de obligaciones.
 */
import { archiveDebt, createDebt, getDebt, listActiveDebts } from "../ledger";
import { getDb } from "../db";
import {
  hasUsableInterestNote,
  paysInFull,
} from "../debt-free";
import type {
  BankAccountWithInstruments,
  Currency,
  Debt,
  Instrument,
} from "../types";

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

async function findDebtByInstrument(
  instrumentId: string,
): Promise<Debt | null> {
  const db = await getDb();
  const rows = await db.select<{ id: string }[]>(
    `SELECT id FROM debt
     WHERE instrument_id = $1 AND archived_at IS NULL
     LIMIT 1`,
    [instrumentId],
  );
  return rows[0] ? getDebt(rows[0].id) : null;
}

/** Nota a escribir en la deuda; `null` = conservar la que ya tiene. */
function interestNoteFor(
  instrument: Instrument,
  existing: string | null,
): string | null {
  // "full" = transactor. Nunca pisar "paga el total" / tasa usable con productContext.
  if (instrument.paymentStrategy === "full") {
    if (paysInFull(existing)) return null; // ya tiene el marcador
    if (existing && hasUsableInterestNote(existing)) {
      return `${existing} · paga el total cada mes`;
    }
    return "paga el total cada mes";
  }
  if (paysInFull(existing) || hasUsableInterestNote(existing)) return null;
  return interestFromContext(instrument.productContext);
}

/** Crea o actualiza la deuda ligada a un instrumento crédito. */
export async function syncCreditInstrumentDebt(
  account: { institution: string; currency: Currency },
  instrument: Instrument,
): Promise<Debt | null> {
  if (instrument.kind !== "credit") return null;
  const existing = await findDebtByInstrument(instrument.id);
  const changed = await writeCreditDebt(account, instrument, existing);
  return changed ? findDebtByInstrument(instrument.id) : existing;
}

/** Escribe solo si algo difiere. Devuelve si hubo cambios. */
async function writeCreditDebt(
  account: { institution: string; currency: Currency },
  instrument: Instrument,
  existing: Debt | null,
): Promise<boolean> {
  if (instrument.balanceMinor == null) {
    if (!existing) return false;
    await archiveDebt(existing.id);
    return true;
  }

  const label = creditDebtLabel(account.institution, instrument);
  const dueDay = instrument.paymentDueDay;
  const interestNote = interestNoteFor(
    instrument,
    existing?.interestNote ?? null,
  );
  const db = await getDb();

  if (existing) {
    const upToDate =
      existing.label === label &&
      existing.kind === "credit_card" &&
      existing.balanceMinor === instrument.balanceMinor &&
      existing.currency === account.currency &&
      existing.dueDay === dueDay &&
      (interestNote == null || interestNote === existing.interestNote);
    if (upToDate) return false;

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
        existing.id,
      ],
    );
    return true;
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
    [
      instrument.id,
      interestNote ?? interestFromContext(instrument.productContext),
      debt.id,
    ],
  );
  return true;
}

/**
 * Tarjetas con deuda declarada → Obligaciones. Devuelve las deudas activas ya
 * sincronizadas; si todo estaba al día es una sola consulta.
 */
export async function syncAllCreditDebts(
  accounts: BankAccountWithInstruments[],
): Promise<Debt[]> {
  const debts = await listActiveDebts();
  const byInstrument = new Map(
    debts.flatMap((d) => (d.instrumentId ? [[d.instrumentId, d] as const] : [])),
  );
  let changed = false;
  for (const account of accounts) {
    for (const instrument of account.instruments) {
      if (instrument.kind !== "credit") continue;
      const wrote = await writeCreditDebt(
        account,
        instrument,
        byInstrument.get(instrument.id) ?? null,
      );
      changed ||= wrote;
    }
  }
  return changed ? listActiveDebts() : debts;
}
