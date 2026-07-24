import type { Alert, AlertKind, NotificationPrefs } from "./types";
import { isInQuietHours } from "./dates";

export type DeliveryDecision = {
  inApp: boolean;
  os: boolean;
  reason?: string;
};

/**
 * Decide canales para una alerta. Puro.
 * `osDeliveredToday` = cuántas OS ya se enviaron hoy (cap).
 * `alreadyDeliveredOs` = esta alerta ya tuvo delivery OS.
 */
export function decideDelivery(
  alert: Pick<Alert, "kind" | "status" | "firesAt">,
  prefs: NotificationPrefs,
  opts: {
    now?: Date;
    osDeliveredToday: number;
    alreadyDeliveredOs: boolean;
    alreadyDeliveredInApp: boolean;
    /** Catch-up: fires_at en el pasado → no OS retroactivo. */
    skipOsCatchUp?: boolean;
  },
): DeliveryDecision {
  if (alert.status !== "active") {
    return { inApp: false, os: false, reason: "not_active" };
  }

  const now = opts.now ?? new Date();
  const firesMs = Date.parse(alert.firesAt);
  if (!Number.isNaN(firesMs) && firesMs > now.getTime()) {
    return { inApp: false, os: false, reason: "not_yet" };
  }

  const channel = prefs.kind[alert.kind as AlertKind] ?? "in_app";
  if (channel === "off") {
    return { inApp: false, os: false, reason: "kind_off" };
  }

  const inApp = !opts.alreadyDeliveredInApp;
  let os =
    prefs.masterOs &&
    channel === "os" &&
    !opts.alreadyDeliveredOs;

  if (os && opts.skipOsCatchUp) {
    const firesDay = alert.firesAt.slice(0, 10);
    const todayParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
    }).format(now);
    if (firesDay < todayParts) {
      os = false;
    }
  }

  if (os && isInQuietHours(now, prefs.quietHoursStart, prefs.quietHoursEnd)) {
    os = false;
  }

  if (os && opts.osDeliveredToday >= prefs.maxOsPerDay) {
    os = false;
  }

  return { inApp, os };
}
