import { getDb } from "./db";
import { newId } from "./ids";
import type { ChatMessage, ChatRole } from "./onboarding";

const MAIN_TITLE = "Principal";

type MessageRow = {
  id: string;
  role: ChatRole;
  body: string;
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

export async function loadMessages(
  conversationId: string,
): Promise<ChatMessage[]> {
  const db = await getDb();
  const rows = await db.select<MessageRow[]>(
    "SELECT id, role, body FROM message WHERE conversation_id = $1 ORDER BY created_at ASC",
    [conversationId],
  );
  return rows.map((r) => ({ id: r.id, role: r.role, body: r.body }));
}

export async function appendMessages(
  conversationId: string,
  messages: ChatMessage[],
): Promise<void> {
  if (messages.length === 0) return;
  const db = await getDb();
  for (const m of messages) {
    await db.execute(
      `INSERT OR IGNORE INTO message (id, conversation_id, role, body) VALUES ($1, $2, $3, $4)`,
      [m.id, conversationId, m.role, m.body],
    );
  }
}
