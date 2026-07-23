import {
  bumpClickCount,
  closeSessionRow,
  insertEventRow,
  insertSession,
  touchSessionRow,
} from "./store";
import type { SessionEndReason } from "./schema-events";

export const IDLE_MS = 5 * 60 * 1000;

let activeSessionId: string | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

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
    void endSession("idle");
  }, IDLE_MS);
}

export function getActiveSessionId(): string | null {
  return activeSessionId;
}

export async function startSession(): Promise<string> {
  if (activeSessionId) return activeSessionId;
  const startedAt = nowIso();
  const id = await insertSession(startedAt);
  activeSessionId = id;
  await insertEventRow(id, "session.start", null, startedAt);
  armIdleTimer();
  return id;
}

export async function endSession(reason: SessionEndReason): Promise<void> {
  const id = activeSessionId;
  if (!id) return;
  clearIdleTimer();
  const endedAt = nowIso();
  await insertEventRow(id, "session.end", { reason }, endedAt);
  await closeSessionRow(id, endedAt, reason);
  activeSessionId = null;
}

/** Asegura sesión activa (abre una si idle/cerrada) y refresca last_active + idle timer. */
export async function ensureSessionAndTouch(): Promise<string> {
  const id = activeSessionId ?? (await startSession());
  const at = nowIso();
  await touchSessionRow(id, at);
  armIdleTimer();
  return id;
}

export async function recordClick(): Promise<void> {
  const id = await ensureSessionAndTouch();
  await bumpClickCount(id);
}

export async function startAnalyticsLifecycle(): Promise<void> {
  if (started) return;
  started = true;
  await startSession();
}

export function stopAnalyticsLifecycle(): void {
  clearIdleTimer();
  started = false;
}

export async function flushOnAppClose(): Promise<void> {
  await endSession("app_close");
  stopAnalyticsLifecycle();
}
