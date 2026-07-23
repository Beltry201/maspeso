import { getDb } from "@/lib/db";
import { newId } from "@/lib/ids";
import {
  sanitizeProps,
  type EventProps,
  type SessionEndReason,
} from "./schema-events";

type MetaRow = { install_id: string };
type SessionRow = {
  id: string;
  started_at: string;
  ended_at: string | null;
  last_active_at: string;
  click_count: number;
  end_reason: string | null;
};
type EventRow = {
  id: string;
  session_id: string;
  ts: string;
  name: string;
  props_json: string;
};

export async function ensureInstallId(): Promise<string> {
  const db = await getDb();
  const rows = await db.select<MetaRow[]>(
    "SELECT install_id FROM analytics_meta WHERE id = 1",
  );
  if (rows[0]?.install_id) return rows[0].install_id;
  const installId = newId();
  await db.execute(
    "INSERT INTO analytics_meta (id, install_id) VALUES (1, $1)",
    [installId],
  );
  return installId;
}

export async function insertSession(startedAt: string): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.execute(
    `INSERT INTO analytics_session (id, started_at, last_active_at, click_count)
     VALUES ($1, $2, $2, 0)`,
    [id, startedAt],
  );
  return id;
}

export async function closeSessionRow(
  sessionId: string,
  endedAt: string,
  reason: SessionEndReason,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE analytics_session
     SET ended_at = $1, end_reason = $2, last_active_at = $1
     WHERE id = $3 AND ended_at IS NULL`,
    [endedAt, reason, sessionId],
  );
}

export async function touchSessionRow(
  sessionId: string,
  at: string,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE analytics_session SET last_active_at = $1 WHERE id = $2 AND ended_at IS NULL`,
    [at, sessionId],
  );
}

export async function bumpClickCount(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE analytics_session
     SET click_count = click_count + 1
     WHERE id = $1 AND ended_at IS NULL`,
    [sessionId],
  );
}

export async function insertEventRow(
  sessionId: string,
  name: string,
  props?: Record<string, unknown> | null,
  ts?: string,
): Promise<void> {
  const db = await getDb();
  const clean = sanitizeProps(props);
  await db.execute(
    `INSERT INTO analytics_event (id, session_id, ts, name, props_json)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      newId(),
      sessionId,
      ts ?? new Date().toISOString(),
      name,
      JSON.stringify(clean),
    ],
  );
}

export async function listAllSessions(): Promise<SessionRow[]> {
  const db = await getDb();
  return db.select<SessionRow[]>(
    `SELECT id, started_at, ended_at, last_active_at, click_count, end_reason
     FROM analytics_session
     ORDER BY started_at ASC`,
  );
}

export async function listEventsForSessions(
  sessionIds: string[],
): Promise<EventRow[]> {
  if (sessionIds.length === 0) return [];
  const db = await getDb();
  const placeholders = sessionIds.map((_, i) => `$${i + 1}`).join(", ");
  return db.select<EventRow[]>(
    `SELECT id, session_id, ts, name, props_json
     FROM analytics_event
     WHERE session_id IN (${placeholders})
     ORDER BY ts ASC`,
    sessionIds,
  );
}

export type { EventProps, SessionRow, EventRow };
