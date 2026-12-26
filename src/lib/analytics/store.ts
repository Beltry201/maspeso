import { getDb } from "@/lib/db";
import { newId } from "@/lib/ids";
import { chunk, valuesPlaceholders } from "@/lib/sql-batch";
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

/** Última actividad y clics acumulados desde el guardado anterior. */
export async function recordActivity(
  sessionId: string,
  at: string,
  clicks: number,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE analytics_session
     SET last_active_at = $1, click_count = click_count + $2
     WHERE id = $3 AND ended_at IS NULL`,
    [at, clicks, sessionId],
  );
}

export type NewEvent = {
  ts: string;
  name: string;
  props?: Record<string, unknown> | null;
};

export async function insertEventRows(
  sessionId: string,
  events: NewEvent[],
): Promise<void> {
  const db = await getDb();
  for (const part of chunk(events, 100)) {
    await db.execute(
      `INSERT INTO analytics_event (id, session_id, ts, name, props_json)
       VALUES ${valuesPlaceholders(part.length, 5)}`,
      part.flatMap((e) => [
        newId(),
        sessionId,
        e.ts,
        e.name,
        JSON.stringify(sanitizeProps(e.props)),
      ]),
    );
  }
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
