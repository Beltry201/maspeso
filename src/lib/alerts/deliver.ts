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
  hasDelivery,
  listDueActiveAlerts,
  recordDelivery,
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
  alert: Alert,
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
  const prefs = loadNotificationPrefs();
  const today = bogotaDateIso(now);
  const due = await listDueActiveAlerts(now);
  let osToday = await countOsDeliveriesToday(today);
  const inAppIds: string[] = [];
  const osIds: string[] = [];

  for (const alert of due) {
    const alreadyOs = await hasDelivery(alert.id, "os");
    const alreadyInApp = await hasDelivery(alert.id, "in_app");
    const decision = decideDelivery(alert, prefs, {
      now,
      osDeliveredToday: osToday,
      alreadyDeliveredOs: alreadyOs,
      alreadyDeliveredInApp: alreadyInApp,
      skipOsCatchUp: true,
    });

    if (decision.inApp) {
      await recordDelivery(alert.id, "in_app");
      inAppIds.push(alert.id);
    }
    if (decision.os) {
      const result = await sendOsNotification(alert);
      if (result.ok) {
        await recordDelivery(alert.id, "os", alert.id);
        osToday += 1;
        osIds.push(alert.id);
      }
    }
  }

  return { inAppIds, osIds };
}

/** OS inmediato para una alerta recién creada (intercept), respetando policy. */
export async function deliverAlertNow(alert: Alert): Promise<void> {
  const prefs = loadNotificationPrefs();
  const today = bogotaDateIso();
  const osToday = await countOsDeliveriesToday(today);
  const alreadyOs = await hasDelivery(alert.id, "os");
  const alreadyInApp = await hasDelivery(alert.id, "in_app");
  const decision = decideDelivery(alert, prefs, {
    osDeliveredToday: osToday,
    alreadyDeliveredOs: alreadyOs,
    alreadyDeliveredInApp: alreadyInApp,
    skipOsCatchUp: false,
  });
  if (decision.inApp && !alreadyInApp) {
    await recordDelivery(alert.id, "in_app");
  }
  if (decision.os) {
    const result = await sendOsNotification(alert);
    if (result.ok) {
      await recordDelivery(alert.id, "os", alert.id);
    }
  }
}
