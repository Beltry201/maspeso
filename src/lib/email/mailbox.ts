import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { errorMessage, logError } from "../diagnostics";
import type { Alert } from "../alerts";
import { getDb } from "../db";
import { newId } from "../ids";
import type { EmailMailbox } from "../types";
import { singleFlight } from "../single-flight";
import { createBatchStream } from "./batch-stream";
import { ingestEmailMessage, type IngestResult } from "./ingest";
import { BANK_KEYWORDS } from "./parsers";
import { detectImapConfig, formatEmailConnectError } from "./providers";

type MailboxRow = {
  id: string;
  label: string;
  imap_host: string | null;
  imap_port: number;
  imap_user: string | null;
  folder_path: string;
  instrument_id: string | null;
  last_uid: number | null;
  poll_interval_sec: number;
  enabled: number;
  created_at: string;
};

async function loadInstrumentIds(mailboxId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select<{ instrument_id: string }[]>(
    `SELECT instrument_id FROM email_mailbox_instrument WHERE mailbox_id = $1`,
    [mailboxId],
  );
  return rows.map((r) => r.instrument_id);
}

async function mapMailbox(row: MailboxRow): Promise<EmailMailbox> {
  const instrumentIds = await loadInstrumentIds(row.id);
  return {
    id: row.id,
    label: row.label,
    imapHost: row.imap_host,
    imapPort: row.imap_port,
    imapUser: row.imap_user,
    folderPath: row.folder_path,
    instrumentId: instrumentIds[0] ?? row.instrument_id,
    instrumentIds,
    lastUid: row.last_uid,
    pollIntervalSec: row.poll_interval_sec,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
  };
}

export async function listConnectedMailboxes(): Promise<EmailMailbox[]> {
  const db = await getDb();
  const rows = await db.select<MailboxRow[]>(
    `SELECT * FROM email_mailbox
     WHERE imap_host IS NOT NULL AND enabled = 1
     ORDER BY created_at ASC`,
  );
  return Promise.all(rows.map(mapMailbox));
}

export async function getPrimaryMailbox(): Promise<EmailMailbox | null> {
  const list = await listConnectedMailboxes();
  return list[0] ?? null;
}

export async function setMailboxInstruments(
  mailboxId: string,
  instrumentIds: string[],
): Promise<void> {
  const db = await getDb();
  const unique = [...new Set(instrumentIds)];
  await db.execute(
    "DELETE FROM email_mailbox_instrument WHERE mailbox_id = $1",
    [mailboxId],
  );
  for (const instrumentId of unique) {
    await db.execute(
      `INSERT INTO email_mailbox_instrument (mailbox_id, instrument_id)
       VALUES ($1, $2)`,
      [mailboxId, instrumentId],
    );
  }
  await db.execute(
    "UPDATE email_mailbox SET instrument_id = NULL WHERE id = $1",
    [mailboxId],
  );
}

export async function connectEmailMailbox(input: {
  email: string;
  password: string;
  instrumentIds: string[];
}): Promise<EmailMailbox> {
  if (!isTauri()) {
    throw new Error("Conecta correo desde la app de escritorio.");
  }

  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) throw new Error("Escribe un correo válido.");
  if (!input.password.trim()) throw new Error("Necesito la contraseña de tu correo.");

  const imap = detectImapConfig(email);
  const mailboxId = newId();

  try {
    await invoke("email_test_imap", {
      imapHost: imap.host,
      imapPort: imap.port,
      imapUser: imap.user,
      password: input.password,
      folder: imap.folderPath,
    });
  } catch (err) {
    logError("email", formatEmailConnectError(err), { kind: "connect" });
    throw new Error(formatEmailConnectError(err));
  }

  const db = await getDb();
  const existing = await db.select<{ id: string }[]>(
    "SELECT id FROM email_mailbox WHERE imap_user = $1 AND enabled = 1",
    [email],
  );
  if (existing[0]) {
    await disconnectEmailMailbox(existing[0].id);
  }

  await db.execute(
    `INSERT INTO email_mailbox
      (id, label, imap_host, imap_port, imap_user, folder_path, enabled)
     VALUES ($1, $2, $3, $4, $5, $6, 1)`,
    [mailboxId, email, imap.host, imap.port, imap.user, imap.folderPath],
  );

  await setMailboxInstruments(mailboxId, input.instrumentIds);

  await invoke("email_store_secret", {
    mailboxId,
    password: input.password,
  });

  await syncEmailMailbox(mailboxId);

  const created = await db.select<MailboxRow[]>(
    "SELECT * FROM email_mailbox WHERE id = $1",
    [mailboxId],
  );
  return mapMailbox(created[0]!);
}

export async function disconnectEmailMailbox(mailboxId: string): Promise<void> {
  if (isTauri()) {
    await invoke("email_delete_secret", { mailboxId }).catch(() => undefined);
  }
  const db = await getDb();
  await db.execute("DELETE FROM email_mailbox WHERE id = $1", [mailboxId]);
}

/** @deprecated usar setMailboxInstruments */
export async function updateMailboxInstrument(
  mailboxId: string,
  instrumentId: string | null,
): Promise<void> {
  await setMailboxInstruments(
    mailboxId,
    instrumentId ? [instrumentId] : [],
  );
}

type FetchedEmail = {
  uid: number;
  message_id: string;
  from: string;
  subject: string;
  received_at: string;
  body_text: string;
};

/** Tramo del buzón ya revisado; solo trae cuerpos de correos de bancos. */
type ImapBatch = {
  messages: FetchedEmail[];
  max_uid: number;
  scanned: number;
};

export type SyncAllResult = {
  scanned: number;
  proposals: number;
  ignored: number;
};

export async function syncEmailMailbox(
  mailboxId: string,
): Promise<SyncAllResult> {
  if (!isTauri()) {
    return { scanned: 0, proposals: 0, ignored: 0 };
  }

  const db = await getDb();
  const rows = await db.select<MailboxRow[]>(
    "SELECT * FROM email_mailbox WHERE id = $1 AND enabled = 1",
    [mailboxId],
  );
  const mailbox = rows[0];
  if (!mailbox?.imap_host || !mailbox.imap_user) {
    return { scanned: 0, proposals: 0, ignored: 0 };
  }

  const total: SyncAllResult = { scanned: 0, proposals: 0, ignored: 0 };

  // El avance se guarda por lote: cerrar la app a mitad no obliga a repetir todo.
  const alerts: Alert[] = [];
  const stream = createBatchStream<ImapBatch>(async (batch) => {
    for (const msg of batch.messages) {
      const result = await ingestFetched(mailboxId, msg);
      countIngest(total, result);
      if (result.alert) alerts.push(result.alert);
    }
    await db.execute(
      `UPDATE email_mailbox SET last_uid = MAX(COALESCE(last_uid, 0), $1)
       WHERE id = $2`,
      [batch.max_uid, mailboxId],
    );
    total.scanned += batch.scanned;
  });

  try {
    const summary = await invoke<{ scanned: number }>("email_sync_imap", {
      mailboxId,
      imapHost: mailbox.imap_host,
      imapPort: mailbox.imap_port,
      imapUser: mailbox.imap_user,
      folder: mailbox.folder_path,
      lastUid: mailbox.last_uid,
      keywords: BANK_KEYWORDS,
      onBatch: new Channel<ImapBatch>((batch) => stream.push(batch)),
    });
    await stream.finish(summary.scanned);
  } catch (err) {
    await stream.settle().catch(() => undefined);
    logError("rust", errorMessage(err), { kind: "email_sync_imap" });
    throw err;
  } finally {
    await notifyNewMovements(alerts);
  }

  return total;
}

/** Un aviso por sync, no uno por movimiento. Nunca tumba el sync. */
async function notifyNewMovements(alerts: Alert[]): Promise<void> {
  if (alerts.length === 0) return;
  try {
    const { deliverAlertsNow } = await import("../alerts");
    await deliverAlertsNow(alerts);
  } catch (err) {
    logError("email", errorMessage(err), { kind: "deliver_alerts" });
  }
}

function ingestFetched(mailboxId: string, msg: FetchedEmail) {
  return ingestEmailMessage({
    mailboxId,
    uid: msg.uid,
    messageId: msg.message_id,
    from: msg.from,
    subject: msg.subject,
    receivedAt: msg.received_at,
    bodyText: msg.body_text,
  });
}

function countIngest(total: SyncAllResult, result: IngestResult): void {
  if (result.status === "parsed") total.proposals += 1;
  if (result.status === "ignored") total.ignored += 1;
}

/** Un sync a la vez: el del arranque, el periódico y el manual comparten corrida. */
export const syncAllMailboxes = singleFlight(
  async (): Promise<SyncAllResult> => {
    const mailboxes = await listConnectedMailboxes();
    const total: SyncAllResult = { scanned: 0, proposals: 0, ignored: 0 };
    for (const m of mailboxes) {
      const r = await syncEmailMailbox(m.id);
      total.scanned += r.scanned;
      total.proposals += r.proposals;
      total.ignored += r.ignored;
    }
    return total;
  },
);

export type RefreshInterceptResult = SyncAllResult & { reparsed: number };

/**
 * Re-descarga correos ignored cuyo cuerpo quedó como HTML crudo truncado
 * (Ontop y similares) y vuelve a parsearlos. Cada correo se intenta una vez:
 * si tampoco se reconoce queda `failed` y no se vuelve a pedir.
 */
async function reingestBrokenIgnoredEmails(): Promise<SyncAllResult> {
  const total: SyncAllResult = { scanned: 0, proposals: 0, ignored: 0 };
  if (!isTauri()) return total;

  const db = await getDb();
  const rows = await db.select<{ uid: number; mailbox_id: string }[]>(
    `SELECT uid, mailbox_id FROM email_message
     WHERE parse_status = 'ignored'
       AND uid IS NOT NULL
       AND (
         lower(from_address) LIKE '%ontop%'
         OR lower(body_text) LIKE '%<!doctype html%'
         OR (lower(body_text) LIKE '%<html%' AND length(body_text) >= 7000)
       )`,
  );

  const byMailbox = new Map<string, number[]>();
  for (const row of rows) {
    const uids = byMailbox.get(row.mailbox_id) ?? [];
    uids.push(row.uid);
    byMailbox.set(row.mailbox_id, uids);
  }

  for (const [mailboxId, uids] of byMailbox) {
    const mailboxes = await db.select<MailboxRow[]>(
      "SELECT * FROM email_mailbox WHERE id = $1 AND enabled = 1",
      [mailboxId],
    );
    const mailbox = mailboxes[0];
    if (!mailbox?.imap_host || !mailbox.imap_user) continue;

    // Primero descargar, después reemplazar: sin red no se pierde nada.
    const { messages } = await invoke<{ messages: FetchedEmail[] }>(
      "email_fetch_uids",
      {
        mailboxId,
        imapHost: mailbox.imap_host,
        imapPort: mailbox.imap_port,
        imapUser: mailbox.imap_user,
        folder: mailbox.folder_path,
        uids,
      },
    );

    const alerts: Alert[] = [];
    for (const msg of messages) {
      await db.execute(
        `DELETE FROM email_message
         WHERE mailbox_id = $1 AND uid = $2 AND parse_status = 'ignored'`,
        [mailboxId, msg.uid],
      );
      const result = await ingestFetched(mailboxId, msg);
      countIngest(total, result);
      if (result.alert) alerts.push(result.alert);
      total.scanned += 1;
    }
    await notifyNewMovements(alerts);

    const placeholders = uids.map((_, i) => `$${i + 2}`).join(",");
    await db.execute(
      `UPDATE email_message SET parse_status = 'failed'
       WHERE mailbox_id = $1 AND parse_status = 'ignored'
         AND uid IN (${placeholders})`,
      [mailboxId, ...uids],
    );
  }

  return total;
}

/** Sync IMAP + re-parsea pendientes + reintenta ignored rotos (HTML truncado). */
export async function refreshInterceptInbox(): Promise<RefreshInterceptResult> {
  const reingest = await reingestBrokenIgnoredEmails();
  const sync = await syncAllMailboxes();
  const { reparsePendingProposals } = await import("./proposals");
  const { updated } = await reparsePendingProposals();
  return {
    scanned: sync.scanned + reingest.scanned,
    proposals: sync.proposals + reingest.proposals,
    ignored: sync.ignored + reingest.ignored,
    reparsed: updated,
  };
}

export async function hasEmailConnected(): Promise<boolean> {
  const list = await listConnectedMailboxes();
  return list.length > 0;
}
