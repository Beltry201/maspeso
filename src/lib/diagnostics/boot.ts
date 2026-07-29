import { errorMessage } from "./sanitize";
import { loadPersistedLogs, logError, logInfo } from "./logger";

let handlersInstalled = false;

/**
 * Carga logs persistidos y registra capturas globales.
 * Seguro llamar una vez al boot; no-ops si se repite.
 */
export async function bootDiagnostics(): Promise<void> {
  await loadPersistedLogs();
  if (handlersInstalled) return;
  handlersInstalled = true;

  logInfo("boot", "diagnostics ready");

  window.addEventListener("error", (event) => {
    logError("ui", errorMessage(event.error ?? event.message), {
      source: event.filename || undefined,
      line: event.lineno || undefined,
      col: event.colno || undefined,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    logError("ui", errorMessage(event.reason), {
      kind: "unhandledrejection",
    });
  });
}
