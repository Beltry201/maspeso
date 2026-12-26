import { isTauri } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";

const DB_URL = "sqlite:maspeso.db";

let dbPromise: Promise<Database> | null = null;

export class NotInTauriError extends Error {
  constructor() {
    super(
      "Estás viendo la UI en el navegador. Abre la ventana de escritorio de Maspeso (npm run tauri dev), no http://localhost:1420.",
    );
    this.name = "NotInTauriError";
  }
}

export function getDb(): Promise<Database> {
  if (!isTauri()) {
    return Promise.reject(new NotInTauriError());
  }
  // Si abrir falla no se guarda el error: el siguiente intento vuelve a probar.
  dbPromise ??= Database.load(DB_URL).catch((err: unknown) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}
