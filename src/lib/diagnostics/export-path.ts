import { appDataDir, join } from "@tauri-apps/api/path";
import { BaseDirectory, exists, mkdir } from "@tauri-apps/plugin-fs";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";

export const DIAGNOSTICS_DIR = "diagnostics";
export const LOG_REL_PATH = `${DIAGNOSTICS_DIR}/log.jsonl`;
export const EXPORTS_REL_DIR = `${DIAGNOSTICS_DIR}/exports`;

export async function ensureDiagnosticsDir(): Promise<void> {
  if (!(await exists(DIAGNOSTICS_DIR, { baseDir: BaseDirectory.AppData }))) {
    await mkdir(DIAGNOSTICS_DIR, {
      baseDir: BaseDirectory.AppData,
      recursive: true,
    });
  }
}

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

/** Abre la carpeta de exports en el Finder / Explorer. */
export async function openDiagnosticsExportsFolder(): Promise<void> {
  await ensureExportsDir();
  const abs = await getExportsDirAbsolute();
  try {
    // Preferido: revelar en el explorador del sistema.
    await revealItemInDir(abs);
  } catch {
    // Fallback: abrir el path como carpeta (mismo permiso opener).
    await openPath(abs);
  }
}
