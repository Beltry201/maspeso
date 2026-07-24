import { BaseDirectory, exists, remove } from "@tauri-apps/plugin-fs";
import { getDb } from "./db";
import { newId } from "./ids";

const MASPESO_STORAGE_PREFIX = "maspeso.";

/**
 * Borra verdad local + prefs de la app. Conserva schema (migraciones).
 * Tras esto hay que recargar la ventana.
 */
export async function factoryReset(): Promise<void> {
  const db = await getDb();

  // Orden: hijos → padres (FKs). analytics_event → session; message → conversation; etc.
  const deletes = [
    "DELETE FROM notification_delivery",
    "DELETE FROM alert",
    "DELETE FROM analytics_event",
    "DELETE FROM analytics_session",
    "DELETE FROM analytics_meta",
    "DELETE FROM message",
    "DELETE FROM conversation",
    "DELETE FROM recommendation",
    "DELETE FROM foto_briefing",
    "DELETE FROM payment_plan",
    "DELETE FROM debt_payment",
    "DELETE FROM ledger_entry",
    "DELETE FROM intercept_proposal",
    "DELETE FROM email_message",
    "DELETE FROM email_mailbox",
    "DELETE FROM import_batch",
    "DELETE FROM instrument",
    "DELETE FROM bank_account",
    "DELETE FROM goal_contribution",
    "DELETE FROM goal",
    "DELETE FROM exchange_rate",
    "DELETE FROM receivable",
    "DELETE FROM debt",
    "DELETE FROM subscription",
    "DELETE FROM income_stream",
    "DELETE FROM profile",
  ];

  for (const sql of deletes) {
    await db.execute(sql);
  }

  await db.execute(
    `INSERT INTO profile (id, base_currency, timezone) VALUES (1, 'COP', 'America/Bogota')`,
  );
  await db.execute(
    `INSERT INTO payment_plan (id, mode, allocations_json) VALUES (1, NULL, '[]')`,
  );
  await db.execute(
    `INSERT INTO analytics_meta (id, install_id) VALUES (1, $1)`,
    [newId()],
  );

  try {
    if (await exists("statements", { baseDir: BaseDirectory.AppData })) {
      await remove("statements", {
        baseDir: BaseDirectory.AppData,
        recursive: true,
      });
    }
    if (await exists("email-inbox", { baseDir: BaseDirectory.AppData })) {
      await remove("email-inbox", {
        baseDir: BaseDirectory.AppData,
        recursive: true,
      });
    }
  } catch {
    /* carpeta puede no existir o fallar permisos puntuales */
  }

  clearMaspesoLocalStorage();
}

function clearMaspesoLocalStorage(): void {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(MASPESO_STORAGE_PREFIX)) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
}
