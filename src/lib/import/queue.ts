import { newId } from "../ids";
import { errorMessage, logError } from "../diagnostics";
import type { Currency, ImportBrief, ImportSourceKind } from "../types";
import {
  confirmedMonthsFor,
  currencyForInstrument,
  hashFile,
  isFileAlreadyImported,
} from "./accounts";
import { analyzeImportSource } from "./analyze";
import { parseImportFile } from "./parse-file";

export type ImportJobStatus =
  | "pending"
  | "analyzing"
  | "ready"
  | "duplicate"
  | "error"
  | "confirmed";

export type ImportJob = {
  id: string;
  file: File;
  fileName: string;
  status: ImportJobStatus;
  sourceKind: ImportSourceKind;
  fileHash: string | null;
  brief: ImportBrief | null;
  error: string | null;
};

export function makeJobs(files: File[]): ImportJob[] {
  return files.map((file) => ({
    id: newId(),
    file,
    fileName: file.name,
    status: "pending" as const,
    sourceKind: "other" as const,
    fileHash: null,
    brief: null,
    error: null,
  }));
}

/**
 * Procesa jobs en serie (concurrencia 1: no satura la API del modelo).
 * Reporta cada transición vía onUpdate. No escribe el ledger.
 */
export async function runImportQueue(input: {
  jobs: ImportJob[];
  instrumentId: string;
  /** Si no viene, se resuelve desde bank_account del instrumento. */
  accountCurrency?: Currency;
  onUpdate: (job: ImportJob) => void;
  isCancelled: () => boolean;
}): Promise<void> {
  const alreadyConfirmed = await confirmedMonthsFor(input.instrumentId);
  const accountCurrency =
    input.accountCurrency ??
    (await currencyForInstrument(input.instrumentId));
  // Meses que van quedando "listos" en esta corrida (dedupe intra-batch)
  const takenMonths = new Set(alreadyConfirmed);

  for (const job of input.jobs) {
    if (input.isCancelled()) return;
    if (job.status !== "pending") continue;

    const update = (patch: Partial<ImportJob>) => {
      Object.assign(job, patch);
      input.onUpdate({ ...job });
    };

    update({ status: "analyzing" });
    try {
      const fileHash = await hashFile(job.file);
      if (await isFileAlreadyImported(fileHash)) {
        update({
          status: "duplicate",
          fileHash,
          error: "Este archivo exacto ya fue importado.",
        });
        continue;
      }

      const parsed = await parseImportFile(job.file);
      const brief = await analyzeImportSource(parsed, { accountCurrency });

      if (brief.entries.length === 0) {
        update({
          status: "error",
          fileHash,
          sourceKind: parsed.kind,
          error:
            "No encontré movimientos en este archivo. Si es un PDF escaneado borroso, prueba con el Excel del banco.",
        });
        continue;
      }

      if (takenMonths.has(brief.periodMonth)) {
        update({
          status: "duplicate",
          fileHash,
          brief,
          sourceKind: parsed.kind,
          error: `El mes ${brief.periodMonth} ya está cubierto para este instrumento.`,
        });
        continue;
      }
      takenMonths.add(brief.periodMonth);

      update({
        status: "ready",
        fileHash,
        brief,
        sourceKind: parsed.kind,
        error: null,
      });
    } catch (err) {
      logError("import", errorMessage(err), {
        kind: "analyze",
        fileName: job.fileName,
      });
      update({
        status: "error",
        error:
          err instanceof Error
            ? err.message
            : "No pude leer este archivo.",
      });
    }
  }
}

export type MergedSubscription = {
  key: string;
  label: string;
  amountMinor: number;
  monthsSeen: number;
  alreadyTracked: boolean;
};

/** Une suscripciones detectadas en todos los briefs listos (Netflix x12 → 1 propuesta). */
export function mergeDetectedSubscriptions(
  jobs: ImportJob[],
): MergedSubscription[] {
  const map = new Map<string, MergedSubscription>();
  for (const job of jobs) {
    if (job.status !== "ready" || !job.brief) continue;
    for (const s of job.brief.subscriptionsDetected) {
      const key = s.merchantKey ?? s.label.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.monthsSeen += 1;
        // Precio más reciente gana (jobs suelen venir en orden cronológico)
        prev.amountMinor = s.amountMinor;
        prev.alreadyTracked = prev.alreadyTracked || s.alreadyTracked;
      } else {
        map.set(key, {
          key,
          label: s.label,
          amountMinor: s.amountMinor,
          monthsSeen: 1,
          alreadyTracked: s.alreadyTracked,
        });
      }
    }
  }
  return [...map.values()].sort((a, b) => b.monthsSeen - a.monthsSeen);
}
