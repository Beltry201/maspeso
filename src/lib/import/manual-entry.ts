import { todayIso } from "../agent/environment";
import { getDb } from "../db";
import { newId } from "../ids";
import type { Currency, EntryDirection } from "../types";

export type ManualEntryInput = {
  label: string;
  amountMinor: number;
  currency: Currency;
  direction: EntryDirection;
  /** null = efectivo (sin instrumento). */
  instrumentId: string | null;
  bookedAt?: string;
};

export async function createManualLedgerEntry(
  input: ManualEntryInput,
): Promise<{ id: string; periodMonth: string }> {
  const label = input.label.trim();
  if (!label) throw new Error("Ponle un nombre al movimiento.");
  if (input.amountMinor <= 0) throw new Error("El monto tiene que ser mayor a 0.");

  const bookedAt = input.bookedAt ?? todayIso();
  const periodMonth = bookedAt.slice(0, 7);
  const category = input.direction === "in" ? "other_income" : "other";
  const id = newId();
  const db = await getDb();

  await db.execute(
    `INSERT INTO ledger_entry
      (id, batch_id, period_month, booked_at, direction, amount_minor, currency,
       category, label, raw_description, merchant_key, is_subscription, subscription_id, instrument_id, excluded, source_kind)
     VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, NULL, 0, NULL, $10, 0, 'manual')`,
    [
      id,
      periodMonth,
      bookedAt,
      input.direction,
      input.amountMinor,
      input.currency,
      category,
      label,
      "manual",
      input.instrumentId,
    ],
  );

  return { id, periodMonth };
}
