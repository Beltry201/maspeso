import { getDb } from "../db";
import { newId } from "../ids";
import { chunk, valuesPlaceholders } from "../sql-batch";
import {
  alertMatchesInput,
  type AlertSyncPlan,
  type UpsertAlertInput,
} from "./sync-plan";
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

const INSERT_COLUMNS = 10;

function insertParams(id: string, input: UpsertAlertInput): unknown[] {
  return [
    id,
    input.kind,
    "active",
    input.priority ?? "normal",
    input.title,
    input.body,
    JSON.stringify(input.payload),
    input.dedupeKey,
    input.firesAt,
    input.expiresAt ?? null,
  ];
}

async function insertAlerts(
  rows: { id: string; input: UpsertAlertInput }[],
): Promise<void> {
  const db = await getDb();
  for (const part of chunk(rows, 50)) {
    await db.execute(
      `INSERT INTO alert
        (id, kind, status, priority, title, body, payload_json, dedupe_key, fires_at, expires_at)
       VALUES ${valuesPlaceholders(part.length, INSERT_COLUMNS)}`,
      part.flatMap(({ id, input }) => insertParams(id, input)),
    );
  }
}

async function updateAlert(id: string, input: UpsertAlertInput): Promise<void> {
  const db = await getDb();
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
      id,
    ],
  );
}

/** Inserta o actualiza si ya hay activa con mismo dedupe_key. */
export async function upsertActiveAlert(
  input: UpsertAlertInput,
): Promise<{ alert: Alert; created: boolean }> {
  const db = await getDb();
  const rows = await db.select<AlertRow[]>(
    `SELECT * FROM alert WHERE dedupe_key = $1 AND status = 'active' LIMIT 1`,
    [input.dedupeKey],
  );
  const existing = rows[0] ? mapRow(rows[0]) : null;
  const fields = {
    kind: input.kind,
    priority: input.priority ?? "normal",
    title: input.title,
    body: input.body,
    payload: input.payload,
    dedupeKey: input.dedupeKey,
    firesAt: input.firesAt,
    expiresAt: input.expiresAt ?? null,
  };

  if (existing) {
    if (alertMatchesInput(existing, input)) {
      return { alert: existing, created: false };
    }
    await updateAlert(existing.id, input);
    return { alert: { ...existing, ...fields }, created: false };
  }

  const id = newId();
  await insertAlerts([{ id, input }]);
  return {
    alert: {
      id,
      status: "active",
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      ...fields,
    },
    created: true,
  };
}

/** Aplica el resultado de `planAlertSync`. Sin cambios no escribe nada. */
export async function applyAlertSync(plan: AlertSyncPlan): Promise<void> {
  const db = await getDb();
  // Expirar primero: libera las claves únicas de alertas activas.
  for (const ids of chunk(plan.expireIds, 500)) {
    await db.execute(
      `UPDATE alert SET status = 'expired', resolved_at = datetime('now')
       WHERE status = 'active' AND id IN ${valuesPlaceholders(1, ids.length)}`,
      ids,
    );
  }
  for (const { id, input } of plan.update) await updateAlert(id, input);
  if (plan.insert.length > 0) {
    await insertAlerts(plan.insert.map((input) => ({ id: newId(), input })));
  }
}

/** Claves que el usuario ya atendió o descartó, para no volver a mostrarlas. */
export async function listHandledAlertKeys(
  kinds: readonly AlertKind[],
): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.select<{ dedupe_key: string }[]>(
    `SELECT DISTINCT dedupe_key FROM alert
     WHERE status IN ('acted', 'dismissed')
       AND kind IN ${valuesPlaceholders(1, kinds.length)}`,
    [...kinds],
  );
  return new Set(rows.map((r) => r.dedupe_key));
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
  return dueAlerts(await listActiveAlerts(), now);
}

/** Las que ya toca mostrar, por prioridad y antigüedad. */
export function dueAlerts(alerts: Alert[], now: Date = new Date()): Alert[] {
  const nowMs = now.getTime();
  return alerts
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

export type DeliveryRecord = {
  alertId: string;
  channel: AlertChannel;
  osId?: string | null;
};

export async function recordDeliveries(
  records: DeliveryRecord[],
): Promise<void> {
  if (records.length === 0) return;
  const db = await getDb();
  for (const part of chunk(records, 100)) {
    await db.execute(
      `INSERT INTO notification_delivery (id, alert_id, channel, os_id)
       VALUES ${valuesPlaceholders(part.length, 4)}`,
      part.flatMap((r) => [newId(), r.alertId, r.channel, r.osId ?? null]),
    );
  }
}

/** Canales por los que ya salió cada alerta que sigue activa. */
export async function listActiveDeliveries(): Promise<
  Map<string, Set<AlertChannel>>
> {
  const db = await getDb();
  const rows = await db.select<{ alert_id: string; channel: AlertChannel }[]>(
    `SELECT DISTINCT d.alert_id, d.channel
     FROM notification_delivery d
     JOIN alert a ON a.id = d.alert_id
     WHERE a.status = 'active'`,
  );
  const map = new Map<string, Set<AlertChannel>>();
  for (const row of rows) {
    const channels = map.get(row.alert_id) ?? new Set<AlertChannel>();
    channels.add(row.channel);
    map.set(row.alert_id, channels);
  }
  return map;
}

/** Notificaciones del sistema enviadas desde la medianoche de Bogotá. */
export async function countOsDeliveriesToday(todayYmd: string): Promise<number> {
  const db = await getDb();
  // `delivered_at` es datetime('now'): UTC y con espacio. Bogotá es UTC-5 fijo.
  // Un mismo os_id = una notificación que agrupó varias alertas.
  const rows = await db.select<{ c: number }[]>(
    `SELECT COUNT(DISTINCT COALESCE(os_id, id)) AS c FROM notification_delivery
     WHERE channel = 'os' AND delivered_at >= $1`,
    [`${todayYmd} 05:00:00`],
  );
  return rows[0]?.c ?? 0;
}
