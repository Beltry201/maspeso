import { isTauri } from "@tauri-apps/api/core";
import {
  BaseDirectory,
  exists,
  readTextFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { ensureDiagnosticsDir, LOG_REL_PATH } from "./export-path";
import { sanitizeMeta, truncateMessage } from "./sanitize";
import type { LogEntry, LogLevel, LogScope } from "./types";

const RING_MAX = 500;

let ring: LogEntry[] = [];
let persistQueue: Promise<void> = Promise.resolve();
let booted = false;

function pushRing(entry: LogEntry): void {
  ring.push(entry);
  if (ring.length > RING_MAX) {
    ring = ring.slice(ring.length - RING_MAX);
  }
}

function parseLine(line: string): LogEntry | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const v = JSON.parse(trimmed) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const o = v as Record<string, unknown>;
    if (
      typeof o.ts !== "string" ||
      typeof o.level !== "string" ||
      typeof o.scope !== "string" ||
      typeof o.message !== "string"
    ) {
      return null;
    }
    return {
      ts: o.ts,
      level: o.level as LogLevel,
      scope: o.scope as LogScope,
      message: o.message,
      meta:
        o.meta && typeof o.meta === "object" && !Array.isArray(o.meta)
          ? (o.meta as Record<string, unknown>)
          : undefined,
    };
  } catch {
    return null;
  }
}

async function persistEntry(entry: LogEntry): Promise<void> {
  if (!isTauri()) return;
  try {
    await ensureDiagnosticsDir();
    const line = `${JSON.stringify(entry)}\n`;
    const opts = { baseDir: BaseDirectory.AppData, append: true as const };
    if (await exists(LOG_REL_PATH, { baseDir: BaseDirectory.AppData })) {
      await writeTextFile(LOG_REL_PATH, line, opts);
    } else {
      await writeTextFile(LOG_REL_PATH, line, {
        baseDir: BaseDirectory.AppData,
      });
    }
  } catch {
    /* never block UX */
  }
}

function enqueuePersist(entry: LogEntry): void {
  persistQueue = persistQueue
    .then(() => persistEntry(entry))
    .catch(() => undefined);
}

function write(
  level: LogLevel,
  scope: LogScope,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    scope,
    message: truncateMessage(message),
    meta: sanitizeMeta(meta),
  };
  pushRing(entry);
  enqueuePersist(entry);
}

export function logInfo(
  scope: LogScope,
  message: string,
  meta?: Record<string, unknown>,
): void {
  write("info", scope, message, meta);
}

export function logWarn(
  scope: LogScope,
  message: string,
  meta?: Record<string, unknown>,
): void {
  write("warn", scope, message, meta);
}

export function logError(
  scope: LogScope,
  message: string,
  meta?: Record<string, unknown>,
): void {
  write("error", scope, message, meta);
}

/** Carga jsonl existente al ring (últimas RING_MAX). Idempotente. */
export async function loadPersistedLogs(): Promise<void> {
  if (booted) return;
  booted = true;
  if (!isTauri()) return;
  try {
    if (!(await exists(LOG_REL_PATH, { baseDir: BaseDirectory.AppData }))) {
      return;
    }
    const raw = await readTextFile(LOG_REL_PATH, {
      baseDir: BaseDirectory.AppData,
    });
    const loaded: LogEntry[] = [];
    for (const line of raw.split("\n")) {
      const entry = parseLine(line);
      if (entry) loaded.push(entry);
    }
    const slice = loaded.slice(Math.max(0, loaded.length - RING_MAX));
    // Prefijo: disco primero, luego lo que ya hubiera en memoria esta sesión
    ring = [...slice, ...ring].slice(-RING_MAX);
  } catch {
    /* ignore */
  }
}

export function getLogEntries(): LogEntry[] {
  return [...ring];
}
