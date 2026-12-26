import {
  closeSessionRow,
  insertEventRows,
  insertSession,
  recordActivity,
  type NewEvent,
} from "./store";
import type { SessionEndReason } from "./schema-events";

export const IDLE_MS = 5 * 60 * 1000;
/** Clics y eventos se guardan juntos: la interacción no espera a la base. */
const FLUSH_MS = 3000;

let session: Promise<string> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let queue: NewEvent[] = [];
let pendingClicks = 0;

function nowIso(): string {
  return new Date().toISOString();
}

function clearIdleTimer(): void {
  if (idleTimer != null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function armIdleTimer(): void {
  clearIdleTimer();
  idleTimer = setTimeout(() => {
    void endSession("idle").catch(() => undefined);
  }, IDLE_MS);
}

/** Abre la sesión si no hay una; llamadas simultáneas comparten la misma. */
export function startSession(): Promise<string> {
  if (!session) {
    const startedAt = nowIso();
    queue.push({ ts: startedAt, name: "session.start", props: null });
    session = insertSession(startedAt).catch((err: unknown) => {
      session = null;
      throw err;
    });
    scheduleFlush();
  }
  armIdleTimer();
  return session;
}

function scheduleFlush(): void {
  flushTimer ??= setTimeout(() => {
    void flushEvents().catch(() => undefined);
  }, FLUSH_MS);
}

async function flushEvents(): Promise<void> {
  if (flushTimer != null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!session || queue.length === 0) return;
  const events = queue;
  const clicks = pendingClicks;
  queue = [];
  pendingClicks = 0;
  const id = await session;
  await insertEventRows(id, events);
  await recordActivity(id, events[events.length - 1].ts, clicks);
}

/** Encola un evento en la sesión activa (abre una si estaba cerrada). */
export function enqueueEvent(
  name: string,
  props?: Record<string, unknown> | null,
): void {
  void startSession().catch(() => undefined);
  queue.push({ ts: nowIso(), name, props });
  scheduleFlush();
}

export function enqueueClick(props: Record<string, unknown>): void {
  pendingClicks += 1;
  enqueueEvent("ui.click", props);
}

export async function endSession(reason: SessionEndReason): Promise<void> {
  if (!session) return;
  clearIdleTimer();
  const endedAt = nowIso();
  queue.push({ ts: endedAt, name: "session.end", props: { reason } });
  const closing = session;
  await flushEvents();
  session = null;
  await closeSessionRow(await closing, endedAt, reason);
}

export async function startAnalyticsLifecycle(): Promise<void> {
  await startSession();
}

export async function flushOnAppClose(): Promise<void> {
  await endSession("app_close");
}
