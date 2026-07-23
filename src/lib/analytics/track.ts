import {
  ensureSessionAndTouch,
  recordClick,
  startAnalyticsLifecycle,
} from "./session";
import { ensureInstallId, insertEventRow } from "./store";
import type { AnalyticsEventName } from "./schema-events";

let clickCaptureOn = false;

export async function getInstallId(): Promise<string> {
  return ensureInstallId();
}

export async function track(
  name: AnalyticsEventName,
  props?: Record<string, unknown> | null,
): Promise<void> {
  try {
    await startAnalyticsLifecycle();
    const sessionId = await ensureSessionAndTouch();
    await insertEventRow(sessionId, name, props);
  } catch {
    // Analytics never blocks UX
  }
}

function resolveClickTarget(el: Element): {
  target: string;
  surface: string;
} | null {
  const tagged = el.closest<HTMLElement>("[data-analytics]");
  if (tagged) {
    const target = tagged.dataset.analytics ?? "unknown";
    const surface = tagged.dataset.analyticsSurface ?? "ui";
    return { target, surface };
  }

  const interactive = el.closest<HTMLElement>(
    "button, a, [role='button'], input[type='submit'], input[type='button']",
  );
  if (!interactive) return null;

  const aria = interactive.getAttribute("aria-label")?.trim();
  const title = interactive.getAttribute("title")?.trim();
  const tag = interactive.tagName.toLowerCase();
  const role = interactive.getAttribute("role") ?? tag;
  const label = (aria || title || role).slice(0, 80);
  return { target: label, surface: "fallback" };
}

function onDocumentClick(ev: MouseEvent): void {
  const el = ev.target;
  if (!(el instanceof Element)) return;
  const resolved = resolveClickTarget(el);
  if (!resolved) return;
  void (async () => {
    try {
      await recordClick();
      await track("ui.click", resolved);
    } catch {
      // ignore
    }
  })();
}

export function startClickCapture(): void {
  if (clickCaptureOn) return;
  clickCaptureOn = true;
  document.addEventListener("click", onDocumentClick, true);
}

export function stopClickCapture(): void {
  if (!clickCaptureOn) return;
  clickCaptureOn = false;
  document.removeEventListener("click", onDocumentClick, true);
}
