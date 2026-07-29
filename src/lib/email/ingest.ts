import { getDb } from "../db";
import { movementDedupeKey } from "./dedupe";
import { parseBankEmail } from "./parsers";
import { resolveInstrumentForAlert } from "./resolve-instrument";
import { newId } from "../ids";
import type { InterceptProposalStatus } from "../types";

export type IngestResult = {
  emailMessageId: string;
  proposalId: string | null;
  status: "parsed" | "ignored" | "failed" | "duplicate";
  message: string;
};

async function ledgerHasDedupeKey(dedupeKey: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db.select<{ c: number }[]>(
    `SELECT COUNT(*) AS c FROM ledger_entry le
     JOIN intercept_proposal ip ON ip.ledger_entry_id = le.id
     WHERE ip.dedupe_key = $1 AND le.excluded = 0`,
    [dedupeKey],
  );
  if ((rows[0]?.c ?? 0) > 0) return true;

  const pending = await db.select<{ c: number }[]>(
    `SELECT COUNT(*) AS c FROM intercept_proposal
     WHERE dedupe_key = $1 AND status IN ('pending', 'confirmed', 'auto_confirmed')`,
    [dedupeKey],
  );
  return (pending[0]?.c ?? 0) > 0;
}

export async function ingestEmailMessage(input: {
  mailboxId: string;
  uid?: number | null;
  messageId: string;
  from: string;
  subject: string;
  receivedAt: string;
  bodyText: string;
}): Promise<IngestResult> {
  const stableMessageId = input.messageId.trim() || `uid-${input.uid ?? newId()}`;
  const db = await getDb();

  const existing = await db.select<{ id: string }[]>(
    `SELECT id FROM email_message WHERE mailbox_id = $1 AND message_id = $2`,
    [input.mailboxId, stableMessageId],
  );
  if (existing[0]) {
    return {
      emailMessageId: existing[0].id,
      proposalId: null,
      status: "duplicate",
      message: "Correo ya procesado.",
    };
  }

  const ctx = {
    from: input.from,
    subject: input.subject,
    bodyText: input.bodyText,
    receivedAt: input.receivedAt,
  };

  const movement = parseBankEmail(ctx);
  const emailMessageId = newId();

  if (!movement) {
    await db.execute(
      `INSERT INTO email_message
        (id, mailbox_id, message_id, uid, received_at, from_address, subject, body_text,
         parse_status, parser_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ignored', NULL)`,
      [
        emailMessageId,
        input.mailboxId,
        stableMessageId,
        input.uid ?? null,
        input.receivedAt,
        input.from,
        input.subject,
        input.bodyText.slice(0, 8000),
      ],
    );
    return {
      emailMessageId,
      proposalId: null,
      status: "ignored",
      message: "No es alerta bancaria.",
    };
  }

  await db.execute(
    `INSERT INTO email_message
      (id, mailbox_id, message_id, uid, received_at, from_address, subject, body_text,
       parse_status, parser_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'parsed', $9)`,
    [
      emailMessageId,
      input.mailboxId,
      stableMessageId,
      input.uid ?? null,
      input.receivedAt,
      input.from,
      input.subject,
      input.bodyText.slice(0, 8000),
      movement.parserKey,
    ],
  );

  const instrumentId = await resolveInstrumentForAlert(input.mailboxId, {
    from: input.from,
    subject: input.subject,
    bodyText: input.bodyText,
    parserKey: movement.parserKey,
  });

  const dedupeKey = await movementDedupeKey({
    instrumentId,
    bookedAt: movement.bookedAt,
    direction: movement.direction,
    amountMinor: movement.amountMinor,
    label: movement.label,
  });

  if (await ledgerHasDedupeKey(dedupeKey)) {
    const proposalId = newId();
    await db.execute(
      `INSERT INTO intercept_proposal
        (id, email_message_id, status, instrument_id, booked_at, period_month,
         direction, amount_minor, currency, category, label, raw_description,
         merchant_key, is_subscription, confidence, dedupe_key, resolved_at)
       VALUES ($1,$2,'duplicate',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,datetime('now'))`,
      [
        proposalId,
        emailMessageId,
        instrumentId,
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
      ],
    );
    return {
      emailMessageId,
      proposalId,
      status: "duplicate",
      message: "Movimiento duplicado.",
    };
  }

  const proposalId = newId();
  await db.execute(
    `INSERT INTO intercept_proposal
      (id, email_message_id, status, instrument_id, booked_at, period_month,
       direction, amount_minor, currency, category, label, raw_description,
       merchant_key, is_subscription, confidence, dedupe_key)
     VALUES ($1,$2,'pending',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      proposalId,
      emailMessageId,
      instrumentId,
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
    ],
  );

  try {
    const {
      upsertInterceptPendingAlert,
      deliverAlertNow,
      listActiveAlerts,
    } = await import("../alerts");
    const bankHint = movement.parserKey?.includes("nequi")
      ? "Nequi"
      : movement.parserKey?.includes("bancolombia")
        ? "Bancolombia"
        : movement.parserKey?.includes("ontop")
          ? "Ontop"
          : undefined;
    await upsertInterceptPendingAlert({
      proposalId,
      label: movement.label,
      amountMinor: movement.amountMinor,
      currency: movement.currency,
      bankHint,
    });
    const active = await listActiveAlerts();
    const created = active.find(
      (a) => a.dedupeKey === `intercept_pending:${proposalId}`,
    );
    if (created) await deliverAlertNow(created);
  } catch {
    /* alertas no deben tumbar el ingest */
  }

  return {
    emailMessageId,
    proposalId,
    status: "parsed",
    message: "Movimiento listo para confirmar.",
  };
}

export async function countPendingProposals(): Promise<number> {
  const db = await getDb();
  const rows = await db.select<{ c: number }[]>(
    `SELECT COUNT(*) AS c FROM intercept_proposal WHERE status = 'pending'`,
  );
  return rows[0]?.c ?? 0;
}

export async function markProposalStatus(
  proposalId: string,
  status: InterceptProposalStatus,
  ledgerEntryId?: string | null,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE intercept_proposal
     SET status = $1, ledger_entry_id = $2, resolved_at = datetime('now')
     WHERE id = $3`,
    [status, ledgerEntryId ?? null, proposalId],
  );
}
