import { getDb } from "../db";
import { newId } from "../ids";
import type {
  Alert,
  AlertKind,
  AlertPayload,
  AlertPriority,
  AlertStatus,
  AlertChannel,
} from "./types";

type AlertRow = {
  id: string;
  kind: AlertKind;
  status: AlertStatus;
  priority: AlertPriority;
  title: string;
  body: string;
  payload_json: string;
  dedupe_key: string;
  fires_at: string;
  expires_at: string | null;
  created_at: string;
  resolved_at: string | null;
};

function mapRow(row: AlertRow): Alert {
  let payload: AlertPayload = {};
  try {
    payload = JSON.parse(row.payload_json) as AlertPayload;
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    priority: row.priority,
    title: row.title,
    body: row.body,
    payload,
    dedupeKey: row.dedupe_key,
    firesAt: row.fires_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

export type UpsertAlertInput = {
  kind: AlertKind;
  priority?: AlertPriority;
  title: string;
  body: string;
  payload: AlertPayload;
  dedupeKey: string;
  firesAt: string;
  expiresAt?: string | null;
};

/** Inserta o actualiza si ya hay activa con mismo dedupe_key. */
export async function upsertActiveAlert(
  input: UpsertAlertInput,
): Promise<{ alert: Alert; created: boolean }> {
  const db = await getDb();
  const existing = await db.select<AlertRow[]>(
    `SELECT * FROM alert WHERE dedupe_key = $1 AND status = 'active' LIMIT 1`,
    [input.dedupeKey],
  );
  if (existing[0]) {
    await db.execute(
      `UPDATE alert SET title = $1, body = $2, payload_json = $3, fires_at = $4,
        expires_at = $5, priority = $6 WHERE id = $7`,
      [
        input.title,
        input.body,
        JSON.stringify(input.payload),
        input.firesAt,
        input.expiresAt ?? null,
        input.priority ?? "normal",
        existing[0].id,
      ],
    );
    const refreshed = await db.select<AlertRow[]>(
      `SELECT * FROM alert WHERE id = $1`,
      [existing[0].id],
    );
    return { alert: mapRow(refreshed[0]!), created: false };
  }

  const id = newId();
  await db.execute(
    `INSERT INTO alert
      (id, kind, status, priority, title, body, payload_json, dedupe_key, fires_at, expires_at)
     VALUES ($1, $2, 'active', $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      input.kind,
      input.priority ?? "normal",
      input.title,
      input.body,
      JSON.stringify(input.payload),
      input.dedupeKey,
      input.firesAt,
      input.expiresAt ?? null,
    ],
  );
  const rows = await db.select<AlertRow[]>(`SELECT * FROM alert WHERE id = $1`, [
    id,
  ]);
  return { alert: mapRow(rows[0]!), created: true };
}

export async function listActiveAlerts(): Promise<Alert[]> {
  const db = await getDb();
  const rows = await db.select<AlertRow[]>(
    `SELECT * FROM alert WHERE status = 'active' ORDER BY fires_at ASC, created_at ASC`,
  );
  return rows.map(mapRow);
}

/** Alertas activas listas para mostrar (fires_at <= now). */
export async function listDueActiveAlerts(now: Date = new Date()): Promise<Alert[]> {
  const db = await getDb();
  const rows = await db.select<AlertRow[]>(
    `SELECT * FROM alert WHERE status = 'active'`,
  );
  const nowMs = now.getTime();
  return rows
    .map(mapRow)
    .filter((a) => {
      const t = Date.parse(a.firesAt);
      return !Number.isNaN(t) && t <= nowMs;
    })
    .sort((a, b) => {
      const pr = (p: string) =>
        p === "high" ? 0 : p === "normal" ? 1 : 2;
      const d = pr(a.priority) - pr(b.priority);
      if (d !== 0) return d;
      return a.firesAt.localeCompare(b.firesAt);
    });
}

export async function getAlert(id: string): Promise<Alert | null> {
  const db = await getDb();
  const rows = await db.select<AlertRow[]>(`SELECT * FROM alert WHERE id = $1`, [
    id,
  ]);
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function resolveAlert(
  id: string,
  status: Extract<AlertStatus, "acted" | "dismissed" | "expired" | "suppressed">,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE alert SET status = $1, resolved_at = datetime('now') WHERE id = $2 AND status = 'active'`,
    [status, id],
  );
}

export async function expireAlertsByDedupePrefix(prefix: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE alert SET status = 'expired', resolved_at = datetime('now')
     WHERE status = 'active' AND dedupe_key LIKE $1`,
    [`${prefix}%`],
  );
}

export async function expireAlertByDedupeKey(dedupeKey: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE alert SET status = 'expired', resolved_at = datetime('now')
     WHERE status = 'active' AND dedupe_key = $1`,
    [dedupeKey],
  );
}

export async function recordDelivery(
  alertId: string,
  channel: AlertChannel,
  osId?: string | null,
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO notification_delivery (id, alert_id, channel, os_id)
     VALUES ($1, $2, $3, $4)`,
    [newId(), alertId, channel, osId ?? null],
  );
}

export async function hasDelivery(
  alertId: string,
  channel: AlertChannel,
): Promise<boolean> {
  const db = await getDb();
  const rows = await db.select<{ c: number }[]>(
    `SELECT COUNT(*) AS c FROM notification_delivery
     WHERE alert_id = $1 AND channel = $2`,
    [alertId, channel],
  );
  return (rows[0]?.c ?? 0) > 0;
}

/** OS deliveries desde medianoche Bogotá (aprox: date prefix). */
export async function countOsDeliveriesToday(todayYmd: string): Promise<number> {
  const db = await getDb();
  const rows = await db.select<{ c: number }[]>(
    `SELECT COUNT(*) AS c FROM notification_delivery
     WHERE channel = 'os' AND delivered_at >= $1`,
    [`${todayYmd}T00:00:00`],
  );
  return rows[0]?.c ?? 0;
}

export async function expireStalePaymentAlerts(
  entityType: string,
  entityId: string,
  keepKeys: Set<string>,
): Promise<void> {
  const db = await getDb();
  const prefix = `payment_due:${entityType}:${entityId}:`;
  const rows = await db.select<{ id: string; dedupe_key: string }[]>(
    `SELECT id, dedupe_key FROM alert
     WHERE status = 'active' AND dedupe_key LIKE $1`,
    [`${prefix}%`],
  );
  for (const row of rows) {
    if (!keepKeys.has(row.dedupe_key)) {
      await db.execute(
        `UPDATE alert SET status = 'expired', resolved_at = datetime('now') WHERE id = $1`,
        [row.id],
      );
    }
  }
}
