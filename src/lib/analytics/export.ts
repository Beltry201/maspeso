import { BaseDirectory, writeTextFile } from "@tauri-apps/plugin-fs";
import { getAppVersion } from "@/lib/app-version";
import {
  ensureExportsDir,
  EXPORTS_REL_DIR,
  getExportsDirAbsolute,
} from "./export-path";
import { ensureInstallId, listAllSessions, listEventsForSessions } from "./store";

type ExportEvent = {
  ts: string;
  name: string;
  props: Record<string, unknown>;
};

type ExportSession = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  clickCount: number;
  endReason: string | null;
  events: ExportEvent[];
};

export type AnalyticsExport = {
  schemaVersion: 1;
  installId: string;
  exportedAt: string;
  appVersion: string;
  timezone: string;
  summary: {
    sessions: number;
    totalActiveMs: number;
    totalClicks: number;
    featuresInOrder: string[];
    featureCounts: Record<string, number>;
  };
  sessions: ExportSession[];
};

function parseProps(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return v as Record<string, unknown>;
    }
  } catch {
    // ignore
  }
  return {};
}

function durationMs(startedAt: string, endedAt: string | null): number | null {
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return null;
  const end = endedAt ? Date.parse(endedAt) : Date.now();
  if (Number.isNaN(end)) return null;
  return Math.max(0, end - start);
}

function isFeatureEvent(name: string): boolean {
  return (
    name.startsWith("feature.") ||
    name.startsWith("agent.") ||
    name.startsWith("nav.") ||
    name.startsWith("overlay.")
  );
}

export async function buildAnalyticsExport(): Promise<AnalyticsExport> {
  const [installId, appVersion] = await Promise.all([
    ensureInstallId(),
    getAppVersion(),
  ]);
  const sessions = await listAllSessions();
  const events = await listEventsForSessions(sessions.map((s) => s.id));

  const bySession = new Map<string, ExportEvent[]>();
  for (const e of events) {
    const list = bySession.get(e.session_id) ?? [];
    list.push({
      ts: e.ts,
      name: e.name,
      props: parseProps(e.props_json),
    });
    bySession.set(e.session_id, list);
  }

  const exportSessions: ExportSession[] = sessions.map((s) => ({
    id: s.id,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    durationMs: durationMs(s.started_at, s.ended_at),
    clickCount: s.click_count,
    endReason: s.end_reason,
    events: bySession.get(s.id) ?? [],
  }));

  const featuresInOrder: string[] = [];
  const featureCounts: Record<string, number> = {};
  let totalActiveMs = 0;
  let totalClicks = 0;

  for (const s of exportSessions) {
    totalClicks += s.clickCount;
    if (s.durationMs != null) totalActiveMs += s.durationMs;
    for (const e of s.events) {
      if (!isFeatureEvent(e.name)) continue;
      featuresInOrder.push(e.name);
      featureCounts[e.name] = (featureCounts[e.name] ?? 0) + 1;
    }
  }

  return {
    schemaVersion: 1,
    installId,
    exportedAt: new Date().toISOString(),
    appVersion,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    summary: {
      sessions: exportSessions.length,
      totalActiveMs,
      totalClicks,
      featuresInOrder,
      featureCounts,
    },
    sessions: exportSessions,
  };
}

export async function exportAnalyticsSnapshot(): Promise<{
  fileName: string;
  absoluteDir: string;
  installIdShort: string;
}> {
  const payload = await buildAnalyticsExport();
  await ensureExportsDir();
  const short = payload.installId.slice(0, 8);
  const stamp = payload.exportedAt.replace(/[:.]/g, "-");
  const fileName = `maspeso-analytics-${short}-${stamp}.json`;
  const rel = `${EXPORTS_REL_DIR}/${fileName}`;
  await writeTextFile(rel, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppData,
  });
  const absoluteDir = await getExportsDirAbsolute();
  return { fileName, absoluteDir, installIdShort: short };
}
