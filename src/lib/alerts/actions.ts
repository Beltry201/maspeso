import type { Alert, AlertRoute } from "./types";
import { resolveAlert } from "./store";

export type AlertActionHandler = {
  setView: (view: string) => void;
  onSeed?: (seed: string) => void;
  openSettings?: (section: string) => void;
  onGoToLiquidez?: () => void;
};

/**
 * Navega según payload de la alerta (deep link in-app / click OS).
 * Scheme futuro: maspeso://alert/{id} → getAlert → openAlertAction.
 */
export function openAlertAction(
  alert: Alert,
  handlers: AlertActionHandler,
): void {
  const route: AlertRoute = alert.payload.route ?? "foto";
  switch (route) {
    case "movimiento":
      handlers.setView("movimiento");
      break;
    case "obligaciones":
      handlers.setView("obligaciones");
      break;
    case "liquidez":
      handlers.onGoToLiquidez?.();
      if (alert.payload.seed) handlers.onSeed?.(alert.payload.seed);
      break;
    case "settings_notifications":
      handlers.openSettings?.("notifications");
      break;
    default:
      handlers.setView("foto");
      break;
  }
  if (alert.payload.seed && route !== "liquidez") {
    handlers.onSeed?.(alert.payload.seed);
  }
}

export async function dismissAlert(id: string): Promise<void> {
  await resolveAlert(id, "dismissed");
}

export async function actOnAlert(id: string): Promise<void> {
  await resolveAlert(id, "acted");
}
