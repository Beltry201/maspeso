import { formatMoney } from "../money";
import { computeMoneyPicture } from "../money-picture";
import {
  listActiveDebts,
  listActiveIncome,
  listActiveSubscriptions,
  loadLedgerSnapshot,
} from "../ledger";
import type { RecommendationType } from "../types";
import {
  canonicalizeMutation,
  describeMutation,
  makePendingChange,
  parseMutationAction,
  type PendingChange,
} from "./mutations";
import { createRecommendation } from "./recommendations";

export type ToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

const MUTATION_OP_ENUM = [
  "update_income",
  "update_cash",
  "create_debt",
  "update_debt",
  "archive_debt",
  "create_subscription",
  "update_subscription",
  "deactivate_subscription",
] as const;

export const AGENT_TOOLS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "getMoneyPicture",
      description:
        "Lee la foto del dinero: libre este mes, runway, ingresos, obligaciones y top 3 próximos.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listDebts",
      description: "Lista deudas activas (saldo, cuota mínima, tipo).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listSubscriptions",
      description:
        "Lista suscripciones/fijos activos (incluye arriendo si está modelado así).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listIncome",
      description: "Lista ingresos activos.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "createRecommendation",
      description:
        "Persiste una recomendación tipada con summary + rationale. Si el cambio es accionable en el ledger, incluye payload.mutation (mismo shape que proposeChange.action) para que el usuario pueda Aplicar.",
      parameters: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: [
              "debt_priority",
              "cut_subscription",
              "goal_plan",
              "cash_warning",
              "fx_note",
              "general",
            ],
          },
          summary: {
            type: "string",
            description: "Qué hacer, en una o dos frases claras.",
          },
          rationale: {
            type: "string",
            description: "Por qué, sin jerga. Aparece en ¿Por qué?.",
          },
          payload: {
            type: "object",
            description:
              "Opcional. Para cambios aplicables: { mutation: { op, ... } }.",
          },
        },
        required: ["type", "summary", "rationale"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "proposeChange",
      description:
        "Propone un cambio al ledger LOCAL. NO lo aplica: el usuario debe confirmar con Aplicar. Úsalo cuando el usuario pida cambiar datos o cuando tu razonamiento sugiera un cambio concreto (actualizar ingreso/liquidez, sumar/editar/quitar deuda o suscripción). Montos en COP enteros (amountMinor: 2500000 = $2.500.000).",
      parameters: {
        type: "object",
        properties: {
          summary: {
            type: "string",
            description: "Frase corta para el chip de confirmación.",
          },
          action: {
            type: "object",
            description: "Cambio atómico.",
            properties: {
              op: { type: "string", enum: [...MUTATION_OP_ENUM] },
              id: { type: "string" },
              label: { type: "string" },
              amountMinor: { type: ["number", "null"] },
              balanceMinor: { type: "number" },
              minPaymentMinor: { type: ["number", "null"] },
              frequency: {
                type: "string",
                enum: ["weekly", "biweekly", "monthly", "irregular"],
              },
              kind: {
                type: "string",
                enum: ["credit_card", "student", "consumer", "other"],
              },
              cycle: {
                type: "string",
                enum: ["weekly", "monthly", "yearly"],
              },
              currency: { type: "string", enum: ["COP", "USD", "MXN"] },
            },
            required: ["op"],
          },
        },
        required: ["summary", "action"],
        additionalProperties: false,
      },
    },
  },
];

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

export type ToolContext = {
  conversationId: string | null;
  /** Acumula propuestas de este turno (no escriben aún). */
  pendingChanges: PendingChange[];
};

export async function executeTool(
  name: string,
  argsJson: string,
  ctx: ToolContext,
): Promise<ToolResult> {
  let args: Record<string, unknown> = {};
  if (argsJson.trim()) {
    try {
      args = JSON.parse(argsJson) as Record<string, unknown>;
    } catch {
      return { ok: false, error: "JSON de argumentos inválido" };
    }
  }

  switch (name) {
    case "getMoneyPicture": {
      const snap = await loadLedgerSnapshot();
      const picture = computeMoneyPicture(snap);
      return {
        ok: true,
        data: {
          freeThisMonth:
            picture.freeThisMonthCop == null
              ? null
              : formatMoney(picture.freeThisMonthCop, "COP"),
          freeThisMonthCop: picture.freeThisMonthCop,
          incomeMonth: formatMoney(picture.incomeMonthCop, "COP"),
          incomeMonthCop: picture.incomeMonthCop,
          obligationsMonth: formatMoney(picture.obligationsMonthCop, "COP"),
          obligationsMonthCop: picture.obligationsMonthCop,
          runwayMonths: picture.runwayMonths,
          runwayIncomplete: picture.runwayIncomplete,
          cashOnHand:
            snap.profile.cashOnHandMinor != null &&
            snap.profile.cashOnHandCurrency
              ? formatMoney(
                  snap.profile.cashOnHandMinor,
                  snap.profile.cashOnHandCurrency,
                )
              : null,
          upcoming: picture.upcoming.map((o) => ({
            label: o.label,
            kind: o.kind,
            amount: formatMoney(o.amountMinorCop, "COP"),
            due: o.dueLabel,
          })),
          hasIncome: picture.hasIncome,
          hasAnyData: picture.hasAnyData,
        },
      };
    }
    case "listDebts": {
      const debts = await listActiveDebts();
      return {
        ok: true,
        data: debts.map((d) => ({
          id: d.id,
          label: d.label,
          kind: d.kind,
          balance: formatMoney(d.balanceMinor, d.currency),
          balanceMinor: d.balanceMinor,
          currency: d.currency,
          minPayment:
            d.minPaymentMinor == null
              ? null
              : formatMoney(d.minPaymentMinor, d.currency),
          minPaymentMinor: d.minPaymentMinor,
          dueDay: d.dueDay,
          interestNote: d.interestNote,
        })),
      };
    }
    case "listSubscriptions": {
      const subs = await listActiveSubscriptions();
      return {
        ok: true,
        data: subs.map((s) => ({
          id: s.id,
          label: s.label,
          amount: formatMoney(s.amountMinor, s.currency),
          amountMinor: s.amountMinor,
          currency: s.currency,
          cycle: s.cycle,
        })),
      };
    }
    case "listIncome": {
      const incomes = await listActiveIncome();
      return {
        ok: true,
        data: incomes.map((i) => ({
          id: i.id,
          label: i.label,
          amount: formatMoney(i.amountMinor, i.currency),
          amountMinor: i.amountMinor,
          currency: i.currency,
          frequency: i.frequency,
          certainty: i.certainty,
        })),
      };
    }
    case "createRecommendation": {
      const type = args.type as RecommendationType | undefined;
      const summary = args.summary as string | undefined;
      const rationale = args.rationale as string | undefined;
      if (!type || !summary?.trim() || !rationale?.trim()) {
        return {
          ok: false,
          error: "type, summary y rationale son obligatorios",
        };
      }
      const rec = await createRecommendation({
        conversationId: ctx.conversationId,
        type,
        summary: summary.trim(),
        rationale: rationale.trim(),
        payload: args.payload,
      });

      // Si trae mutation, también encola como pending para chips Aplicar
      const payload = args.payload;
      if (payload && typeof payload === "object") {
        const mutRaw = (payload as Record<string, unknown>).mutation;
        if (mutRaw && typeof mutRaw === "object") {
          const action = parseMutationAction(
            mutRaw as Record<string, unknown>,
          );
          if (action) {
            const canon = await canonicalizeMutation(action);
            if (canon.ok) {
              const pending = makePendingChange({
                summary: summary.trim(),
                action: canon.action,
                recommendationId: rec.id,
              });
              ctx.pendingChanges.push(pending);
            }
          }
        }
      }

      return { ok: true, data: { id: rec.id, type: rec.type } };
    }
    case "proposeChange": {
      const summary =
        typeof args.summary === "string" ? args.summary.trim() : "";
      const actionRaw = args.action;
      if (!summary || !actionRaw || typeof actionRaw !== "object") {
        return { ok: false, error: "summary y action son obligatorios" };
      }
      const action = parseMutationAction(
        actionRaw as Record<string, unknown>,
      );
      if (!action) {
        return {
          ok: false,
          error:
            "action inválida. Revisa op y campos (amountMinor en COP enteros, ids de listDebts/listSubscriptions).",
        };
      }
      const canon = await canonicalizeMutation(action);
      if (!canon.ok) {
        return { ok: false, error: canon.error };
      }
      const pending = makePendingChange({ summary, action: canon.action });
      ctx.pendingChanges.push(pending);
      return {
        ok: true,
        data: {
          pendingId: pending.id,
          status: "awaiting_confirmation",
          preview: describeMutation(canon.action),
          resolvedId:
            "id" in canon.action ? canon.action.id : undefined,
          note: "El usuario debe tocar Aplicar. Aún NO se escribió en el ledger.",
        },
      };
    }
    default:
      return { ok: false, error: `Tool desconocida: ${name}` };
  }
}
