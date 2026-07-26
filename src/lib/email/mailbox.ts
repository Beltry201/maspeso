import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@tauri-apps/api/core";
import { getDb } from "../db";
import { newId } from "../ids";
import type { EmailMailbox } from "../types";
import { ingestEmailMessage } from "./ingest";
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

type ImapSyncResult = {
  messages: FetchedEmail[];
  max_uid: number | null;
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

  const result = await invoke<ImapSyncResult>("email_sync_imap", {
    mailboxId,
    imapHost: mailbox.imap_host,
    imapPort: mailbox.imap_port,
    imapUser: mailbox.imap_user,
    folder: mailbox.folder_path,
    lastUid: mailbox.last_uid,
  });

  let proposals = 0;
  let ignored = 0;

  for (const msg of result.messages) {
    const ingested = await ingestEmailMessage({
      mailboxId,
      uid: msg.uid,
      messageId: msg.message_id,
      from: msg.from,
      subject: msg.subject,
      receivedAt: msg.received_at,
      bodyText: msg.body_text,
    });
    if (ingested.status === "parsed") proposals += 1;
    if (ingested.status === "ignored") ignored += 1;
  }

  if (result.max_uid != null) {
    await db.execute("UPDATE email_mailbox SET last_uid = $1 WHERE id = $2", [
      result.max_uid,
      mailboxId,
    ]);
  }

  return {
    scanned: result.messages.length,
    proposals,
    ignored,
  };
}

export async function syncAllMailboxes(): Promise<SyncAllResult> {
  const mailboxes = await listConnectedMailboxes();
  let total: SyncAllResult = { scanned: 0, proposals: 0, ignored: 0 };
  for (const m of mailboxes) {
    const r = await syncEmailMailbox(m.id);
    total = {
      scanned: total.scanned + r.scanned,
      proposals: total.proposals + r.proposals,
      ignored: total.ignored + r.ignored,
    };
  }
  return total;
}

export type RefreshInterceptResult = SyncAllResult & { reparsed: number };

/** Sync IMAP + re-parsea pendientes (corrige montos con parser nuevo). */
export async function refreshInterceptInbox(): Promise<RefreshInterceptResult> {
  const sync = await syncAllMailboxes();
  const { reparsePendingProposals } = await import("./proposals");
  const { updated } = await reparsePendingProposals();
  return { ...sync, reparsed: updated };
}

export async function hasEmailConnected(): Promise<boolean> {
  const list = await listConnectedMailboxes();
  return list.length > 0;
}
