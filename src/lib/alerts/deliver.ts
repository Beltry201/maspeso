import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import { bogotaDateIso } from "./dates";
import { decideDelivery } from "./policy";
import { loadNotificationPrefs } from "./prefs";
import {
  countOsDeliveriesToday,
  dueAlerts,
  listActiveAlerts,
  listActiveDeliveries,
  recordDeliveries,
} from "./store";
import type { Alert } from "./types";

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      const perm = await requestPermission();
      granted = perm === "granted";
    }
    return granted;
  } catch {
    return false;
  }
}

export type SendOsResult = {
  ok: boolean;
  error?: string;
  /** En tauri dev usamos osascript (sin entrada “Terminal” en Ajustes). */
  viaOsascript?: boolean;
};

/**
 * Envía al Notification Center. Usa comando Rust propio (devuelve error real);
 * el plugin oficial traga fallos de show().
 */
export async function sendOsNotification(
  alert: Pick<Alert, "title" | "body">,
): Promise<SendOsResult> {
  if (!isTauri()) {
    return { ok: false, error: "Solo disponible en la app de escritorio." };
  }
  const okPerm = await ensureNotificationPermission();
  if (!okPerm) {
    return { ok: false, error: "Sin permiso de notificaciones." };
  }
  try {
    await invoke("alerts_send_os_notification", {
      title: alert.title,
      body: alert.body,
    });
    return {
      ok: true,
      viaOsascript: import.meta.env.DEV,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

export type DeliverResult = {
  inAppIds: string[];
  osIds: string[];
};

/**
 * Entrega alertas due: in-app (marca delivery) + OS si policy lo permite.
 * Catch-up: no reenvía OS para fires_at de días pasados.
 */
export async function deliverDueAlerts(
  now: Date = new Date(),
): Promise<DeliverResult> {
  return deliver(dueAlerts(await listActiveAlerts(), now), {
    now,
    skipOsCatchUp: true,
  });
}

/** Entrega inmediata de alertas recién creadas (movimientos del correo). */
export async function deliverAlertsNow(alerts: Alert[]): Promise<void> {
  await deliver(alerts, { now: new Date(), skipOsCatchUp: false });
}

type OsNotification = { title: string; body: string; alertIds: string[] };

/** Varios movimientos del correo a la vez salen como una sola notificación. */
export function groupOsNotifications(
  alerts: Alert[],
  coalesceIntercepts: boolean,
): OsNotification[] {
  const single = (a: Alert): OsNotification => ({
    title: a.title,
    body: a.body,
    alertIds: [a.id],
  });
  const intercepts = alerts.filter((a) => a.kind === "intercept_pending");
  if (!coalesceIntercepts || intercepts.length < 2) return alerts.map(single);
  return [
    ...alerts.filter((a) => a.kind !== "intercept_pending").map(single),
    {
      title: `${intercepts.length} movimientos por confirmar`,
      body: "Llegaron de tu correo. Revísalos en Movimiento.",
      alertIds: intercepts.map((a) => a.id),
    },
  ];
}

async function deliver(
  alerts: Alert[],
  opts: { now: Date; skipOsCatchUp: boolean },
): Promise<DeliverResult> {
  if (alerts.length === 0) return { inAppIds: [], osIds: [] };

  const prefs = loadNotificationPrefs();
  const [delivered, sentToday] = await Promise.all([
    listActiveDeliveries(),
    countOsDeliveriesToday(bogotaDateIso(opts.now)),
  ]);

  const inAppIds: string[] = [];
  const forOs: Alert[] = [];
  for (const alert of alerts) {
    const channels = delivered.get(alert.id);
    const decision = decideDelivery(alert, prefs, {
      now: opts.now,
      osDeliveredToday: sentToday,
      alreadyDeliveredOs: channels?.has("os") ?? false,
      alreadyDeliveredInApp: channels?.has("in_app") ?? false,
      skipOsCatchUp: opts.skipOsCatchUp,
    });
    if (decision.inApp) inAppIds.push(alert.id);
    if (decision.os) forOs.push(alert);
  }
  await recordDeliveries(
    inAppIds.map((alertId) => ({ alertId, channel: "in_app" })),
  );

  const osIds: string[] = [];
  let remaining = prefs.maxOsPerDay - sentToday;
  for (const n of groupOsNotifications(forOs, prefs.coalesceIntercepts)) {
    if (remaining <= 0) break;
    const result = await sendOsNotification(n);
    if (!result.ok) continue;
    remaining -= 1;
    osIds.push(...n.alertIds);
    // Mismo os_id para todo el grupo: cuenta una vez en el tope diario.
    await recordDeliveries(
      n.alertIds.map((alertId) => ({
        alertId,
        channel: "os",
        osId: n.alertIds[0],
      })),
    );
  }

  return { inAppIds, osIds };
}
