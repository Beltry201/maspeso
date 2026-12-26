import { appDataDir, join } from "@tauri-apps/api/path";
import { BaseDirectory, exists, mkdir } from "@tauri-apps/plugin-fs";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";

export const EXPORTS_REL_DIR = "analytics/exports";

export async function ensureExportsDir(): Promise<void> {
  if (!(await exists(EXPORTS_REL_DIR, { baseDir: BaseDirectory.AppData }))) {
    await mkdir(EXPORTS_REL_DIR, {
      baseDir: BaseDirectory.AppData,
      recursive: true,
    });
  }
}

export async function getExportsDirAbsolute(): Promise<string> {
  const base = await appDataDir();
  return join(base, EXPORTS_REL_DIR);
}

export async function openExportsFolder(): Promise<void> {
  await ensureExportsDir();
  const abs = await getExportsDirAbsolute();
  try {
    await revealItemInDir(abs);
  } catch {
    await openPath(abs);
  }
}
