import { getDb } from "./db";
import { newId } from "./ids";
import type { ChatMessage, ChatRole } from "./onboarding";

const MAIN_TITLE = "Principal";
export const NEW_CHAT_TITLE = "Nuevo chat";

type MessageRow = {
  id: string;
  role: ChatRole;
  body: string;
  meta_json: string | null;
};

export type ConversationSummary = {
  id: string;
  title: string;
  startedAt: string;
  archivedAt: string | null;
  /** Último mensaje (para snippet y orden por actividad). */
  lastBody: string | null;
  lastAt: string | null;
};

export async function ensureMainConversation(): Promise<string> {
  const db = await getDb();
  const existing = await db.select<{ id: string }[]>(
    "SELECT id FROM conversation WHERE title = $1 AND archived_at IS NULL ORDER BY started_at DESC LIMIT 1",
    [MAIN_TITLE],
  );
  if (existing[0]) return existing[0].id;

  const id = newId();
  await db.execute(
    `INSERT INTO conversation (id, title) VALUES ($1, $2)`,
    [id, MAIN_TITLE],
  );
  return id;
}

export async function createConversation(): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.execute(`INSERT INTO conversation (id, title) VALUES ($1, $2)`, [
    id,
    NEW_CHAT_TITLE,
  ]);
  return id;
}

/** Lista chats ordenados por actividad. `query` busca en título y mensajes. */
export async function listConversations(opts?: {
  query?: string;
}): Promise<ConversationSummary[]> {
  const db = await getDb();
  const query = opts?.query?.trim();

  const params: string[] = [];
  let where = "";
  if (query) {
    params.push(`%${query}%`, `%${query}%`);
    where = `WHERE (c.title LIKE $1 OR EXISTS (
      SELECT 1 FROM message mq
      WHERE mq.conversation_id = c.id AND mq.body LIKE $2
    ))`;
  }

  const rows = await db.select<
    Array<{
      id: string;
      title: string;
      started_at: string;
      archived_at: string | null;
      last_body: string | null;
      last_at: string | null;
    }>
  >(
    `SELECT c.id, c.title, c.started_at, c.archived_at,
       (SELECT m.body FROM message m WHERE m.conversation_id = c.id
        ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_body,
       (SELECT m.created_at FROM message m WHERE m.conversation_id = c.id
        ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) AS last_at
     FROM conversation c
     ${where}
     ORDER BY COALESCE(last_at, c.started_at) DESC`,
    params,
  );

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    startedAt: r.started_at,
    archivedAt: r.archived_at,
    lastBody: r.last_body,
    lastAt: r.last_at,
  }));
}

export async function setConversationArchived(
  id: string,
  archived: boolean,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE conversation SET archived_at = ${archived ? "datetime('now')" : "NULL"} WHERE id = $1`,
    [id],
  );
}

export async function renameConversation(
  id: string,
  title: string,
): Promise<void> {
  const db = await getDb();
  await db.execute(`UPDATE conversation SET title = $1 WHERE id = $2`, [
    title,
    id,
  ]);
}

export async function getConversationTitle(id: string): Promise<string | null> {
  const db = await getDb();
  const rows = await db.select<{ title: string }[]>(
    "SELECT title FROM conversation WHERE id = $1",
    [id],
  );
  return rows[0]?.title ?? null;
}

export async function loadMessages(
  conversationId: string,
): Promise<ChatMessage[]> {
  const db = await getDb();
  const rows = await db.select<MessageRow[]>(
    "SELECT id, role, body, meta_json FROM message WHERE conversation_id = $1 ORDER BY created_at ASC",
    [conversationId],
  );
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    body: r.body,
    meta: r.meta_json
      ? (JSON.parse(r.meta_json) as ChatMessage["meta"])
      : undefined,
  }));
}

export async function appendMessages(
  conversationId: string,
  messages: ChatMessage[],
): Promise<void> {
  if (messages.length === 0) return;
  const db = await getDb();
  for (const m of messages) {
    await db.execute(
      `INSERT OR IGNORE INTO message (id, conversation_id, role, body, meta_json) VALUES ($1, $2, $3, $4, $5)`,
      [
        m.id,
        conversationId,
        m.role,
        m.body,
        m.meta ? JSON.stringify(m.meta) : null,
      ],
    );
  }
}

export async function deleteMessages(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");
  await db.execute(
    `DELETE FROM message WHERE id IN (${placeholders})`,
    ids,
  );
}

export async function updateMessageMeta(
  messageId: string,
  meta: ChatMessage["meta"],
): Promise<void> {
  const db = await getDb();
  await db.execute(`UPDATE message SET meta_json = $1 WHERE id = $2`, [
    meta ? JSON.stringify(meta) : null,
    messageId,
  ]);
}
