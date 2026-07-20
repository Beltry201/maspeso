import { newId } from "../ids";
import {
  archiveDebt,
  createDebt,
  createSubscription,
  deactivateSubscription,
  getDebt,
  getSubscription,
  listActiveDebts,
  listActiveSubscriptions,
  updateCashOnHand,
  updateDebt,
  updatePrimaryIncome,
  updateSubscription,
} from "../ledger";
import { formatMoney } from "../money";
import type {
  Currency,
  Debt,
  DebtKind,
  IncomeFrequency,
  Subscription,
  SubscriptionCycle,
} from "../types";

/** Acción atómica sobre el ledger (Plano A). Nunca se aplica sola: requiere confirmación. */
export type MutationAction =
  | {
      op: "update_income";
      amountMinor: number;
      frequency?: IncomeFrequency;
    }
  | {
      op: "update_cash";
      amountMinor: number | null;
      currency?: Currency | null;
    }
  | {
      op: "create_debt";
      label: string;
      balanceMinor: number;
      kind?: DebtKind;
      minPaymentMinor?: number | null;
    }
  | {
      op: "update_debt";
      id: string;
      label?: string;
      balanceMinor?: number;
      minPaymentMinor?: number | null;
    }
  | { op: "archive_debt"; id: string }
  | {
      op: "create_subscription";
      label: string;
      amountMinor: number;
      cycle?: SubscriptionCycle;
    }
  | {
      op: "update_subscription";
      id: string;
      label?: string;
      amountMinor?: number;
    }
  | { op: "deactivate_subscription"; id: string };

export type PendingChange = {
  id: string;
  summary: string;
  action: MutationAction;
  /** Si nació de una recomendación tipada. */
  recommendationId?: string;
  status: "pending" | "applied" | "dismissed";
};

export type MutationResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

const FREQ = new Set(["weekly", "biweekly", "monthly", "irregular"]);
const DEBT_KIND = new Set(["credit_card", "student", "consumer", "other"]);
const CYCLE = new Set(["weekly", "monthly", "yearly"]);
const CURRENCY = new Set(["COP", "USD", "MXN"]);

/** Resuelve deuda por UUID o por nombre (el LLM a menudo manda el label). */
export async function findDebt(ref: string): Promise<Debt | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getDebt(trimmed);
  if (byId) return byId;

  const debts = await listActiveDebts();
  const needle = trimmed.toLowerCase();
  const exact = debts.find((d) => d.label.toLowerCase() === needle);
  if (exact) return exact;
  const partial = debts.find(
    (d) =>
      d.label.toLowerCase().includes(needle) ||
      needle.includes(d.label.toLowerCase()),
  );
  return partial ?? null;
}

export async function findSubscription(
  ref: string,
): Promise<Subscription | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getSubscription(trimmed);
  if (byId) return byId;

  const subs = await listActiveSubscriptions();
  const needle = trimmed.toLowerCase();
  const exact = subs.find((s) => s.label.toLowerCase() === needle);
  if (exact) return exact;
  const partial = subs.find(
    (s) =>
      s.label.toLowerCase().includes(needle) ||
      needle.includes(s.label.toLowerCase()),
  );
  return partial ?? null;
}

/** Si el UUID falló, busca en el texto del summary (ej. "Actualizar saldo de Préstamo Ro"). */
async function findDebtInText(text?: string | null): Promise<Debt | null> {
  if (!text?.trim()) return null;
  const debts = await listActiveDebts();
  const hay = text.toLowerCase();
  // Preferir el nombre más largo que aparezca (evita matches cortos)
  const hits = debts
    .filter((d) => hay.includes(d.label.toLowerCase()))
    .sort((a, b) => b.label.length - a.label.length);
  return hits[0] ?? null;
}

async function findSubInText(text?: string | null): Promise<Subscription | null> {
  if (!text?.trim()) return null;
  const subs = await listActiveSubscriptions();
  const hay = text.toLowerCase();
  const hits = subs
    .filter((s) => hay.includes(s.label.toLowerCase()))
    .sort((a, b) => b.label.length - a.label.length);
  return hits[0] ?? null;
}

/**
 * Reescribe la acción con ids reales del ledger.
 * Evita "Deuda no encontrada" cuando el modelo inventa el UUID.
 */
export async function canonicalizeMutation(
  action: MutationAction,
  hint?: string | null,
): Promise<{ ok: true; action: MutationAction } | { ok: false; error: string }> {
  switch (action.op) {
    case "update_debt": {
      const debt =
        (await findDebt(action.id)) ??
        (action.label ? await findDebt(action.label) : null) ??
        (await findDebtInText(hint)) ??
        (await findDebtInText(action.label));
      if (!debt) {
        const names = (await listActiveDebts()).map((d) => d.label).join(", ");
        return {
          ok: false,
          error: names
            ? `Deuda no encontrada. Activas: ${names}. Usa id de listDebts o el nombre exacto.`
            : "No hay deudas activas para actualizar.",
        };
      }
      const byExactId = await getDebt(action.id);
      const renaming =
        !!action.label &&
        action.label.toLowerCase() !== debt.label.toLowerCase() &&
        !!byExactId;
      return {
        ok: true,
        action: {
          ...action,
          id: debt.id,
          label: renaming ? action.label : undefined,
        },
      };
    }
    case "archive_debt": {
      const debt =
        (await findDebt(action.id)) ?? (await findDebtInText(hint));
      if (!debt) {
        const names = (await listActiveDebts()).map((d) => d.label).join(", ");
        return {
          ok: false,
          error: names
            ? `Deuda no encontrada. Activas: ${names}.`
            : "No hay deudas activas.",
        };
      }
      return { ok: true, action: { ...action, id: debt.id } };
    }
    case "update_subscription": {
      const sub =
        (await findSubscription(action.id)) ??
        (action.label ? await findSubscription(action.label) : null) ??
        (await findSubInText(hint)) ??
        (await findSubInText(action.label));
      if (!sub) {
        const names = (await listActiveSubscriptions())
          .map((s) => s.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Suscripción no encontrada. Activas: ${names}.`
            : "No hay suscripciones activas.",
        };
      }
      const byExactId = await getSubscription(action.id);
      const renaming =
        !!action.label &&
        action.label.toLowerCase() !== sub.label.toLowerCase() &&
        !!byExactId;
      return {
        ok: true,
        action: {
          ...action,
          id: sub.id,
          label: renaming ? action.label : undefined,
        },
      };
    }
    case "deactivate_subscription": {
      const sub =
        (await findSubscription(action.id)) ?? (await findSubInText(hint));
      if (!sub) {
        const names = (await listActiveSubscriptions())
          .map((s) => s.label)
          .join(", ");
        return {
          ok: false,
          error: names
            ? `Suscripción no encontrada. Activas: ${names}.`
            : "No hay suscripciones activas.",
        };
      }
      return { ok: true, action: { ...action, id: sub.id } };
    }
    default:
      return { ok: true, action };
  }
}

export function describeMutation(action: MutationAction): string {
  switch (action.op) {
    case "update_income":
      return `Ingreso principal → ${formatMoney(action.amountMinor, "COP")}${
        action.frequency ? ` (${action.frequency})` : ""
      }`;
    case "update_cash":
      if (action.amountMinor == null) return "Borrar liquidez a mano";
      return `Liquidez → ${formatMoney(action.amountMinor, action.currency ?? "COP")}`;
    case "create_debt":
      return `Sumar deuda "${action.label}" · ${formatMoney(action.balanceMinor, "COP")}`;
    case "update_debt": {
      const bits = [
        action.balanceMinor != null
          ? `saldo ${formatMoney(action.balanceMinor, "COP")}`
          : null,
        action.minPaymentMinor != null
          ? `cuota ${formatMoney(action.minPaymentMinor, "COP")}`
          : null,
        action.label ? `nombre "${action.label}"` : null,
      ].filter(Boolean);
      return `Actualizar deuda${bits.length ? `: ${bits.join(" · ")}` : ""}`;
    }
    case "archive_debt":
      return "Quitar deuda de la foto";
    case "create_subscription":
      return `Sumar fijo "${action.label}" · ${formatMoney(action.amountMinor, "COP")}`;
    case "update_subscription":
      return "Actualizar suscripción";
    case "deactivate_subscription":
      return "Quitar suscripción de fijos";
  }
}

export async function applyMutation(
  action: MutationAction,
  hint?: string | null,
): Promise<MutationResult> {
  try {
    const resolved = await canonicalizeMutation(action, hint);
    if (!resolved.ok) return resolved;
    const act = resolved.action;

    switch (act.op) {
      case "update_income": {
        if (act.amountMinor <= 0) {
          return { ok: false, error: "Monto de ingreso inválido" };
        }
        await updatePrimaryIncome({
          amountMinor: act.amountMinor,
          frequency: act.frequency,
        });
        return {
          ok: true,
          message: `Ingreso actualizado a ${formatMoney(act.amountMinor, "COP")}.`,
        };
      }
      case "update_cash": {
        if (act.amountMinor != null && act.amountMinor < 0) {
          return { ok: false, error: "Liquidez inválida" };
        }
        await updateCashOnHand(
          act.amountMinor,
          act.amountMinor == null ? null : (act.currency ?? "COP"),
        );
        return {
          ok: true,
          message:
            act.amountMinor == null
              ? "Liquidez borrada."
              : `Liquidez actualizada a ${formatMoney(act.amountMinor, act.currency ?? "COP")}.`,
        };
      }
      case "create_debt": {
        if (!act.label.trim() || act.balanceMinor <= 0) {
          return { ok: false, error: "Deuda incompleta" };
        }
        const debt = await createDebt({
          label: act.label.trim(),
          kind: act.kind ?? "consumer",
          balanceMinor: act.balanceMinor,
          currency: "COP",
          minPaymentMinor: act.minPaymentMinor ?? null,
        });
        return {
          ok: true,
          message: `Deuda "${debt.label}" sumada (${formatMoney(debt.balanceMinor)}).`,
        };
      }
      case "update_debt": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        await updateDebt(act.id, {
          label: act.label,
          balanceMinor: act.balanceMinor,
          minPaymentMinor: act.minPaymentMinor,
        });
        const shown = act.label ?? current.label;
        const balanceNote =
          act.balanceMinor != null
            ? ` Saldo: ${formatMoney(act.balanceMinor, current.currency)}.`
            : "";
        return {
          ok: true,
          message: `"${shown}" actualizada.${balanceNote}`,
        };
      }
      case "archive_debt": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        await archiveDebt(act.id);
        return {
          ok: true,
          message: `"${current.label}" ya no cuenta en tu foto.`,
        };
      }
      case "create_subscription": {
        if (!act.label.trim() || act.amountMinor <= 0) {
          return { ok: false, error: "Suscripción incompleta" };
        }
        const sub = await createSubscription({
          label: act.label.trim(),
          amountMinor: act.amountMinor,
          currency: "COP",
          cycle: act.cycle ?? "monthly",
        });
        return {
          ok: true,
          message: `"${sub.label}" sumada a tus fijos.`,
        };
      }
      case "update_subscription": {
        const current = await getSubscription(act.id);
        if (!current) return { ok: false, error: "Suscripción no encontrada" };
        await updateSubscription(act.id, {
          label: act.label,
          amountMinor: act.amountMinor,
        });
        return {
          ok: true,
          message: `"${act.label ?? current.label}" actualizada.`,
        };
      }
      case "deactivate_subscription": {
        const current = await getSubscription(act.id);
        if (!current) return { ok: false, error: "Suscripción no encontrada" };
        await deactivateSubscription(act.id);
        return {
          ok: true,
          message: `"${current.label}" ya no cuenta en tus fijos.`,
        };
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "No pude aplicar el cambio",
    };
  }
}

/** Extrae mutación de payload de recomendación si viene tipada. */
export function mutationFromPayload(payload: unknown): MutationAction | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const raw = p.mutation ?? p.action;
  if (!raw || typeof raw !== "object") return null;
  return parseMutationAction(raw as Record<string, unknown>);
}

export function parseMutationAction(
  raw: Record<string, unknown>,
): MutationAction | null {
  const op = raw.op;
  if (typeof op !== "string") return null;

  const num = (v: unknown): number | null => {
    if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
    if (typeof v === "string" && v.trim()) {
      const n = Number(v.replace(/\./g, "").replace(",", "."));
      if (Number.isFinite(n)) return Math.round(n);
    }
    return null;
  };

  switch (op) {
    case "update_income": {
      const amountMinor = num(raw.amountMinor);
      if (amountMinor == null || amountMinor <= 0) return null;
      const frequency =
        typeof raw.frequency === "string" && FREQ.has(raw.frequency)
          ? (raw.frequency as IncomeFrequency)
          : undefined;
      return { op, amountMinor, frequency };
    }
    case "update_cash": {
      if (raw.amountMinor === null) {
        return { op, amountMinor: null, currency: null };
      }
      const amountMinor = num(raw.amountMinor);
      if (amountMinor == null || amountMinor < 0) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : "COP";
      return { op, amountMinor, currency };
    }
    case "create_debt": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const balanceMinor = num(raw.balanceMinor);
      if (!label || balanceMinor == null || balanceMinor <= 0) return null;
      const kind =
        typeof raw.kind === "string" && DEBT_KIND.has(raw.kind)
          ? (raw.kind as DebtKind)
          : "consumer";
      const minPaymentMinor =
        raw.minPaymentMinor === null || raw.minPaymentMinor === undefined
          ? null
          : num(raw.minPaymentMinor);
      return {
        op,
        label,
        balanceMinor,
        kind,
        minPaymentMinor:
          minPaymentMinor != null && minPaymentMinor > 0
            ? minPaymentMinor
            : null,
      };
    }
    case "update_debt": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      // id o label sirven como referencia (el modelo a menudo manda el nombre)
      const ref = id || label;
      if (!ref) return null;
      return {
        op,
        id: ref,
        label,
        balanceMinor: num(raw.balanceMinor) ?? undefined,
        minPaymentMinor:
          raw.minPaymentMinor === null
            ? null
            : (num(raw.minPaymentMinor) ?? undefined),
      };
    }
    case "archive_debt": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      return ref ? { op, id: ref } : null;
    }
    case "create_subscription": {
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const amountMinor = num(raw.amountMinor);
      if (!label || amountMinor == null || amountMinor <= 0) return null;
      const cycle =
        typeof raw.cycle === "string" && CYCLE.has(raw.cycle)
          ? (raw.cycle as SubscriptionCycle)
          : "monthly";
      return { op, label, amountMinor, cycle };
    }
    case "update_subscription": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      if (!ref) return null;
      return {
        op,
        id: ref,
        label,
        amountMinor: num(raw.amountMinor) ?? undefined,
      };
    }
    case "deactivate_subscription": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      return ref ? { op, id: ref } : null;
    }
    default:
      return null;
  }
}

export function makePendingChange(input: {
  summary: string;
  action: MutationAction;
  recommendationId?: string;
}): PendingChange {
  return {
    id: newId(),
    summary: input.summary.trim(),
    action: input.action,
    recommendationId: input.recommendationId,
    status: "pending",
  };
}
