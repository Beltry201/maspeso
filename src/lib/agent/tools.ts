import { loadCashflowSnapshot } from "../cashflow";
import {
  formatDebtFreeMonth,
  isDebtTransactor,
  paysInFull,
  projectDebtFree,
} from "../debt-free";
import { listBankAccounts } from "../import/accounts";
import { formatMoney } from "../money";
import { computeMoneyPicture } from "../money-picture";
import {
  listActiveDebts,
  listActiveIncome,
  listActiveInvestments,
  listActiveSubscriptions,
  listDebtPayments,
  listGoals,
  loadLedgerSnapshot,
} from "../ledger";
import { loadPaymentPlanSnapshot } from "../payment-plan-load";
import { findDebt } from "./mutations";
import type { PaymentStrategy, RecommendationType } from "../types";
import {
  calculate,
  dateMath,
  fetchUrl,
  getRatesWithCache,
  webSearch,
} from "./environment";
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
  "create_income",
  "archive_income",
  "update_cash",
  "create_debt",
  "update_debt",
  "archive_debt",
  "add_debt_payment",
  "add_past_installments",
  "create_subscription",
  "update_subscription",
  "deactivate_subscription",
  "create_goal",
  "update_goal",
  "set_goal_plan",
  "add_contribution",
  "set_goal_status",
  "create_investment",
  "update_investment",
  "close_investment",
  "set_instrument_balance",
  "add_movement",
  "upsert_payment_plan",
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
      name: "getCashflow",
      description:
        "Lee el historial real de extractos: entra/sale por mes y top categorías, consolidado en USD (todos los bancos/tarjetas/divisas). Úsala para diagnósticos con datos reales, fugas por categoría y para calibrar planes de metas (cuánto suele sobrar de verdad).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listDebts",
      description:
        "Lista deudas activas: saldo, cuota mínima, interestNote, isTransactor/paysInFull. minPaymentMinor null = falta cuota; 0 en credit_card es VÁLIDO (pago mínimo $0 / paga el total) — no la pidas de nuevo si isTransactor=true. Usa listDebtPayments para el historial.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "getDebtFreeProjection",
      description:
        "Fecha 'libre de deudas' a ritmo de cuotas actuales — el MISMO número que ve el usuario en la Foto. Cada deuda se proyecta en su propia moneda (saldo, cuota mínima, tasa de interestNote); la fecha es el máximo. Úsala SIEMPRE que se hable de cuándo quedar libre de deudas o de adelantar la fecha; no recalcules a mano. Si status=incomplete, captura lo que falta (una deuda a la vez) con update_debt.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "getPaymentPlan",
      description:
        "Plan de pagos (vista Plan): modo vivo/fijo, priorityDebtIds (prioridad del usuario), allocations (avalanche tras prioridad), fecha libre CON estrategia, leftover. Para cambiar prioridad u orden: upsert_payment_plan con priorityDebtIds. Para subir una cuota (ej. Ángela a 150000): paymentOverrides o update_debt + upsert_payment_plan mode fixed/live para recalcular. NUNCA digas que priorizaste solo cambiando a fixed. NUNCA restes otra vez las cuotas de freeAfterObligationsCop.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listDebtPayments",
      description:
        "Historial de cuotas pagadas de UNA deuda (periodMonth, monto, fecha). Pasa el id de listDebts.",
      parameters: {
        type: "object",
        properties: {
          debtId: {
            type: "string",
            description: "id de la deuda (o su nombre exacto).",
          },
        },
        required: ["debtId"],
        additionalProperties: false,
      },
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
      description:
        "Lista ingresos activos (streams del plan: salario, freelance, activos, etc.). certainty certain/likely cuentan para libre; variable es upside.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listGoals",
      description:
        "Lista metas (target, ahorrado, restante, plan mensual, deadline, status).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listInvestments",
      description:
        "Lista inversiones activas: cajitas remuneradas (líquidas, ya suman en liquidez/runway) y CDTs (plata con candado, NO líquida) — label, provider, saldo, tasa E.A., vencimiento y autoRenew. Alta/edición: proposeChange create_investment / update_investment / close_investment.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "listAccounts",
      description:
        "Lista cuentas de banco con instrumentos (débito/crédito/wallet). Débito/wallet: balanceMinor = liquidez. Crédito: balanceMinor = deuda a la fecha (NO liquidez); incluye paymentDueDay (día de pago para no generar interés), statementCloseDay (día de corte del extracto — distinto del pago), productLabel y productContext (ficha de la tarjeta) y paymentStrategy (minimum | full | agent | null = sin preguntar). Actualiza con set_instrument_balance.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate",
      description:
        "Evalúa una expresión matemática de forma exacta (mathjs). ÚSALA SIEMPRE para aritmética con plata: sumas, divisiones, porcentajes, intereses. Ej: '8000000 / 11' o '4200000 * 0.028'. NUNCA hagas cuentas mentales.",
      parameters: {
        type: "object",
        properties: {
          expression: {
            type: "string",
            description: "Expresión, ej. '(8000000 - 1200000) / 10'",
          },
        },
        required: ["expression"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "dateMath",
      description:
        "Cuentas de fechas exactas. op=today (fecha actual), diff (días/meses entre from y to), add (date + amount unit), end_of_month (fin de mes de date). Fechas en YYYY-MM-DD. Úsala para plazos de metas, días hasta un pago, etc.",
      parameters: {
        type: "object",
        properties: {
          op: {
            type: "string",
            enum: ["today", "diff", "add", "end_of_month"],
          },
          from: { type: "string", description: "YYYY-MM-DD (diff)" },
          to: { type: "string", description: "YYYY-MM-DD (diff)" },
          date: { type: "string", description: "YYYY-MM-DD (add/end_of_month)" },
          amount: { type: "number", description: "Cantidad a sumar (add)" },
          unit: {
            type: "string",
            enum: ["days", "weeks", "months", "years"],
          },
        },
        required: ["op"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getExchangeRates",
      description:
        "Consulta tasas en vivo: TRM oficial USD/COP (Superfinanciera vía datos.gov.co) + MXN de referencia. Guarda las tasas en el ledger local. Úsala SIEMPRE antes de convertir monedas y cita tasa + fecha + fuente.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "webSearch",
      description:
        "Busca en internet (Tavily). Úsala para: identificar una tarjeta de crédito (tasas EA/EM, cuota de manejo, beneficios, cashback, franquicia), precios de vuelos/arriendos, noticias. Requiere Tavily en Ajustes → Integraciones.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Búsqueda concreta, ej. 'tarjeta Visa Clásica Bancolombia tasa de interés beneficios 2026 Colombia'",
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetchUrl",
      description:
        "Lee el contenido de una URL (texto plano, máx ~6000 chars). Útil para profundizar en un resultado de webSearch.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "https://…" },
        },
        required: ["url"],
        additionalProperties: false,
      },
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
        "Propone un cambio al ledger LOCAL. NO lo aplica: el usuario debe confirmar con Aplicar. Úsalo cuando el usuario pida cambiar datos o cuando tu razonamiento sugiera un cambio concreto (ingreso/liquidez, deudas, suscripciones, metas). Montos: COP en pesos enteros (2500000 = $2.500.000); USD/MXN en centavos (150050 = US$1.500,50). Incluye currency cuando no sea COP. set_instrument_balance: balanceMinor en la moneda de la cuenta; en crédito es deuda a la fecha + paymentDueDay + statementCloseDay + productLabel/productContext. NUNCA pases el equivalente COP como si fuera MXN/USD; si pasas COP usa currency:COP.",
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
              originalBalanceMinor: {
                type: ["number", "null"],
                description:
                  "Saldo original al abrir la deuda (create_debt / update_debt).",
              },
              minPaymentMinor: { type: ["number", "null"] },
              interestNote: {
                type: ["string", "null"],
                description:
                  "Deuda: tasa usable — '2.5% mensual', '28% EA', '0% mensual', 'sin interés', o interés fijo de contrato 'interés fijo 22494 en 24 meses sobre 80000' (unidades mayores). create_debt / update_debt. Necesaria para fecha libre de deudas / plan. Tarjeta que paga completa → 'paga el total cada mes'.",
              },
              periodMonth: {
                type: "string",
                description: "YYYY-MM de la cuota (add_debt_payment).",
              },
              applyToBalance: {
                type: "boolean",
                description:
                  "Si true, resta amountMinor del saldo actual (add_debt_payment).",
              },
              count: {
                type: "number",
                description: "N cuotas históricas (add_past_installments).",
              },
              lastPeriodMonth: {
                type: "string",
                description:
                  "YYYY-MM de la última cuota histórica (add_past_installments).",
              },
              frequency: {
                type: "string",
                enum: ["weekly", "biweekly", "monthly", "irregular"],
              },
              kind: {
                type: "string",
                description:
                  "Deuda: credit_card|student|consumer|other. Ingreso: salary|freelance|assets|bonus|other. Inversión: savings_pocket (cajita remunerada) | cdt.",
                enum: [
                  "credit_card",
                  "student",
                  "consumer",
                  "other",
                  "salary",
                  "freelance",
                  "assets",
                  "bonus",
                  "savings_pocket",
                  "cdt",
                ],
              },
              certainty: {
                type: "string",
                description:
                  "Ingreso: certain (fijo) | likely (bastante seguro) | variable (upside, no cuenta en libre).",
                enum: ["certain", "likely", "variable"],
              },
              dueDay: {
                type: ["number", "null"],
                description:
                  "Día del mes 1–31 (deuda: pago; ingreso: día en que entra).",
              },
              paymentDueDay: {
                type: ["number", "null"],
                description:
                  "Crédito: día 1–31 del próximo pago para no generar interés (set_instrument_balance).",
              },
              statementCloseDay: {
                type: ["number", "null"],
                description:
                  "Crédito: día 1–31 de corte del extracto — distinto del pago (set_instrument_balance).",
              },
              productLabel: {
                type: ["string", "null"],
                description:
                  "Nombre comercial de la tarjeta (ej. Visa Clásica Bancolombia).",
              },
              productContext: {
                type: ["string", "null"],
                description:
                  "Resumen de tasas, beneficios y contexto del producto (tras webSearch).",
              },
              paymentStrategy: {
                type: ["string", "null"],
                enum: ["minimum", "full", "agent"],
                description:
                  "Crédito: cómo paga el usuario la tarjeta — minimum (cuota mínima), full (la deja en 0 cada mes), agent (el usuario quiere que TÚ sugieras cuánto pagar). set_instrument_balance.",
              },
              mode: {
                type: ["string", "null"],
                enum: ["live", "fixed"],
                description:
                  "upsert_payment_plan: live | fixed | null (volver a elegir). Omitir = conservar modo actual.",
              },
              priorityDebtIds: {
                type: "array",
                items: { type: "string" },
                description:
                  "upsert_payment_plan: ids o nombres de deudas en orden de prioridad del usuario (van ANTES del avalanche por interés). [] limpia. Ej: ['Matrícula Tec'] para atacar primero la matrícula.",
              },
              paymentOverrides: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    amountMinor: { type: "number" },
                    currency: { type: "string", enum: ["COP", "USD", "MXN"] },
                  },
                  required: ["id", "amountMinor"],
                },
                description:
                  "upsert_payment_plan: sube/baja la cuota mínima de esas deudas (update_debt) y recalcula el plan. Ej: [{ id: 'Préstamo Ángela', amountMinor: 150000, currency: 'COP' }].",
              },
              livingBufferCop: {
                type: ["number", "null"],
                description:
                  "upsert_payment_plan: COP mensuales a RESERVAR para vivir (comida, transporte, salidas) ANTES de abonos extra. null = default (mitad de lo libre). Si el usuario dice que no le queda para vivir, pregunta cuánto necesita y fíjalo aquí.",
              },
              cycle: {
                type: "string",
                enum: ["weekly", "monthly", "yearly"],
              },
              direction: {
                type: "string",
                enum: ["in", "out"],
                description: "add_movement: in = entra plata, out = sale.",
              },
              instrumentId: {
                type: ["string", "null"],
                description:
                  "add_movement: id de listAccounts o 'banco instrumento' (ej. 'OnTop débito'); null = efectivo. La moneda se fuerza a la de la cuenta.",
              },
              bookedAt: {
                type: "string",
                description:
                  "add_movement: fecha YYYY-MM-DD del movimiento. Default hoy.",
              },
              currency: { type: "string", enum: ["COP", "USD", "MXN"] },
              principalMinor: {
                type: "number",
                description:
                  "Inversión: saldo/capital actual (COP enteros; USD/MXN centavos). create_investment / update_investment.",
              },
              provider: {
                type: ["string", "null"],
                description:
                  "Inversión: entidad (Nu, Nequi, Bancolombia…).",
              },
              annualRatePct: {
                type: ["number", "null"],
                description:
                  "Inversión: tasa E.A. en porcentaje (12.5 = 12,5% E.A.). null = borrar. En cajitas es la tasa vigente declarada.",
              },
              openedAt: {
                type: ["string", "null"],
                description: "Inversión: fecha de apertura YYYY-MM-DD.",
              },
              maturesAt: {
                type: ["string", "null"],
                description:
                  "CDT: fecha de vencimiento YYYY-MM-DD (obligatoria en create_investment kind cdt).",
              },
              autoRenew: {
                type: "boolean",
                description:
                  "CDT: renovación automática al vencer (trampa típica: renueva a tasa peor).",
              },
              title: {
                type: "string",
                description: "Título de la meta (create_goal / referencia).",
              },
              targetAmountMinor: { type: "number" },
              deadline: {
                type: ["string", "null"],
                description: "Fecha objetivo ISO YYYY-MM-DD, o null.",
              },
              planMonthlyMinor: {
                type: ["number", "null"],
                description: "Aporte mensual del plan (COP enteros).",
              },
              note: { type: "string" },
              status: {
                type: "string",
                enum: ["active", "paused", "completed"],
              },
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
    case "getCashflow": {
      const cf = await loadCashflowSnapshot();
      return {
        ok: true,
        data: {
          base: "USD",
          rates: {
            USDCOP: cf.rates.USDCOP,
            MXNCOP: cf.rates.MXNCOP,
            USDMXN: cf.rates.USDMXN ?? null,
            asOf: cf.rates.asOf,
          },
          totals: {
            income: formatMoney(cf.totals.incomeUsdCents, "USD"),
            expense: formatMoney(cf.totals.expenseUsdCents, "USD"),
            net: formatMoney(cf.totals.netUsdCents, "USD"),
            incomeUsdCents: cf.totals.incomeUsdCents,
            expenseUsdCents: cf.totals.expenseUsdCents,
            netUsdCents: cf.totals.netUsdCents,
            monthCount: cf.totals.monthCount,
            entryCount: cf.totals.entryCount,
          },
          currenciesPresent: cf.currenciesPresent,
          months: cf.months.map((m) => ({
            periodMonth: m.periodMonth,
            income: formatMoney(m.incomeUsdCents, "USD"),
            expense: formatMoney(m.expenseUsdCents, "USD"),
            net: formatMoney(m.netUsdCents, "USD"),
            incomeUsdCents: m.incomeUsdCents,
            expenseUsdCents: m.expenseUsdCents,
            netUsdCents: m.netUsdCents,
            entryCount: m.entryCount,
            incomeByCurrency: m.incomeByCurrency,
            expenseByCurrency: m.expenseByCurrency,
          })),
          expenseCategories: cf.expenseCategories.map((c) => ({
            category: c.category,
            label: c.label,
            amount: formatMoney(c.amountUsdCents, "USD"),
            amountUsdCents: c.amountUsdCents,
            sharePct: Math.round(c.share * 100),
          })),
          incomeCategories: cf.incomeCategories.map((c) => ({
            category: c.category,
            label: c.label,
            amount: formatMoney(c.amountUsdCents, "USD"),
            amountUsdCents: c.amountUsdCents,
            sharePct: Math.round(c.share * 100),
          })),
        },
      };
    }
    case "getMoneyPicture": {
      const snap = await loadLedgerSnapshot();
      const picture = computeMoneyPicture(snap);
      const base = picture.baseCurrency;
      return {
        ok: true,
        data: {
          baseCurrency: base,
          freeThisMonth:
            picture.freeThisMonthCop == null
              ? null
              : formatMoney(picture.freeThisMonthCop, base),
          freeThisMonthCop: picture.freeThisMonthCop,
          freeIncomplete: picture.freeIncomplete,
          debtsMissingMinPayment: picture.debtsMissingMinPayment,
          note: picture.freeIncomplete
            ? "CRITICO: freeIncomplete=true — hay deudas sin cuota. NO cites freeThisMonth como holgura para vivir; di foto incompleta y pide la cuota de una deuda a la vez."
            : undefined,
          incomeMonth: formatMoney(picture.incomeMonthCop, base),
          incomeMonthCop: picture.incomeMonthCop,
          obligationsMonth: formatMoney(picture.obligationsMonthCop, base),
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
          liquidity: {
            totalCop:
              picture.liquidity.totalCopMinor == null
                ? null
                : formatMoney(picture.liquidity.totalCopMinor, base),
            totalCopMinor: picture.liquidity.totalCopMinor,
            accounts: picture.liquidity.accounts.map((a) => ({
              instrumentId: a.instrumentId,
              name: `${a.institution} · ${a.label}`,
              currency: a.currency,
              balance:
                a.balanceMinor == null
                  ? null
                  : formatMoney(a.balanceMinor, a.currency),
              balanceMinor: a.balanceMinor,
              balanceUpdatedAt: a.balanceUpdatedAt,
            })),
            unknownBalances: picture.liquidity.unknownBalances,
          },
          investments: {
            pockets:
              picture.investments.pocketsCount > 0
                ? {
                    count: picture.investments.pocketsCount,
                    total: formatMoney(
                      picture.investments.pocketsCopMinor,
                      base,
                    ),
                    note: "Cajitas líquidas: YA incluidas en liquidity/runway.",
                  }
                : null,
            locked:
              picture.investments.cdtCount > 0
                ? {
                    count: picture.investments.cdtCount,
                    total: formatMoney(picture.investments.lockedCopMinor, base),
                    note: "CDTs: plata con candado, NO cuenta como liquidez.",
                  }
                : null,
            nextMaturity: picture.investments.nextMaturity
              ? {
                  label: picture.investments.nextMaturity.label,
                  maturesAt: picture.investments.nextMaturity.maturesAt,
                  amount: formatMoney(
                    picture.investments.nextMaturity.principalMinor,
                    picture.investments.nextMaturity.currency,
                  ),
                  autoRenew: picture.investments.nextMaturity.autoRenew,
                }
              : null,
          },
          upcoming: picture.upcoming.map((o) => ({
            label: o.label,
            kind: o.kind,
            amount: formatMoney(o.amountMinorCop, base),
            due: o.dueLabel,
          })),
          heroGoal: picture.heroGoal
            ? {
                id: picture.heroGoal.id,
                title: picture.heroGoal.title,
                target: formatMoney(
                  picture.heroGoal.targetAmountMinor,
                  picture.heroGoal.currency,
                ),
                saved: formatMoney(
                  picture.heroGoal.savedMinor,
                  picture.heroGoal.currency,
                ),
                progressPct: Math.round(picture.heroGoal.progress * 100),
                planMonthly:
                  picture.heroGoal.planMonthlyMinor == null
                    ? null
                    : formatMoney(
                        picture.heroGoal.planMonthlyMinor,
                        picture.heroGoal.currency,
                      ),
                deadline: picture.heroGoal.deadline,
              }
            : null,
          activeGoals: picture.activeGoals.map((g) => ({
            id: g.id,
            title: g.title,
            target: formatMoney(g.targetAmountMinor, g.currency),
            saved: formatMoney(g.savedMinor, g.currency),
            progressPct: Math.round(g.progress * 100),
            planMonthly:
              g.planMonthlyMinor == null
                ? null
                : formatMoney(g.planMonthlyMinor, g.currency),
            deadline: g.deadline,
          })),
          activeGoalsCount: picture.activeGoals.length,
          hasIncome: picture.hasIncome,
          hasAnyData: picture.hasAnyData,
        },
      };
    }
    case "listDebts": {
      const [debts, accounts] = await Promise.all([
        listActiveDebts(),
        listBankAccounts(),
      ]);
      const strategies: Record<
        string,
        import("../types").PaymentStrategy | null
      > = {};
      for (const acc of accounts) {
        for (const inst of acc.instruments) {
          if (inst.kind === "credit") {
            strategies[inst.id] = inst.paymentStrategy;
          }
        }
      }
      return {
        ok: true,
        data: debts.map((d) => ({
          id: d.id,
          label: d.label,
          kind: d.kind,
          balance: formatMoney(d.balanceMinor, d.currency),
          balanceMinor: d.balanceMinor,
          originalBalance:
            d.originalBalanceMinor == null
              ? null
              : formatMoney(d.originalBalanceMinor, d.currency),
          originalBalanceMinor: d.originalBalanceMinor,
          paymentsCount: d.paymentsCount,
          paidTotal:
            d.paidTotalMinor > 0
              ? formatMoney(d.paidTotalMinor, d.currency)
              : null,
          paidTotalMinor: d.paidTotalMinor,
          currency: d.currency,
          minPayment:
            d.minPaymentMinor == null
              ? null
              : formatMoney(d.minPaymentMinor, d.currency),
          minPaymentMinor: d.minPaymentMinor,
          /** null = desconocida. 0 en credit_card es válido (extracto / paga el total). */
          minPaymentMissing: d.minPaymentMinor == null,
          dueDay: d.dueDay,
          interestNote: d.interestNote,
          paysInFull: paysInFull(d.interestNote),
          isTransactor: isDebtTransactor(d, strategies),
          instrumentId: d.instrumentId,
          satisfiedThisMonth: d.satisfiedMonth != null,
          lastPaidAt: d.lastPaidAt,
        })),
      };
    }
    case "getDebtFreeProjection": {
      const [debts, accounts] = await Promise.all([
        listActiveDebts(),
        listBankAccounts(),
      ]);
      const strategies: Record<string, PaymentStrategy | null> = {};
      for (const acc of accounts) {
        for (const inst of acc.instruments) {
          if (inst.kind === "credit") strategies[inst.id] = inst.paymentStrategy;
        }
      }
      const projection = projectDebtFree(debts, new Date(), strategies);
      if (projection.status === "ok") {
        return {
          ok: true,
          data: {
            status: "ok",
            months: projection.months,
            month: projection.month,
            monthLabel: formatDebtFreeMonth(projection.month),
            assumption:
              "Ritmo actual: cada deuda paga solo su cuota mínima/fija, en su propia moneda. Tarjetas con 'paga el total cada mes' se liquidan con el próximo pago. Abonos extra adelantan la fecha.",
            perDebt: projection.perDebt,
          },
        };
      }
      return { ok: true, data: projection };
    }
    case "getPaymentPlan": {
      const plan = await loadPaymentPlanSnapshot();
      if (plan.status === "ok") {
        return {
          ok: true,
          data: {
            status: "ok",
            mode: plan.mode,
            lockedAt: plan.lockedAt,
            needsRecalc: plan.needsRecalc,
            priorityDebtIds: plan.priorityDebtIds,
            livingBufferCop: plan.livingBufferCop,
            livingBufferIsDefault: plan.livingBufferIsDefault,
            attackBudgetCop: plan.attackBudgetCop,
            incomeCop: plan.incomeCop,
            obligationsCop: plan.obligationsCop,
            committedGoalsCop: plan.committedGoalsCop,
            freeAfterObligationsCop: plan.freeAfterObligationsCop,
            freeForAttackCop: plan.freeForAttackCop,
            leftoverCop: plan.leftoverCop,
            note:
              "CRITICO: getMoneyPicture.freeThisMonthCop es ANTES del plan (solo mins). leftoverCop / livingBufferCop es lo que queda PARA VIVIR tras el plan. NUNCA digas que tiene freeThisMonth libre para comida si leftoverCop es menor — cita leftoverCop. attackBudgetCop = lo que va a abonos extra. Default reserva 50% para vivir si livingBufferIsDefault.",
            allocations: plan.allocations.map((a) => ({
              debtId: a.debtId,
              label: a.label,
              amount: formatMoney(a.amountMinor, a.currency),
              amountMinor: a.amountMinor,
              currency: a.currency,
              extraMinor: a.extraMinor,
              reason: a.reasonLabel,
              months: a.months,
            })),
            months: plan.months,
            month: plan.month,
            monthLabel: plan.monthLabel,
            monthsSaved: plan.monthsSaved,
            goalSuggestion: plan.goalSuggestion
              ? {
                  goalId: plan.goalSuggestion.goal.id,
                  title: plan.goalSuggestion.goal.title,
                  amountCop: plan.goalSuggestion.amountCop,
                  amount: formatMoney(plan.goalSuggestion.amountCop, "COP"),
                }
              : null,
            realDeviation: plan.realDeviation,
          },
        };
      }
      return { ok: true, data: plan };
    }
    case "listDebtPayments": {
      const ref =
        typeof args.debtId === "string" ? args.debtId.trim() : "";
      if (!ref) return { ok: false, error: "debtId es obligatorio" };
      const debt = await findDebt(ref);
      if (!debt) {
        return {
          ok: false,
          error: "Deuda no encontrada. Usa id o nombre de listDebts.",
        };
      }
      const payments = await listDebtPayments(debt.id);
      return {
        ok: true,
        data: {
          debtId: debt.id,
          label: debt.label,
          paymentsCount: payments.length,
          payments: payments.map((p) => ({
            id: p.id,
            periodMonth: p.periodMonth,
            paidAt: p.paidAt,
            amount:
              p.amountMinor == null
                ? null
                : formatMoney(p.amountMinor, p.currency),
            amountMinor: p.amountMinor,
            currency: p.currency,
            note: p.note,
            source: p.source,
          })),
        },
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
          nextCharge: s.nextCharge,
          satisfiedThisMonth: s.satisfiedMonth != null,
          satisfiedAt: s.satisfiedAt,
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
          kind: i.kind,
          amount: formatMoney(i.amountMinor, i.currency),
          amountMinor: i.amountMinor,
          currency: i.currency,
          frequency: i.frequency,
          certainty: i.certainty,
          dueDay: i.dueDay,
        })),
      };
    }
    case "listGoals": {
      const goals = await listGoals();
      return {
        ok: true,
        data: goals.map((g) => ({
          id: g.id,
          title: g.title,
          target: formatMoney(g.targetAmountMinor, g.currency),
          targetAmountMinor: g.targetAmountMinor,
          saved: formatMoney(g.savedMinor, g.currency),
          savedMinor: g.savedMinor,
          remainingMinor: Math.max(g.targetAmountMinor - g.savedMinor, 0),
          currency: g.currency,
          planMonthly:
            g.planMonthlyMinor == null
              ? null
              : formatMoney(g.planMonthlyMinor, g.currency),
          planMonthlyMinor: g.planMonthlyMinor,
          deadline: g.deadline,
          status: g.status,
        })),
      };
    }
    case "listInvestments": {
      const investments = await listActiveInvestments();
      return {
        ok: true,
        data: investments.map((i) => ({
          id: i.id,
          label: i.label,
          kind: i.kind,
          provider: i.provider,
          principal: formatMoney(i.principalMinor, i.currency),
          principalMinor: i.principalMinor,
          currency: i.currency,
          annualRatePct:
            i.annualRateBp == null ? null : i.annualRateBp / 100,
          openedAt: i.openedAt,
          maturesAt: i.maturesAt,
          autoRenew: i.autoRenew,
          liquid: i.kind === "savings_pocket",
        })),
      };
    }
    case "listAccounts": {
      const accounts = await listBankAccounts();
      return {
        ok: true,
        data: accounts.map((a) => ({
          id: a.id,
          institution: a.institution,
          label: a.label,
          currency: a.currency,
          instruments: a.instruments.map((i) => ({
            id: i.id,
            kind: i.kind,
            label: i.label,
            last4: i.last4,
            balance:
              i.balanceMinor == null
                ? null
                : formatMoney(i.balanceMinor, a.currency),
            balanceMinor: i.balanceMinor,
            balanceUpdatedAt: i.balanceUpdatedAt,
            countsAsLiquidity: i.kind !== "credit",
            debtToDate: i.kind === "credit",
            paymentDueDay: i.paymentDueDay,
            statementCloseDay: i.statementCloseDay,
            productLabel: i.productLabel,
            productContext: i.productContext,
            paymentStrategy: i.paymentStrategy,
          })),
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
      const summaryNorm = summary.trim();
      const rationaleNorm = rationale.trim();
      if (
        rationaleNorm.toLowerCase() === summaryNorm.toLowerCase() ||
        rationaleNorm.length < 12
      ) {
        return {
          ok: false,
          error:
            "rationale debe ser distinto del summary y explicar el porqué en al menos una frase útil (aparece en ¿Por qué?).",
        };
      }
      const rec = await createRecommendation({
        conversationId: ctx.conversationId,
        type,
        summary: summaryNorm,
        rationale: rationaleNorm,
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
            const canon = await canonicalizeMutation(action, summaryNorm);
            if (canon.ok) {
              const pending = makePendingChange({
                summary: summaryNorm,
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
      const canon = await canonicalizeMutation(action, summary);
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
    case "calculate": {
      const expression =
        typeof args.expression === "string" ? args.expression.trim() : "";
      if (!expression) return { ok: false, error: "expression es obligatoria" };
      try {
        return { ok: true, data: await calculate(expression) };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Expresión inválida",
        };
      }
    }
    case "dateMath": {
      try {
        return {
          ok: true,
          data: dateMath(args as Parameters<typeof dateMath>[0]),
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Cuenta de fechas inválida",
        };
      }
    }
    case "getExchangeRates": {
      try {
        const { rates, live } = await getRatesWithCache();
        return {
          ok: true,
          data: {
            live,
            rates: rates.map((r) => ({
              pair: r.pair,
              rate: r.rate,
              asOf: r.asOf,
              source: r.source,
            })),
            note: live
              ? "Tasas en vivo, ya guardadas en el ledger local."
              : "Sin internet: usé las últimas tasas guardadas.",
          },
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "No pude consultar tasas",
        };
      }
    }
    case "webSearch": {
      const query = typeof args.query === "string" ? args.query.trim() : "";
      if (!query) return { ok: false, error: "query es obligatoria" };
      try {
        return { ok: true, data: await webSearch(query) };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Búsqueda falló",
        };
      }
    }
    case "fetchUrl": {
      const url = typeof args.url === "string" ? args.url.trim() : "";
      if (!url) return { ok: false, error: "url es obligatoria" };
      try {
        return { ok: true, data: await fetchUrl(url) };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "No pude leer la URL",
        };
      }
    }
    default:
      return { ok: false, error: `Tool desconocida: ${name}` };
  }
}
