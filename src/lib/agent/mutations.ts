import { newId } from "../ids";
import {
  addContribution,
  archiveDebt,
  createDebt,
  createGoal,
  createSubscription,
  deactivateSubscription,
  getDebt,
  getGoal,
  getSubscription,
  listActiveDebts,
  listActiveSubscriptions,
  listGoals,
  setGoalPlan,
  setGoalStatus,
  updateCashOnHand,
  updateDebt,
  updateGoal,
  updatePrimaryIncome,
  updateSubscription,
} from "../ledger";
import { formatMoney } from "../money";
import type {
  Currency,
  Debt,
  DebtKind,
  Goal,
  GoalStatus,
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
      currency?: Currency;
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
      currency?: Currency;
    }
  | {
      op: "update_debt";
      id: string;
      label?: string;
      balanceMinor?: number;
      minPaymentMinor?: number | null;
      currency?: Currency;
    }
  | { op: "archive_debt"; id: string }
  | {
      op: "create_subscription";
      label: string;
      amountMinor: number;
      cycle?: SubscriptionCycle;
      currency?: Currency;
    }
  | {
      op: "update_subscription";
      id: string;
      label?: string;
      amountMinor?: number;
      currency?: Currency;
      cycle?: SubscriptionCycle;
    }
  | { op: "deactivate_subscription"; id: string }
  | {
      op: "create_goal";
      title: string;
      targetAmountMinor: number;
      currency?: Currency;
      /** ISO YYYY-MM-DD */
      deadline?: string | null;
    }
  | {
      op: "update_goal";
      id: string;
      title?: string;
      targetAmountMinor?: number;
      deadline?: string | null;
      currency?: Currency;
    }
  | { op: "set_goal_plan"; id: string; planMonthlyMinor: number | null }
  | { op: "add_contribution"; id: string; amountMinor: number; note?: string }
  | { op: "set_goal_status"; id: string; status: GoalStatus };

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
const GOAL_STATUS = new Set(["active", "paused", "completed"]);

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

/** Resuelve meta por UUID o por título (exacto → parcial). */
export async function findGoal(ref: string): Promise<Goal | null> {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const byId = await getGoal(trimmed);
  if (byId) return byId;

  const goals = await listGoals();
  const needle = trimmed.toLowerCase();
  const exact = goals.find((g) => g.title.toLowerCase() === needle);
  if (exact) return exact;
  const partial = goals.find(
    (g) =>
      g.title.toLowerCase().includes(needle) ||
      needle.includes(g.title.toLowerCase()),
  );
  return partial ?? null;
}

async function findGoalInText(text?: string | null): Promise<Goal | null> {
  if (!text?.trim()) return null;
  const goals = await listGoals();
  const hay = text.toLowerCase();
  const hits = goals
    .filter((g) => hay.includes(g.title.toLowerCase()))
    .sort((a, b) => b.title.length - a.title.length);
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
    case "update_goal": {
      // No resolver por hint del chat: eso convertía "nueva meta" en update de la vieja.
      const byId = await getGoal(action.id);
      const byTitle = action.title ? await findGoal(action.title) : null;
      const goal = byId ?? (await findGoal(action.id)) ?? byTitle;
      if (!goal) {
        const names = (await listGoals()).map((g) => g.title).join(", ");
        return {
          ok: false,
          error: names
            ? `Meta no encontrada. Activas: ${names}. Para una meta NUEVA usa op create_goal (no update_goal).`
            : "No hay metas. Usa create_goal para la primera.",
        };
      }
      const renaming =
        !!action.title &&
        action.title.toLowerCase() !== goal.title.toLowerCase() &&
        !!byId;
      return {
        ok: true,
        action: {
          ...action,
          id: goal.id,
          title: renaming ? action.title : undefined,
        },
      };
    }
    case "set_goal_plan":
    case "add_contribution":
    case "set_goal_status": {
      const goal =
        (await findGoal(action.id)) ?? (await findGoalInText(hint));
      if (!goal) {
        const names = (await listGoals()).map((g) => g.title).join(", ");
        return {
          ok: false,
          error: names
            ? `Meta no encontrada. Existen: ${names}. Usa id de listGoals o el título exacto.`
            : "No hay metas creadas todavía.",
        };
      }
      return { ok: true, action: { ...action, id: goal.id } };
    }
    default:
      return { ok: true, action };
  }
}

export function describeMutation(action: MutationAction): string {
  switch (action.op) {
    case "update_income": {
      const ccy = action.currency ?? "COP";
      return `Ingreso principal → ${formatMoney(action.amountMinor, ccy)}${
        action.frequency ? ` (${action.frequency})` : ""
      }`;
    }
    case "update_cash":
      if (action.amountMinor == null) return "Borrar liquidez a mano";
      return `Liquidez → ${formatMoney(action.amountMinor, action.currency ?? "COP")}`;
    case "create_debt": {
      const ccy = action.currency ?? "COP";
      return `Sumar deuda "${action.label}" · ${formatMoney(action.balanceMinor, ccy)}`;
    }
    case "update_debt": {
      const ccy = action.currency ?? "COP";
      const bits = [
        action.balanceMinor != null
          ? `saldo ${formatMoney(action.balanceMinor, ccy)}`
          : null,
        action.minPaymentMinor != null
          ? `cuota ${formatMoney(action.minPaymentMinor, ccy)}`
          : null,
        action.currency ? action.currency : null,
        action.label ? `nombre "${action.label}"` : null,
      ].filter(Boolean);
      return `Actualizar deuda${bits.length ? `: ${bits.join(" · ")}` : ""}`;
    }
    case "archive_debt":
      return "Quitar deuda de la foto";
    case "create_subscription": {
      const ccy = action.currency ?? "COP";
      return `Sumar fijo "${action.label}" · ${formatMoney(action.amountMinor, ccy)}`;
    }
    case "update_subscription":
      return "Actualizar suscripción";
    case "deactivate_subscription":
      return "Quitar suscripción de fijos";
    case "create_goal":
      return `Crear meta "${action.title}" · ${formatMoney(action.targetAmountMinor, action.currency ?? "COP")}${
        action.deadline ? ` · para ${action.deadline}` : ""
      }`;
    case "update_goal": {
      const ccy = action.currency ?? "COP";
      const bits = [
        action.targetAmountMinor != null
          ? `target ${formatMoney(action.targetAmountMinor, ccy)}`
          : null,
        action.deadline !== undefined
          ? action.deadline
            ? `fecha ${action.deadline}`
            : "sin fecha"
          : null,
        action.currency ? action.currency : null,
        action.title ? `nombre "${action.title}"` : null,
      ].filter(Boolean);
      return `Actualizar meta${bits.length ? `: ${bits.join(" · ")}` : ""}`;
    }
    case "set_goal_plan":
      return action.planMonthlyMinor == null
        ? "Quitar plan de aportes"
        : `Plan: ahorrar ${formatMoney(action.planMonthlyMinor, "COP")}/mes`;
    case "add_contribution":
      return `Aportar ${formatMoney(action.amountMinor, "COP")} a la meta`;
    case "set_goal_status": {
      const label =
        action.status === "paused"
          ? "Pausar meta"
          : action.status === "completed"
            ? "Marcar meta cumplida"
            : "Reactivar meta";
      return label;
    }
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
        const ccy = act.currency ?? "COP";
        await updatePrimaryIncome({
          amountMinor: act.amountMinor,
          frequency: act.frequency,
          currency: act.currency,
        });
        return {
          ok: true,
          message: `Ingreso actualizado a ${formatMoney(act.amountMinor, ccy)}.`,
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
          currency: act.currency ?? "COP",
          minPaymentMinor: act.minPaymentMinor ?? null,
        });
        return {
          ok: true,
          message: `Deuda "${debt.label}" sumada (${formatMoney(debt.balanceMinor, debt.currency)}).`,
        };
      }
      case "update_debt": {
        const current = await getDebt(act.id);
        if (!current) return { ok: false, error: "Deuda no encontrada" };
        await updateDebt(act.id, {
          label: act.label,
          balanceMinor: act.balanceMinor,
          minPaymentMinor: act.minPaymentMinor,
          currency: act.currency,
        });
        const shown = act.label ?? current.label;
        const ccy = act.currency ?? current.currency;
        const balanceNote =
          act.balanceMinor != null
            ? ` Saldo: ${formatMoney(act.balanceMinor, ccy)}.`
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
          currency: act.currency ?? "COP",
          cycle: act.cycle ?? "monthly",
        });
        return {
          ok: true,
          message: `"${sub.label}" sumada a tus fijos (${formatMoney(sub.amountMinor, sub.currency)}).`,
        };
      }
      case "update_subscription": {
        const current = await getSubscription(act.id);
        if (!current) return { ok: false, error: "Suscripción no encontrada" };
        await updateSubscription(act.id, {
          label: act.label,
          amountMinor: act.amountMinor,
          currency: act.currency,
          cycle: act.cycle,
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
      case "create_goal": {
        if (!act.title.trim() || act.targetAmountMinor <= 0) {
          return { ok: false, error: "Meta incompleta" };
        }
        const goal = await createGoal({
          title: act.title.trim(),
          targetAmountMinor: act.targetAmountMinor,
          currency: act.currency ?? "COP",
          deadline: act.deadline ?? null,
        });
        return {
          ok: true,
          message: `Meta "${goal.title}" creada (${formatMoney(goal.targetAmountMinor, goal.currency)}${
            goal.deadline ? `, para ${goal.deadline}` : ""
          }).`,
        };
      }
      case "update_goal": {
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await updateGoal(act.id, {
          title: act.title,
          targetAmountMinor: act.targetAmountMinor,
          deadline: act.deadline,
          currency: act.currency,
        });
        return {
          ok: true,
          message: `Meta "${act.title ?? current.title}" actualizada.`,
        };
      }
      case "set_goal_plan": {
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await setGoalPlan(act.id, act.planMonthlyMinor);
        return {
          ok: true,
          message:
            act.planMonthlyMinor == null
              ? `Plan de "${current.title}" borrado.`
              : `Plan listo: ${formatMoney(act.planMonthlyMinor, "COP")}/mes hacia "${current.title}".`,
        };
      }
      case "add_contribution": {
        if (act.amountMinor <= 0) {
          return { ok: false, error: "Monto de aporte inválido" };
        }
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await addContribution({
          goalId: act.id,
          amountMinor: act.amountMinor,
          note: act.note ?? null,
        });
        const after = await getGoal(act.id);
        const done = after?.status === "completed";
        return {
          ok: true,
          message: done
            ? `Aporte registrado. ¡"${current.title}" cumplida!`
            : `Aporte de ${formatMoney(act.amountMinor, current.currency)} a "${current.title}" registrado.`,
        };
      }
      case "set_goal_status": {
        const current = await getGoal(act.id);
        if (!current) return { ok: false, error: "Meta no encontrada" };
        await setGoalStatus(act.id, act.status);
        const verb =
          act.status === "paused"
            ? "pausada"
            : act.status === "completed"
              ? "marcada como cumplida"
              : "reactivada";
        return { ok: true, message: `Meta "${current.title}" ${verb}.` };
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
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return { op, amountMinor, frequency, currency };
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
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return {
        op,
        label,
        balanceMinor,
        kind,
        currency,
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
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return {
        op,
        id: ref,
        label,
        balanceMinor: num(raw.balanceMinor) ?? undefined,
        minPaymentMinor:
          raw.minPaymentMinor === null
            ? null
            : (num(raw.minPaymentMinor) ?? undefined),
        currency,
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
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return { op, label, amountMinor, cycle, currency };
    }
    case "update_subscription": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      const cycle =
        typeof raw.cycle === "string" && CYCLE.has(raw.cycle)
          ? (raw.cycle as SubscriptionCycle)
          : undefined;
      return {
        op,
        id: ref,
        label,
        amountMinor: num(raw.amountMinor) ?? undefined,
        currency,
        cycle,
      };
    }
    case "deactivate_subscription": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const label =
        typeof raw.label === "string" ? raw.label.trim() : undefined;
      const ref = id || label;
      return ref ? { op, id: ref } : null;
    }
    case "create_goal": {
      const title = typeof raw.title === "string" ? raw.title.trim() : "";
      const targetAmountMinor = num(raw.targetAmountMinor);
      if (!title || targetAmountMinor == null || targetAmountMinor <= 0) {
        return null;
      }
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : "COP";
      return {
        op,
        title,
        targetAmountMinor,
        currency,
        deadline: parseDeadline(raw.deadline),
      };
    }
    case "update_goal": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const title =
        typeof raw.title === "string" ? raw.title.trim() : undefined;
      const ref = id || title;
      if (!ref) return null;
      const currency =
        typeof raw.currency === "string" && CURRENCY.has(raw.currency)
          ? (raw.currency as Currency)
          : undefined;
      return {
        op,
        id: ref,
        title,
        targetAmountMinor: num(raw.targetAmountMinor) ?? undefined,
        deadline:
          raw.deadline === undefined ? undefined : parseDeadline(raw.deadline),
        currency,
      };
    }
    case "set_goal_plan": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const titleRef =
        typeof raw.title === "string" ? raw.title.trim() : "";
      const ref = id || titleRef;
      if (!ref) return null;
      if (raw.planMonthlyMinor === null) {
        return { op, id: ref, planMonthlyMinor: null };
      }
      const planMonthlyMinor = num(raw.planMonthlyMinor);
      if (planMonthlyMinor == null || planMonthlyMinor <= 0) return null;
      return { op, id: ref, planMonthlyMinor };
    }
    case "add_contribution": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const titleRef =
        typeof raw.title === "string" ? raw.title.trim() : "";
      const ref = id || titleRef;
      const amountMinor = num(raw.amountMinor);
      if (!ref || amountMinor == null || amountMinor <= 0) return null;
      const note =
        typeof raw.note === "string" && raw.note.trim()
          ? raw.note.trim()
          : undefined;
      return { op, id: ref, amountMinor, note };
    }
    case "set_goal_status": {
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      const titleRef =
        typeof raw.title === "string" ? raw.title.trim() : "";
      const ref = id || titleRef;
      const status =
        typeof raw.status === "string" && GOAL_STATUS.has(raw.status)
          ? (raw.status as GoalStatus)
          : null;
      if (!ref || !status) return null;
      return { op, id: ref, status };
    }
    default:
      return null;
  }
}

/** Acepta YYYY-MM-DD; cualquier otra cosa → null (sin fecha). */
function parseDeadline(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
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
