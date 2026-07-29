import { BaseDirectory, writeTextFile } from "@tauri-apps/plugin-fs";
import { buildAnalyticsExport, type AnalyticsExport } from "@/lib/analytics/export";
import { getAppVersion } from "@/lib/app-version";
import { isMacPlatform } from "@/lib/shortcuts";
import {
  ensureExportsDir,
  EXPORTS_REL_DIR,
  getExportsDirAbsolute,
} from "./export-path";
import { getLogEntries } from "./logger";
import type { LogEntry } from "./types";

export type DiagnosticPlatform = {
  os: "macos" | "windows" | "unknown";
  arch: string;
  userAgent: string;
};

export type DiagnosticExport = {
  schemaVersion: 1;
  kind: "maspeso-diagnostic";
  exportedAt: string;
  installId: string;
  appVersion: string;
  platform: DiagnosticPlatform;
  timezone: string;
  logs: LogEntry[];
  analytics: AnalyticsExport;
};

function detectOs(): DiagnosticPlatform["os"] {
  if (typeof navigator === "undefined") return "unknown";
  if (isMacPlatform()) return "macos";
  if (/win/i.test(navigator.platform || navigator.userAgent)) return "windows";
  return "unknown";
}

function detectArch(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/aarch64|arm64/i.test(ua)) return "arm64";
  if (/x86_64|Win64|WOW64|amd64/i.test(ua)) return "x64";
  if (/i[36]86/i.test(ua)) return "x86";
  return "unknown";
}

export async function buildDiagnosticExport(): Promise<DiagnosticExport> {
  const [analytics, appVersion] = await Promise.all([
    buildAnalyticsExport(),
    getAppVersion(),
  ]);

  return {
    schemaVersion: 1,
    kind: "maspeso-diagnostic",
    exportedAt: new Date().toISOString(),
    installId: analytics.installId,
    appVersion,
    platform: {
      os: detectOs(),
      arch: detectArch(),
      userAgent:
        typeof navigator !== "undefined" ? navigator.userAgent : "",
    },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    logs: getLogEntries(),
    analytics,
  };
}

export async function exportDiagnosticPack(): Promise<{
  fileName: string;
  absoluteDir: string;
  installIdShort: string;
}> {
  const payload = await buildDiagnosticExport();
  await ensureExportsDir();
  const short = payload.installId.slice(0, 8);
  const stamp = payload.exportedAt.replace(/[:.]/g, "-");
  const fileName = `maspeso-diagnostico-${short}-${stamp}.json`;
  const rel = `${EXPORTS_REL_DIR}/${fileName}`;
  await writeTextFile(rel, JSON.stringify(payload, null, 2), {
    baseDir: BaseDirectory.AppData,
  });
  const absoluteDir = await getExportsDirAbsolute();
  return { fileName, absoluteDir, installIdShort: short };
}
