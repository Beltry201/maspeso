import { getDb } from "../db";
import { newId } from "../ids";
import type { InterceptProposal } from "../types";
import { movementDedupeKey } from "./dedupe";
import { markProposalStatus } from "./ingest";
import { parseBankEmail } from "./parsers";

type ProposalRow = {
  id: string;
  email_message_id: string;
  status: string;
  instrument_id: string | null;
  booked_at: string;
  period_month: string;
  direction: string;
  amount_minor: number;
  currency: string;
  category: string;
  label: string;
  raw_description: string | null;
  merchant_key: string | null;
  is_subscription: number;
  confidence: number;
  dedupe_key: string;
  ledger_entry_id: string | null;
  created_at: string;
  resolved_at: string | null;
  subject: string | null;
  from_address: string | null;
  parser_key: string | null;
  received_at: string | null;
  body_text?: string | null;
};

function mapProposal(row: ProposalRow): InterceptProposal {
  return {
    id: row.id,
    emailMessageId: row.email_message_id,
    status: row.status as InterceptProposal["status"],
    instrumentId: row.instrument_id,
    bookedAt: row.booked_at,
    periodMonth: row.period_month,
    direction: row.direction as InterceptProposal["direction"],
    amountMinor: row.amount_minor,
    currency: row.currency as InterceptProposal["currency"],
    category: row.category,
    label: row.label,
    rawDescription: row.raw_description,
    merchantKey: row.merchant_key,
    isSubscription: row.is_subscription === 1,
    confidence: row.confidence,
    dedupeKey: row.dedupe_key,
    ledgerEntryId: row.ledger_entry_id,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    subject: row.subject,
    fromAddress: row.from_address,
    parserKey: row.parser_key,
    receivedAt: row.received_at,
  };
}

const PROPOSAL_SELECT = `
  SELECT p.*, m.subject, m.from_address, m.parser_key, m.received_at
  FROM intercept_proposal p
  JOIN email_message m ON m.id = p.email_message_id
`;

export async function listPendingProposals(): Promise<InterceptProposal[]> {
  const db = await getDb();
  const rows = await db.select<ProposalRow[]>(
    `${PROPOSAL_SELECT}
     WHERE p.status = 'pending'
     ORDER BY p.booked_at DESC, p.created_at DESC`,
  );
  return rows.map(mapProposal);
}

export async function confirmProposal(
  proposalId: string,
  patch?: { category?: string; label?: string },
): Promise<{ ledgerEntryId: string }> {
  const db = await getDb();
  const rows = await db.select<ProposalRow[]>(
    `${PROPOSAL_SELECT} WHERE p.id = $1`,
    [proposalId],
  );
  const p = rows[0];
  if (!p) throw new Error("Propuesta no encontrada.");
  if (p.status !== "pending") {
    throw new Error("Esta propuesta ya fue resuelta.");
  }

  const category = patch?.category ?? p.category;
  const label = patch?.label?.trim() || p.label;
  const ledgerEntryId = newId();

  await db.execute(
    `INSERT INTO ledger_entry
      (id, batch_id, period_month, booked_at, direction, amount_minor, currency,
       category, label, raw_description, merchant_key, is_subscription, subscription_id,
       instrument_id, excluded, source_kind, proposal_id)
     VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, $12, 0, 'email', $13)`,
    [
      ledgerEntryId,
      p.period_month,
      p.booked_at,
      p.direction,
      p.amount_minor,
      p.currency,
      category,
      label,
      p.raw_description,
      p.merchant_key,
      p.is_subscription,
      p.instrument_id,
      proposalId,
    ],
  );

  await markProposalStatus(proposalId, "confirmed", ledgerEntryId);

  try {
    const { evaluateBalanceConfirm } = await import("../alerts");
    const { expireAlertByDedupeKey } = await import("../alerts/store");
    const { getInstrument } = await import("../import/accounts");
    await expireAlertByDedupeKey(`intercept_pending:${proposalId}`);
    if (p.instrument_id) {
      const inst = await getInstrument(p.instrument_id);
      if (inst) {
        const delta =
          p.direction === "in" ? p.amount_minor : -p.amount_minor;
        await evaluateBalanceConfirm({
          instrumentId: inst.id,
          label: inst.label,
          previousBalanceMinor: inst.balanceMinor,
          deltaMinor: delta,
          currency: p.currency as import("../types").Currency,
        });
      }
    }
  } catch {
    /* noop */
  }

  return { ledgerEntryId };
}

export async function dismissProposal(proposalId: string): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ status: string }[]>(
    "SELECT status FROM intercept_proposal WHERE id = $1",
    [proposalId],
  );
  if (!rows[0]) throw new Error("Propuesta no encontrada.");
  if (rows[0].status !== "pending") {
    throw new Error("Esta propuesta ya fue resuelta.");
  }
  await markProposalStatus(proposalId, "dismissed");
  try {
    const { expireAlertByDedupeKey } = await import("../alerts/store");
    await expireAlertByDedupeKey(`intercept_pending:${proposalId}`);
  } catch {
    /* noop */
  }
}

export async function updateProposalDraft(
  proposalId: string,
  patch: { category?: string; label?: string },
): Promise<void> {
  const db = await getDb();
  if (patch.category) {
    await db.execute(
      "UPDATE intercept_proposal SET category = $1 WHERE id = $2 AND status = 'pending'",
      [patch.category, proposalId],
    );
  }
  if (patch.label) {
    await db.execute(
      "UPDATE intercept_proposal SET label = $1 WHERE id = $2 AND status = 'pending'",
      [patch.label.trim(), proposalId],
    );
  }
}

/**
 * Vuelve a parsear propuestas pendientes desde el cuerpo del correo guardado.
 * Corrige montos/labels cuando el parser mejoró (sin re-descargar IMAP).
 */
export async function reparsePendingProposals(): Promise<{ updated: number }> {
  const db = await getDb();
  const rows = await db.select<ProposalRow[]>(
    `SELECT p.*, m.subject, m.from_address, m.parser_key, m.received_at, m.body_text
     FROM intercept_proposal p
     JOIN email_message m ON m.id = p.email_message_id
     WHERE p.status = 'pending'`,
  );

  let updated = 0;
  for (const row of rows) {
    const movement = parseBankEmail({
      from: row.from_address ?? "",
      subject: row.subject ?? "",
      bodyText: row.body_text ?? row.raw_description ?? "",
      receivedAt: row.received_at ?? row.booked_at,
    });
    if (!movement) continue;

    const dedupeKey = await movementDedupeKey({
      instrumentId: row.instrument_id,
      bookedAt: movement.bookedAt,
      direction: movement.direction,
      amountMinor: movement.amountMinor,
      label: movement.label,
    });

    const changed =
      row.amount_minor !== movement.amountMinor ||
      row.booked_at !== movement.bookedAt ||
      row.label !== movement.label ||
      row.direction !== movement.direction ||
      row.dedupe_key !== dedupeKey ||
      (row.parser_key ?? "") !== movement.parserKey;

    if (!changed) continue;

    await db.execute(
      `UPDATE intercept_proposal SET
         booked_at = $1,
         period_month = $2,
         direction = $3,
         amount_minor = $4,
         currency = $5,
         category = $6,
         label = $7,
         raw_description = $8,
         merchant_key = $9,
         is_subscription = $10,
         confidence = $11,
         dedupe_key = $12
       WHERE id = $13 AND status = 'pending'`,
      [
        movement.bookedAt,
        movement.bookedAt.slice(0, 7),
        movement.direction,
        movement.amountMinor,
        movement.currency,
        movement.category,
        movement.label,
        movement.rawDescription,
        movement.merchantKey,
        movement.isSubscription ? 1 : 0,
        movement.confidence,
        dedupeKey,
        row.id,
      ],
    );

    // Actualiza parser_key en el mensaje (trazabilidad)
    await db.execute(
      `UPDATE email_message SET parser_key = $1, parse_status = 'parsed' WHERE id = $2`,
      [movement.parserKey, row.email_message_id],
    );

    updated += 1;
  }

  return { updated };
}
