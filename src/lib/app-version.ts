import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";

/** Versión de la app (tauri.conf / package). Fallback a package en browser. */
export async function getAppVersion(): Promise<string> {
  if (isTauri()) {
    try {
      return await getVersion();
    } catch {
      /* fall through */
    }
  }
  return "0.2.2";
}
