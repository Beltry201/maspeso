/**
 * Auto-update vía GitHub Releases (latest.json).
 * Solo en Tauri; en browser no-op.
 */
import { isTauri } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

export type UpdateCheckResult =
  | { status: "unavailable" }
  | { status: "up_to_date" }
  | { status: "available"; version: string; body: string | null; update: Update }
  | { status: "error"; message: string };

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  if (!isTauri()) return { status: "unavailable" };
  try {
    const update = await check();
    if (!update) return { status: "up_to_date" };
    return {
      status: "available",
      version: update.version,
      body: update.body ?? null,
      update,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "error", message };
  }
}

export async function downloadAndInstallUpdate(
  update: Update,
): Promise<{ status: "ok" } | { status: "error"; message: string }> {
  try {
    await update.downloadAndInstall();
    await relaunch();
    return { status: "ok" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "error", message };
  }
}
