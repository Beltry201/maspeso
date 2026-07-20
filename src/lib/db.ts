import { isTauri } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";

const DB_URL = "sqlite:maspeso.db";

export type DbHealth = {
  ok: boolean;
  baseCurrency: string;
  profileReady: boolean;
  incomeCount: number;
  debtCount: number;
};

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
  if (!dbPromise) {
    dbPromise = Database.load(DB_URL);
  }
  return dbPromise;
}

export async function checkDbHealth(): Promise<DbHealth> {
  const db = await getDb();

  const profiles = await db.select<{ base_currency: string }[]>(
    "SELECT base_currency FROM profile WHERE id = 1",
  );
  const incomes = await db.select<{ c: number }[]>(
    "SELECT COUNT(*) AS c FROM income_stream WHERE archived_at IS NULL",
  );
  const debts = await db.select<{ c: number }[]>(
    "SELECT COUNT(*) AS c FROM debt WHERE archived_at IS NULL",
  );

  const profile = profiles[0];

  return {
    ok: Boolean(profile),
    baseCurrency: profile?.base_currency ?? "COP",
    profileReady: Boolean(profile),
    incomeCount: incomes[0]?.c ?? 0,
    debtCount: debts[0]?.c ?? 0,
  };
}
