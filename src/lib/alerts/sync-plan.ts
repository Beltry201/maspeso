/**
 * Compara las alertas que deberían existir con las activas y decide el mínimo
 * de escrituras. Puro: sin base de datos, testeable.
 */
import type { Alert, AlertKind, AlertPayload, AlertPriority } from "./types";

export type UpsertAlertInput = {
  kind: AlertKind;
  priority?: AlertPriority;
  title: string;
  body: string;
  payload: AlertPayload;
  dedupeKey: string;
  firesAt: string;
  expiresAt?: string | null;
  /** Si ya está activa conserva su `firesAt` (alertas que nacen "ahora"). */
  keepFiresAt?: boolean;
};

export type AlertSyncPlan = {
  insert: UpsertAlertInput[];
  update: { id: string; input: UpsertAlertInput }[];
  expireIds: string[];
};

export function alertMatchesInput(
  alert: Alert,
  input: UpsertAlertInput,
): boolean {
  return (
    alert.title === input.title &&
    alert.body === input.body &&
    alert.priority === (input.priority ?? "normal") &&
    alert.expiresAt === (input.expiresAt ?? null) &&
    (input.keepFiresAt || alert.firesAt === input.firesAt) &&
    JSON.stringify(alert.payload) === JSON.stringify(input.payload)
  );
}

/**
 * @param active alertas activas de cualquier tipo
 * @param handledKeys claves que el usuario ya atendió o descartó: no reviven
 * @param managedKinds tipos que se recalculan completos; lo que sobra expira
 */
export function planAlertSync(opts: {
  active: Alert[];
  handledKeys: ReadonlySet<string>;
  desired: UpsertAlertInput[];
  managedKinds: readonly AlertKind[];
}): AlertSyncPlan {
  const activeByKey = new Map(opts.active.map((a) => [a.dedupeKey, a]));
  const desiredKeys = new Set<string>();
  const plan: AlertSyncPlan = { insert: [], update: [], expireIds: [] };

  for (const input of opts.desired) {
    if (desiredKeys.has(input.dedupeKey)) continue;
    desiredKeys.add(input.dedupeKey);

    const existing = activeByKey.get(input.dedupeKey);
    if (existing) {
      if (!alertMatchesInput(existing, input)) {
        plan.update.push({
          id: existing.id,
          input: input.keepFiresAt
            ? { ...input, firesAt: existing.firesAt }
            : input,
        });
      }
    } else if (!opts.handledKeys.has(input.dedupeKey)) {
      plan.insert.push(input);
    }
  }

  for (const alert of opts.active) {
    if (
      opts.managedKinds.includes(alert.kind) &&
      !desiredKeys.has(alert.dedupeKey)
    ) {
      plan.expireIds.push(alert.id);
    }
  }

  return plan;
}
