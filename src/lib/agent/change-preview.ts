import {
  getDebt,
  getGoal,
  getIncome,
  getSubscription,
  listActiveIncome,
  loadProfile,
} from "../ledger";
import { listBankAccounts } from "../import/accounts";
import { INCOME_FREQ_LABEL } from "../income-labels";
import { formatMoney } from "../money";
import type {
  BankAccountWithInstruments,
  Currency,
  Instrument,
  SubscriptionCycle,
} from "../types";
import { canonicalizeMutation, type MutationAction } from "./mutations";

export type PreviewTone = "positive" | "negative" | "neutral";

export type PreviewField = {
  label: string;
  /** null = no hay valor previo (creación / dato desconocido). */
  before: string | null;
  after: string;
  delta?: { text: string; tone: PreviewTone } | null;
};

export type ChangePreview = {
  kind:
    | "account"
    | "debt"
    | "income"
    | "subscription"
    | "goal"
    | "cash"
    | "movement";
  /** Nombre de la entidad afectada: "OnTop · Débito", "Tarjeta Nu"… */
  entity: string;
  /** Verbo corto: "Actualizar saldo", "Nueva deuda"… */
  title: string;
  badge: "nuevo" | "quitar" | null;
  fields: PreviewField[];
};

const CYCLE_LABEL: Record<SubscriptionCycle, string> = {
  weekly: "Semanal",
  monthly: "Mensual",
  yearly: "Anual",
};

const STRATEGY_LABEL = {
  minimum: "Paga la mínima",
  full: "La deja en 0",
  agent: "El agente sugiere el pago",
} as const;

/**
 * Delta de dinero entre antes y después. `goodWhen` define qué dirección se
 * pinta positiva: una deuda que baja es buena; un saldo que baja, no.
 */
function moneyDelta(
  beforeMinor: number | null | undefined,
  afterMinor: number,
  ccy: Currency,
  goodWhen: "up" | "down" | "none",
): PreviewField["delta"] {
  if (beforeMinor == null || beforeMinor === afterMinor) return null;
  const diff = afterMinor - beforeMinor;
  const dir = diff > 0 ? "up" : "down";
  const tone: PreviewTone =
    goodWhen === "none" ? "neutral" : dir === goodWhen ? "positive" : "negative";
  return {
    text: `${diff > 0 ? "▲" : "▼"} ${formatMoney(Math.abs(diff), ccy)}`,
    tone,
  };
}

/** Descarta filas sin cambio real (antes conocido e igual al después). */
function pruned(fields: (PreviewField | null)[]): PreviewField[] {
  return fields.filter(
    (f): f is PreviewField => f != null && (f.before === null || f.before !== f.after),
  );
}

type InstrumentHit = {
  account: BankAccountWithInstruments;
  instrument: Instrument;
};

async function instrumentById(id: string): Promise<InstrumentHit | null> {
  const accounts = await listBankAccounts();
  for (const account of accounts) {
    const instrument = account.instruments.find((i) => i.id === id);
    if (instrument) return { account, instrument };
  }
  return null;
}

/**
 * Antes/después visual de una mutación pendiente. null = sin preview
 * (la tarjeta cae al summary de texto).
 */
export async function previewMutation(
  action: MutationAction,
  hint?: string | null,
): Promise<ChangePreview | null> {
  const canon = await canonicalizeMutation(action, hint);
  if (!canon.ok) return null;
  const act = canon.action;

  switch (act.op) {
    case "set_instrument_balance": {
      const hit = await instrumentById(act.id);
      if (!hit) return null;
      const { account, instrument } = hit;
      const isCredit = instrument.kind === "credit";
      const ccy = account.currency;
      const fields = pruned([
        act.balanceMinor !== undefined
          ? {
              label: isCredit ? "Deuda" : "Saldo",
              before:
                instrument.balanceMinor != null
                  ? formatMoney(instrument.balanceMinor, ccy)
                  : null,
              after:
                act.balanceMinor != null
                  ? formatMoney(act.balanceMinor, ccy)
                  : "Sin dato",
              delta:
                act.balanceMinor != null
                  ? moneyDelta(
                      instrument.balanceMinor,
                      act.balanceMinor,
                      ccy,
                      isCredit ? "down" : "up",
                    )
                  : null,
            }
          : null,
        act.paymentDueDay !== undefined
          ? {
              label: "Pago",
              before:
                instrument.paymentDueDay != null
                  ? `Día ${instrument.paymentDueDay}`
                  : null,
              after:
                act.paymentDueDay != null ? `Día ${act.paymentDueDay}` : "—",
            }
          : null,
        act.statementCloseDay !== undefined
          ? {
              label: "Corte",
              before:
                instrument.statementCloseDay != null
                  ? `Día ${instrument.statementCloseDay}`
                  : null,
              after:
                act.statementCloseDay != null
                  ? `Día ${act.statementCloseDay}`
                  : "—",
            }
          : null,
        act.productLabel !== undefined
          ? {
              label: "Producto",
              before: instrument.productLabel,
              after: act.productLabel ?? "—",
            }
          : null,
        act.paymentStrategy !== undefined
          ? {
              label: "Estrategia",
              before: instrument.paymentStrategy
                ? STRATEGY_LABEL[instrument.paymentStrategy]
                : null,
              after: act.paymentStrategy
                ? STRATEGY_LABEL[act.paymentStrategy]
                : "—",
            }
          : null,
      ]);
      if (fields.length === 0) return null;
      return {
        kind: "account",
        entity: `${account.institution} · ${instrument.label}`,
        title: isCredit ? "Actualizar tarjeta" : "Actualizar cuenta",
        badge: null,
        fields,
      };
    }

    case "update_debt": {
      const debt = await getDebt(act.id);
      if (!debt) return null;
      const ccy = act.currency ?? debt.currency;
      const fields = pruned([
        act.balanceMinor != null
          ? {
              label: "Saldo",
              before: formatMoney(debt.balanceMinor, debt.currency),
              after: formatMoney(act.balanceMinor, ccy),
              delta:
                ccy === debt.currency
                  ? moneyDelta(debt.balanceMinor, act.balanceMinor, ccy, "down")
                  : null,
            }
          : null,
        act.minPaymentMinor !== undefined
          ? {
              label: "Cuota",
              before:
                debt.minPaymentMinor != null
                  ? formatMoney(debt.minPaymentMinor, debt.currency)
                  : null,
              after:
                act.minPaymentMinor != null
                  ? formatMoney(act.minPaymentMinor, ccy)
                  : "—",
            }
          : null,
        act.interestNote !== undefined
          ? {
              label: "Tasa",
              before: debt.interestNote,
              after: act.interestNote ?? "—",
            }
          : null,
        act.dueDay !== undefined
          ? {
              label: "Paga",
              before: debt.dueDay != null ? `Día ${debt.dueDay}` : null,
              after: act.dueDay != null ? `Día ${act.dueDay}` : "—",
            }
          : null,
        act.label
          ? { label: "Nombre", before: debt.label, after: act.label }
          : null,
      ]);
      if (fields.length === 0) return null;
      return {
        kind: "debt",
        entity: debt.label,
        title: "Actualizar deuda",
        badge: null,
        fields,
      };
    }

    case "create_debt": {
      const ccy = act.currency ?? "COP";
      return {
        kind: "debt",
        entity: act.label,
        title: "Nueva deuda",
        badge: "nuevo",
        fields: pruned([
          {
            label: "Saldo",
            before: null,
            after: formatMoney(act.balanceMinor, ccy),
          },
          act.minPaymentMinor != null
            ? {
                label: "Cuota",
                before: null,
                after: formatMoney(act.minPaymentMinor, ccy),
              }
            : null,
          act.interestNote
            ? { label: "Tasa", before: null, after: act.interestNote }
            : null,
          act.dueDay != null
            ? { label: "Paga", before: null, after: `Día ${act.dueDay}` }
            : null,
        ]),
      };
    }

    case "archive_debt": {
      const debt = await getDebt(act.id);
      if (!debt) return null;
      return {
        kind: "debt",
        entity: debt.label,
        title: "Quitar de la foto",
        badge: "quitar",
        fields: [
          {
            label: "Estado",
            before: `Activa · ${formatMoney(debt.balanceMinor, debt.currency)}`,
            after: "Archivada",
          },
        ],
      };
    }

    case "add_debt_payment": {
      const debt = await getDebt(act.id);
      if (!debt) return null;
      const period = act.periodMonth ?? "este mes";
      const fields: PreviewField[] = [
        {
          label: "Pago",
          before: null,
          after:
            act.amountMinor != null
              ? `${formatMoney(act.amountMinor, debt.currency)} · ${period}`
              : `Cuota de ${period} (sin monto)`,
        },
      ];
      if (act.applyToBalance && act.amountMinor != null) {
        const after = Math.max(0, debt.balanceMinor - act.amountMinor);
        fields.push({
          label: "Saldo",
          before: formatMoney(debt.balanceMinor, debt.currency),
          after: formatMoney(after, debt.currency),
          delta: moneyDelta(debt.balanceMinor, after, debt.currency, "down"),
        });
      }
      return {
        kind: "debt",
        entity: debt.label,
        title: "Registrar pago",
        badge: null,
        fields,
      };
    }

    case "add_past_installments": {
      const debt = await getDebt(act.id);
      if (!debt) return null;
      return {
        kind: "debt",
        entity: debt.label,
        title: "Cuotas ya pagadas",
        badge: null,
        fields: [
          {
            label: "Cuotas",
            before: `${debt.paymentsCount}`,
            after: `${debt.paymentsCount + act.count}`,
            delta: { text: `▲ ${act.count}`, tone: "positive" },
          },
        ],
      };
    }

    case "update_income": {
      const income = act.id
        ? await getIncome(act.id)
        : ((await listActiveIncome())[0] ?? null);
      if (!income) return null;
      const ccy = act.currency ?? income.currency;
      const fields = pruned([
        {
          label: "Monto",
          before: formatMoney(income.amountMinor, income.currency),
          after: formatMoney(act.amountMinor, ccy),
          delta:
            ccy === income.currency
              ? moneyDelta(income.amountMinor, act.amountMinor, ccy, "up")
              : null,
        },
        act.frequency
          ? {
              label: "Frecuencia",
              before: INCOME_FREQ_LABEL[income.frequency],
              after: INCOME_FREQ_LABEL[act.frequency],
            }
          : null,
        act.dueDay !== undefined
          ? {
              label: "Entra",
              before: income.dueDay != null ? `Día ${income.dueDay}` : null,
              after: act.dueDay != null ? `Día ${act.dueDay}` : "—",
            }
          : null,
        act.label
          ? { label: "Nombre", before: income.label, after: act.label }
          : null,
      ]);
      if (fields.length === 0) return null;
      return {
        kind: "income",
        entity: income.label,
        title: "Actualizar ingreso",
        badge: null,
        fields,
      };
    }

    case "create_income": {
      const ccy = act.currency ?? "COP";
      return {
        kind: "income",
        entity: act.label,
        title: "Nuevo ingreso",
        badge: "nuevo",
        fields: pruned([
          {
            label: "Monto",
            before: null,
            after: formatMoney(act.amountMinor, ccy),
          },
          {
            label: "Frecuencia",
            before: null,
            after: INCOME_FREQ_LABEL[act.frequency ?? "monthly"],
          },
          act.dueDay != null
            ? { label: "Entra", before: null, after: `Día ${act.dueDay}` }
            : null,
        ]),
      };
    }

    case "archive_income": {
      const income = await getIncome(act.id);
      if (!income) return null;
      return {
        kind: "income",
        entity: income.label,
        title: "Quitar de la foto",
        badge: "quitar",
        fields: [
          {
            label: "Estado",
            before: `Activo · ${formatMoney(income.amountMinor, income.currency)}`,
            after: "Fuera de la foto",
          },
        ],
      };
    }

    case "update_cash": {
      const profile = await loadProfile();
      const beforeMinor = profile.cashOnHandMinor;
      const beforeCcy = profile.cashOnHandCurrency ?? "COP";
      const ccy = act.currency ?? "COP";
      return {
        kind: "cash",
        entity: "Liquidez a mano",
        title: act.amountMinor == null ? "Borrar dato" : "Actualizar",
        badge: null,
        fields: [
          {
            label: "Efectivo",
            before:
              beforeMinor != null ? formatMoney(beforeMinor, beforeCcy) : null,
            after:
              act.amountMinor != null
                ? formatMoney(act.amountMinor, ccy)
                : "Sin dato",
            delta:
              act.amountMinor != null && beforeCcy === ccy
                ? moneyDelta(beforeMinor, act.amountMinor, ccy, "up")
                : null,
          },
        ],
      };
    }

    case "create_subscription": {
      const ccy = act.currency ?? "COP";
      return {
        kind: "subscription",
        entity: act.label,
        title: "Nuevo fijo",
        badge: "nuevo",
        fields: [
          {
            label: "Monto",
            before: null,
            after: `${formatMoney(act.amountMinor, ccy)} · ${CYCLE_LABEL[act.cycle ?? "monthly"]}`,
          },
        ],
      };
    }

    case "update_subscription": {
      const sub = await getSubscription(act.id);
      if (!sub) return null;
      const ccy = act.currency ?? sub.currency;
      const fields = pruned([
        act.amountMinor != null
          ? {
              label: "Monto",
              before: formatMoney(sub.amountMinor, sub.currency),
              after: formatMoney(act.amountMinor, ccy),
              delta:
                ccy === sub.currency
                  ? moneyDelta(sub.amountMinor, act.amountMinor, ccy, "down")
                  : null,
            }
          : null,
        act.cycle
          ? {
              label: "Ciclo",
              before: CYCLE_LABEL[sub.cycle],
              after: CYCLE_LABEL[act.cycle],
            }
          : null,
        act.label
          ? { label: "Nombre", before: sub.label, after: act.label }
          : null,
      ]);
      if (fields.length === 0) return null;
      return {
        kind: "subscription",
        entity: sub.label,
        title: "Actualizar fijo",
        badge: null,
        fields,
      };
    }

    case "deactivate_subscription": {
      const sub = await getSubscription(act.id);
      if (!sub) return null;
      return {
        kind: "subscription",
        entity: sub.label,
        title: "Quitar de fijos",
        badge: "quitar",
        fields: [
          {
            label: "Estado",
            before: `Activa · ${formatMoney(sub.amountMinor, sub.currency)} ${CYCLE_LABEL[sub.cycle].toLowerCase()}`,
            after: "Fuera de fijos",
          },
        ],
      };
    }

    case "create_goal": {
      const ccy = act.currency ?? "COP";
      return {
        kind: "goal",
        entity: act.title,
        title: "Nueva meta",
        badge: "nuevo",
        fields: pruned([
          {
            label: "Meta",
            before: null,
            after: formatMoney(act.targetAmountMinor, ccy),
          },
          act.deadline
            ? { label: "Fecha", before: null, after: act.deadline }
            : null,
        ]),
      };
    }

    case "update_goal": {
      const goal = await getGoal(act.id);
      if (!goal) return null;
      const ccy = act.currency ?? goal.currency;
      const fields = pruned([
        act.targetAmountMinor != null
          ? {
              label: "Meta",
              before: formatMoney(goal.targetAmountMinor, goal.currency),
              after: formatMoney(act.targetAmountMinor, ccy),
              delta:
                ccy === goal.currency
                  ? moneyDelta(
                      goal.targetAmountMinor,
                      act.targetAmountMinor,
                      ccy,
                      "none",
                    )
                  : null,
            }
          : null,
        act.deadline !== undefined
          ? {
              label: "Fecha",
              before: goal.deadline,
              after: act.deadline ?? "Sin fecha",
            }
          : null,
        act.title
          ? { label: "Nombre", before: goal.title, after: act.title }
          : null,
      ]);
      if (fields.length === 0) return null;
      return {
        kind: "goal",
        entity: goal.title,
        title: "Actualizar meta",
        badge: null,
        fields,
      };
    }

    case "set_goal_plan": {
      const goal = await getGoal(act.id);
      if (!goal) return null;
      return {
        kind: "goal",
        entity: goal.title,
        title: "Plan de aportes",
        badge: null,
        fields: [
          {
            label: "Plan",
            before:
              goal.planMonthlyMinor != null
                ? `${formatMoney(goal.planMonthlyMinor, goal.currency)}/mes`
                : null,
            after:
              act.planMonthlyMinor != null
                ? `${formatMoney(act.planMonthlyMinor, goal.currency)}/mes`
                : "Sin plan",
          },
        ],
      };
    }

    case "add_contribution": {
      const goal = await getGoal(act.id);
      if (!goal) return null;
      const after = goal.savedMinor + act.amountMinor;
      return {
        kind: "goal",
        entity: goal.title,
        title: "Aporte a la meta",
        badge: null,
        fields: [
          {
            label: "Ahorrado",
            before: `${formatMoney(goal.savedMinor, goal.currency)} de ${formatMoney(goal.targetAmountMinor, goal.currency)}`,
            after: `${formatMoney(after, goal.currency)} de ${formatMoney(goal.targetAmountMinor, goal.currency)}`,
            delta: moneyDelta(goal.savedMinor, after, goal.currency, "up"),
          },
        ],
      };
    }

    case "set_goal_status": {
      const goal = await getGoal(act.id);
      if (!goal) return null;
      const STATUS_LABEL = {
        active: "Activa",
        paused: "Pausada",
        completed: "Cumplida",
      } as const;
      return {
        kind: "goal",
        entity: goal.title,
        title: "Cambiar estado",
        badge: null,
        fields: [
          {
            label: "Estado",
            before: STATUS_LABEL[goal.status],
            after: STATUS_LABEL[act.status],
          },
        ],
      };
    }

    case "add_movement": {
      const hit = act.instrumentId ? await instrumentById(act.instrumentId) : null;
      const ccy = hit?.account.currency ?? act.currency ?? "COP";
      const isIn = act.direction === "in";
      // Solo registra el asiento en el historial; no muta el saldo declarado.
      const fields = pruned([
        {
          label: "Monto",
          before: null,
          after: `${isIn ? "+" : "−"} ${formatMoney(act.amountMinor, ccy)}`,
        },
        act.bookedAt
          ? { label: "Fecha", before: null, after: act.bookedAt }
          : null,
      ]);
      return {
        kind: "movement",
        entity: hit
          ? `${hit.account.institution} · ${hit.instrument.label}`
          : "Efectivo",
        title: `${isIn ? "Entra" : "Sale"} · ${act.label}`,
        badge: null,
        fields,
      };
    }

    case "upsert_payment_plan":
      return null;

    default:
      return null;
  }
}
