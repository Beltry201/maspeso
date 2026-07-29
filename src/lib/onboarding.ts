import type { PendingChange } from "./agent/mutations";
import { hasUsableLlm } from "./agent/models";
import {
  buildFotoChatBlock,
  type ChatBlock,
} from "./chat-blocks";
import {
  archiveDebt,
  createDebt,
  createGoal,
  createIncome,
  createSubscription,
  deactivateSubscription,
  getDebt,
  getSubscription,
  listActiveDebts,
  listActiveSubscriptions,
  loadProfile,
  updateCashOnHand,
  updateDebt,
  updatePrimaryIncome,
  updateProfilePersona,
  updateSubscription,
} from "./ledger";
import { formatMoney } from "./money";
import { parseAmountToMinor } from "./parse-amount";
import type { AgentTone, DebtKind, IncomeFrequency } from "./types";

export type ChatRole = "assistant" | "user";

export type ChatMessageMeta = {
  recommendationIds?: string[];
  /** Cambios propuestos por el LLM; requieren Aplicar. */
  pendingChanges?: PendingChange[];
  /** Bloques visuales (guías, foto que se arma). */
  blocks?: ChatBlock[];
  /** Documentos adjuntos al mensaje (sin base64; solo texto extraído). */
  attachments?: Array<{
    fileName: string;
    kind: "csv" | "xlsx" | "pdf" | "image" | "other";
    text?: string;
  }>;
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  body: string;
  meta?: ChatMessageMeta;
};

export type Chip = { id: string; label: string; value: string };

export type OnboardingStep =
  | "persona_name"
  | "persona_tone"
  | "persona_intention"
  | "llm_ask"
  | "llm_wait"
  | "income_amount"
  | "income_frequency"
  | "debt_ask"
  | "debt_label"
  | "debt_balance"
  | "debt_min"
  | "debt_due"
  | "debt_another_ask"
  | "rent_ask"
  | "rent_amount"
  | "sub_ask"
  | "sub_label"
  | "sub_amount"
  | "sub_another"
  | "cash_ask"
  | "goal_ask"
  | "goal_title"
  | "goal_amount"
  | "goal_deadline"
  | "movement_ask"
  | "movement_wait"
  | "menu"
  | "edit_income"
  | "edit_cash"
  | "manage_debt"
  | "manage_sub"
  | "pick_debt"
  | "pick_sub"
  | "edit_debt_what"
  | "edit_debt_balance"
  | "edit_debt_min"
  | "edit_debt_label"
  | "confirm_delete_debt"
  | "edit_sub_what"
  | "edit_sub_amount"
  | "edit_sub_label"
  | "confirm_delete_sub"
  | "done";

export type OnboardingState = {
  step: OnboardingStep;
  draft: {
    source?: "onboarding" | "menu";
    incomeAmountMinor?: number;
    incomeFrequency?: IncomeFrequency;
    debtLabel?: string;
    debtBalanceMinor?: number;
    debtKind?: DebtKind;
    /** Deudas ya creadas en este onboarding (máx. 3). */
    debtCount?: number;
    /** Id de la deuda recién creada (para dueDay). */
    lastDebtId?: string;
    subLabel?: string;
    /** Acto 1 — persona (se guarda al cerrar el acto). */
    personaName?: string;
    personaTone?: AgentTone;
    personaIntention?: string;
    /** Acto 4 — meta opcional. */
    goalTitle?: string;
    goalAmountMinor?: number;
    /** Intentos de parse fallidos en el paso actual (salida por chips al 2.º). */
    parseAttempts?: number;
    /** Entidad elegida para editar/quitar */
    targetId?: string;
    targetLabel?: string;
    intent?: "edit" | "remove";
  };
  inputMode: "text" | "chips" | "none";
  chips: Chip[];
  placeholder: string;
};

/** Actos del onboarding — para el indicador de progreso del panel. */
export const ONBOARDING_ACTS = [
  { id: "persona", label: "Tú" },
  { id: "agent", label: "Agente" },
  { id: "foto", label: "Tu foto" },
  { id: "extras", label: "Extras" },
] as const;

const ACT_BY_STEP: Partial<Record<OnboardingStep, number>> = {
  persona_name: 0,
  persona_tone: 0,
  persona_intention: 0,
  llm_ask: 1,
  llm_wait: 1,
  income_amount: 2,
  income_frequency: 2,
  debt_ask: 2,
  debt_label: 2,
  debt_balance: 2,
  debt_min: 2,
  debt_due: 2,
  debt_another_ask: 2,
  rent_ask: 2,
  rent_amount: 2,
  sub_ask: 2,
  sub_label: 2,
  sub_amount: 2,
  sub_another: 2,
  cash_ask: 2,
  goal_ask: 3,
  goal_title: 3,
  goal_amount: 3,
  goal_deadline: 3,
  movement_ask: 3,
  movement_wait: 3,
};

/** Índice del acto en curso, o null fuera del onboarding (menú, ediciones). */
export function onboardingActIndex(state: OnboardingState): number | null {
  if ((state.draft.source ?? "onboarding") !== "onboarding") return null;
  return ACT_BY_STEP[state.step] ?? null;
}

const FLOW_KEY = "maspeso.agent.flow";

export function saveFlowState(state: OnboardingState): void {
  try {
    localStorage.setItem(FLOW_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function loadFlowState(): OnboardingState | null {
  try {
    const raw = localStorage.getItem(FLOW_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OnboardingState;
  } catch {
    return null;
  }
}

export function clearFlowState(): void {
  try {
    localStorage.removeItem(FLOW_KEY);
  } catch {
    /* ignore */
  }
}

export function initialOnboarding(): {
  state: OnboardingState;
  messages: ChatMessage[];
} {
  return {
    state: {
      step: "persona_name",
      draft: { source: "onboarding" },
      inputMode: "text",
      chips: [{ id: "skip", label: "Saltar", value: "skip" }],
      placeholder: "Tu nombre",
    },
    messages: [
      assistant(
        "Hola. Soy tu agente — te ayudo a ver tu plata clara y a decidir qué mover primero.",
      ),
      assistant(
        "Esto es una conversación, no un formulario. Primero: ¿cómo te llamo?",
      ),
    ],
  };
}

/**
 * Reacción al guardar Conexiones durante el acto 2 — sin bubble de usuario.
 * El chat la dispara cuando detecta LLM usable estando en llm_ask/llm_wait.
 */
export function llmConnectedResult(): {
  state: OnboardingState;
  messages: ChatMessage[];
} {
  const next = goIncome([]);
  return {
    state: next.state,
    messages: [
      assistant("Vi que guardaste tu conexión — ya tengo cerebro. Sigamos."),
      ...next.replies,
    ],
  };
}

/** Acciones del menú scripted (chips). Cualquier otro texto va al LLM. */
export const MENU_CHIP_VALUES = new Set([
  "edit_income",
  "edit_cash",
  "manage_debt",
  "manage_sub",
  "close",
  "diagnose",
]);

export function menuState(
  intro?: string,
): { state: OnboardingState; messages: ChatMessage[] } {
  // Solo emite mensaje si hay intro concreto (ej. "Liquidez guardada").
  // Chips + placeholder bastan para el menú silencioso — no fillers al abrir.
  const messages: ChatMessage[] = intro ? [assistant(intro)] : [];
  return {
    state: {
      step: "menu",
      draft: {},
      inputMode: "text",
      // Menú base reducido; ingreso/suscripciones siguen vía texto libre.
      chips: [
        {
          id: "diagnose",
          label: "Diagnóstico",
          value: "diagnose",
        },
        { id: "goal", label: "Nueva meta", value: "new_goal" },
        { id: "cash", label: "Actualizar liquidez", value: "edit_cash" },
        { id: "debt", label: "Deudas", value: "manage_debt" },
      ],
      placeholder: "¿Me alcanza este mes?",
    },
    messages,
  };
}

export type StepResult = {
  state: OnboardingState;
  replies: ChatMessage[];
  refreshed: boolean;
  closePanel?: boolean;
  /** Deep link: abrir Ajustes en una sección (el hilo no se pierde). */
  openSettings?: "connections" | "integrations";
  /** Deep link: abrir el importador de extractos. */
  openImport?: boolean;
  /** Graduación con LLM conectado → el chat corre el diagnóstico auto. */
  graduate?: boolean;
};

function assistant(body: string, meta?: ChatMessageMeta): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    body,
    ...(meta ? { meta } : {}),
  };
}

async function replyWithFoto(
  replies: ChatMessage[],
  note: string,
  highlight: string,
): Promise<ChatMessage[]> {
  const block = await buildFotoChatBlock(highlight);
  return [...replies, assistant(note, { blocks: [block] })];
}

function user(body: string): ChatMessage {
  return { id: crypto.randomUUID(), role: "user", body };
}

export async function advanceOnboarding(
  state: OnboardingState,
  rawInput: string,
): Promise<StepResult> {
  const text = rawInput.trim();
  const replies: ChatMessage[] = [user(displayLabel(text, state))];

  // Cancelar → menú (solo si el paso ofrece el chip; no confunde con texto libre).
  if (
    text === "cancel" &&
    state.chips.some((c) => c.value === "cancel")
  ) {
    const menu = menuState("Ok, cancelado. ¿Qué quieres hacer?");
    return {
      state: menu.state,
      replies: [...replies, ...menu.messages],
      refreshed: false,
    };
  }

  switch (state.step) {
    // ---------- Acto 1 — Quién eres ----------

    case "persona_name": {
      if (text === "skip") {
        return goLlmAsk(
          [
            ...replies,
            assistant("Sin drama — lo afinas cuando quieras en Ajustes → Tú."),
          ],
          state.draft,
        );
      }
      if (text.length < 2) {
        replies.push(assistant('Un nombre corto basta, o toca "Saltar".'));
        return { state, replies, refreshed: false };
      }
      return {
        state: {
          step: "persona_tone",
          draft: { ...state.draft, personaName: text },
          inputMode: "chips",
          chips: [
            { id: "direct", label: "Directo, sin rodeos", value: "direct" },
            { id: "balanced", label: "Equilibrado", value: "balanced" },
            { id: "soft", label: "Más suave", value: "soft" },
          ],
          placeholder: "",
        },
        replies: [
          ...replies,
          assistant(
            `Un gusto, ${text}. ¿Cómo prefieres que te hable de tu plata?`,
          ),
        ],
        refreshed: false,
      };
    }

    case "persona_tone": {
      if (!["direct", "balanced", "soft"].includes(text)) {
        replies.push(assistant("Elige una de las opciones."));
        return { state, replies, refreshed: false };
      }
      return {
        state: {
          step: "persona_intention",
          draft: { ...state.draft, personaTone: text as AgentTone },
          inputMode: "text",
          chips: [{ id: "skip", label: "Saltar", value: "skip" }],
          placeholder: "Ej. salir de deudas, ahorrar para viajar",
        },
        replies: [
          ...replies,
          assistant(
            "¿Qué quieres lograr con tu plata? Una frase basta — me sirve para priorizar por ti.",
          ),
        ],
        refreshed: false,
      };
    }

    case "persona_intention": {
      const draft = { ...state.draft };
      if (text !== "skip") {
        if (text.length < 3) {
          replies.push(assistant('Una frase corta, o toca "Saltar".'));
          return { state, replies, refreshed: false };
        }
        draft.personaIntention = text;
      }
      await savePersona(draft);
      const eco = draft.personaIntention
        ? `Anotado: "${draft.personaIntention}". Lo tendré presente en cada recomendación.`
        : "Listo.";
      return goLlmAsk([...replies, assistant(eco)], draft);
    }

    // ---------- Acto 2 — Conectar el agente ----------

    case "llm_ask": {
      if (text === "connect") {
        return {
          state: {
            step: "llm_wait",
            draft: state.draft,
            inputMode: "chips",
            chips: llmWaitChips(),
            placeholder: "",
          },
          replies: [
            ...replies,
            assistant(
              "Te abrí Conexiones. Elige un proveedor, pega la clave (API key) y guarda — luego vuelve aquí.",
              {
                blocks: [{ type: "setup_guide", guide: "llm_key" }],
              },
            ),
          ],
          refreshed: false,
          openSettings: "connections",
        };
      }
      if (text === "skip") {
        return goIncome([
          ...replies,
          assistant(
            "Puedo armar tu foto base sin IA. El diagnóstico y los extractos inteligentes quedan para cuando conectes (Ajustes → Conexiones).",
          ),
        ]);
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    case "llm_wait": {
      if (text === "connect") {
        return {
          state,
          replies: [
            ...replies,
            assistant("Te abrí Conexiones de nuevo — guarda la key y vuelve."),
          ],
          refreshed: false,
          openSettings: "connections",
        };
      }
      if (text === "yes") {
        if (hasUsableLlm()) {
          return goIncome([
            ...replies,
            assistant("Conexión lista — ya tengo cerebro. Sigamos."),
          ]);
        }
        replies.push(
          assistant(
            'Mmm, aún no veo la conexión. Guarda la key en Conexiones y toca "Ya conecté".',
          ),
        );
        return { state, replies, refreshed: false };
      }
      if (text === "skip") {
        return goIncome([
          ...replies,
          assistant(
            "Sin afán — seguimos sin IA por ahora. Cuando conectes, el diagnóstico te espera.",
          ),
        ]);
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    // ---------- Acto 3 — Foto base ----------

    case "income_amount": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        return amountParseFail(state, replies, "2.500.000");
      }
      return {
        state: {
          step: "income_frequency",
          draft: {
            ...state.draft,
            incomeAmountMinor: amount,
            parseAttempts: undefined,
          },
          inputMode: "chips",
          chips: freqChips(),
          placeholder: "",
        },
        replies: [...replies, assistant("¿Cada cuánto te llega?")],
        refreshed: false,
      };
    }

    case "income_frequency": {
      const freq = text as IncomeFrequency;
      if (!["monthly", "biweekly", "weekly"].includes(freq)) {
        replies.push(assistant("Elige una de las opciones."));
        return { state, replies, refreshed: false };
      }
      await createIncome({
        label: "Ingreso principal",
        kind: "salary",
        amountMinor: state.draft.incomeAmountMinor!,
        currency: "COP",
        frequency: freq,
        certainty: "certain",
      });
      const freqLabel =
        freq === "monthly" ? "mes" : freq === "biweekly" ? "quincena" : "semana";
      return {
        state: {
          step: "debt_ask",
          draft: { ...state.draft, incomeFrequency: freq },
          inputMode: "chips",
          chips: yesNo("Sí, tengo", "No por ahora"),
          placeholder: "",
        },
        replies: await replyWithFoto(
          replies,
          `Listo: ingreso ${formatMoney(state.draft.incomeAmountMinor!)} por ${freqLabel}. ¿Tienes alguna deuda grande (tarjeta, ICETEX, préstamo)?`,
          "Ingreso",
        ),
        refreshed: true,
      };
    }

    case "debt_ask": {
      if (text === "no") return goRent(state, replies, true);
      if (text !== "yes") {
        replies.push(assistant("¿Sí o no? Usa los botones."));
        return { state, replies, refreshed: false };
      }
      return startDebtCapture(state, replies, false);
    }

    case "debt_label": {
      if (text.length < 2) {
        replies.push(assistant("Ponle un nombre corto."));
        return { state, replies, refreshed: false };
      }
      const kind = inferDebtKind(text);
      const fromMenu = state.draft.source === "menu";
      return {
        state: {
          step: "debt_balance",
          draft: { ...state.draft, debtLabel: text, debtKind: kind },
          inputMode: "text",
          chips: fromMenu ? [cancelChip()] : [],
          placeholder: "Saldo aproximado, ej. 4.200.000",
        },
        replies: [...replies, assistant(`¿Cuánto debes más o menos en ${text}?`)],
        refreshed: false,
      };
    }

    case "debt_balance": {
      const balance = parseAmountToMinor(text, "COP");
      if (balance == null || balance <= 0) {
        return amountParseFail(state, replies, "4.200.000");
      }
      const fromMenu = state.draft.source === "menu";
      return {
        state: {
          step: "debt_min",
          draft: {
            ...state.draft,
            debtBalanceMinor: balance,
            parseAttempts: undefined,
          },
          inputMode: "text",
          chips: [
            { id: "skip", label: "No la sé", value: "skip" },
            ...(fromMenu ? [cancelChip()] : []),
          ],
          placeholder: "Cuota o mínimo, ej. 350.000",
        },
        replies: [
          ...replies,
          assistant(
            `Saldo ${formatMoney(balance)}. ¿Cuánto pagas al mes (cuota, mínimo o lo que piensas pagar este mes)? Si no sabes, dime y estimamos.`,
          ),
        ],
        refreshed: false,
      };
    }

    case "debt_min": {
      let minPayment: number | null = null;
      if (text !== "skip") {
        minPayment = parseAmountToMinor(text, "COP");
        if (minPayment == null || minPayment <= 0) {
          replies.push(
            assistant('Monto inválido. Escribe la cuota o toca "No la sé".'),
          );
          return { state, replies, refreshed: false };
        }
      }
      const debt = await createDebt({
        label: state.draft.debtLabel!,
        kind: state.draft.debtKind ?? "other",
        balanceMinor: state.draft.debtBalanceMinor!,
        currency: "COP",
        minPaymentMinor: minPayment,
      });
      const note = minPayment
        ? "Deuda registrada."
        : "Deuda registrada; estimaré un pago mínimo para la foto.";
      const nextDraft = {
        ...state.draft,
        debtCount: (state.draft.debtCount ?? 0) + 1,
        lastDebtId: debt.id,
        debtLabel: undefined,
        debtBalanceMinor: undefined,
        debtKind: undefined,
        parseAttempts: undefined,
      };
      const withFoto = await replyWithFoto(
        replies,
        note,
        debt.label,
      );
      // Solo el onboarding inicial sigue el loop; menú vuelve al menú.
      if (state.draft.source === "onboarding") {
        if (debt.kind === "credit_card") {
          return {
            state: {
              step: "debt_due",
              draft: nextDraft,
              inputMode: "text",
              chips: [{ id: "skip", label: "No lo sé", value: "skip" }],
              placeholder: "Día del mes, ej. 10",
            },
            replies: [
              ...withFoto,
              assistant(
                "¿Qué día del mes vence el pago de esa tarjeta? (1–31)",
              ),
            ],
            refreshed: true,
          };
        }
        return afterDebtSaved(
          { ...state, draft: nextDraft },
          withFoto,
        );
      }
      const menu = menuState(note);
      return {
        state: menu.state,
        replies: [...withFoto, ...menu.messages],
        refreshed: true,
      };
    }

    case "debt_due": {
      let dueDay: number | null = null;
      if (text !== "skip") {
        dueDay = parseDueDay(text);
        if (dueDay == null) {
          replies.push(
            assistant(
              'Día entre 1 y 31, o toca "No lo sé".',
            ),
          );
          return { state, replies, refreshed: false };
        }
      }
      if (state.draft.lastDebtId && dueDay != null) {
        await updateDebt(state.draft.lastDebtId, { dueDay });
      }
      const eco =
        dueDay != null
          ? `Anoté vencimiento el día ${dueDay}.`
          : "Sin día de pago por ahora.";
      return afterDebtSaved(
        state,
        [...replies, assistant(eco)],
      );
    }

    case "debt_another_ask": {
      if (text === "no") {
        return goRent(state, replies, true);
      }
      if (text !== "yes") {
        replies.push(assistant("¿Sí o no? Usa los botones."));
        return { state, replies, refreshed: false };
      }
      const count = state.draft.debtCount ?? 0;
      if (count >= MAX_ONBOARDING_DEBTS) {
        return goRent(
          state,
          [
            ...replies,
            assistant(
              "Con esas deudas basta por ahora — el resto lo sumamos después desde el menú.",
            ),
          ],
          true,
        );
      }
      return startDebtCapture(state, replies, false);
    }

    case "rent_ask": {
      if (text === "no") return goSubAsk(replies, true);
      if (text !== "yes") {
        replies.push(assistant("¿Sí o no?"));
        return { state, replies, refreshed: false };
      }
      return {
        state: {
          step: "rent_amount",
          draft: state.draft,
          inputMode: "text",
          chips: [],
          placeholder: "Ej. 1.200.000",
        },
        replies: [
          ...replies,
          assistant("¿Cuánto es el arriendo (o el fijo más grande) al mes?"),
        ],
        refreshed: false,
      };
    }

    case "rent_amount": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        return amountParseFail(state, replies, "1.200.000");
      }
      await createSubscription({
        label: "Arriendo",
        amountMinor: amount,
        currency: "COP",
        cycle: "monthly",
      });
      return goSubAsk(
        await replyWithFoto(
          replies,
          `Arriendo ${formatMoney(amount)}/mes sumado a tus fijos.`,
          "Arriendo",
        ),
        true,
      );
    }

    case "sub_ask": {
      if (text === "no") return goCash(replies, true);
      if (text !== "yes") {
        replies.push(assistant("¿Sí o no?"));
        return { state, replies, refreshed: false };
      }
      return startSubCapture(replies, false);
    }

    case "sub_label": {
      if (text.length < 2) {
        replies.push(assistant("Nombre corto, ej. Netflix."));
        return { state, replies, refreshed: false };
      }
      const fromMenu = state.draft.source === "menu";
      return {
        state: {
          step: "sub_amount",
          draft: { ...state.draft, subLabel: text },
          inputMode: "text",
          chips: fromMenu ? [cancelChip()] : [],
          placeholder: "Ej. 27.900",
        },
        replies: [...replies, assistant(`¿Cuánto pagas al mes por ${text}?`)],
        refreshed: false,
      };
    }

    case "sub_amount": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        return amountParseFail(state, replies, "27.900");
      }
      await createSubscription({
        label: state.draft.subLabel!,
        amountMinor: amount,
        currency: "COP",
        cycle: "monthly",
      });
      const subNote = `${state.draft.subLabel}: ${formatMoney(amount)}/mes.`;
      if (state.draft.source !== "onboarding") {
        const withFoto = await replyWithFoto(replies, subNote, state.draft.subLabel!);
        const menu = menuState(subNote);
        return {
          state: menu.state,
          replies: [...withFoto, ...menu.messages],
          refreshed: true,
        };
      }
      return {
        state: {
          step: "sub_another",
          draft: {
            ...state.draft,
            subLabel: undefined,
            source: "onboarding",
            parseAttempts: undefined,
          },
          inputMode: "chips",
          chips: yesNo("Otra más", "No, seguimos"),
          placeholder: "",
        },
        replies: [
          ...(await replyWithFoto(
            replies,
            `${subNote} ¿Otra suscripción?`,
            state.draft.subLabel!,
          )),
        ],
        refreshed: true,
      };
    }

    case "sub_another": {
      if (text === "yes") return startSubCapture(replies, true);
      return goCash(replies, true);
    }

    case "cash_ask": {
      if (text === "skip") {
        return goGoalAsk(
          [
            ...replies,
            assistant(
              "Sin liquidez por ahora — cuando la sepas, la sumamos al runway (chip Liquidez en el menú).",
            ),
          ],
          true,
        );
      }
      const cash = parseAmountToMinor(text, "COP");
      if (cash == null || cash < 0) {
        return amountParseFail(state, replies, "800.000");
      }
      await updateCashOnHand(cash, "COP");
      return goGoalAsk(
        [
          ...replies,
          assistant(
            `Liquidez guardada: ${formatMoney(cash)} — ya puedo estimar tu runway.`,
          ),
        ],
        true,
      );
    }

    // ---------- Acto 4 — Meta opcional ----------

    case "goal_ask": {
      if (text === "no") {
        return goMovementAsk(replies, false);
      }
      if (text !== "yes") {
        replies.push(assistant("Elige una de las opciones."));
        return { state, replies, refreshed: false };
      }
      return {
        state: {
          step: "goal_title",
          draft: { source: "onboarding" },
          inputMode: "text",
          chips: [],
          placeholder: "Ej. Colchón de emergencia",
        },
        replies: [...replies, assistant("¿Cómo se llama esa meta?")],
        refreshed: false,
      };
    }

    case "goal_title": {
      if (text.length < 2) {
        replies.push(assistant("Ponle un nombre corto, ej. Colchón o Viaje."));
        return { state, replies, refreshed: false };
      }
      return {
        state: {
          step: "goal_amount",
          draft: { ...state.draft, goalTitle: text },
          inputMode: "text",
          chips: [],
          placeholder: "Ej. 5.000.000",
        },
        replies: [...replies, assistant(`¿Cuánto necesitas para ${text}?`)],
        refreshed: false,
      };
    }

    case "goal_amount": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        return amountParseFail(state, replies, "5.000.000");
      }
      return {
        state: {
          step: "goal_deadline",
          draft: {
            ...state.draft,
            goalAmountMinor: amount,
            parseAttempts: undefined,
          },
          inputMode: "text",
          chips: [{ id: "skip", label: "Sin fecha", value: "skip" }],
          placeholder: "Ej. diciembre 2026",
        },
        replies: [
          ...replies,
          assistant(
            `Target ${formatMoney(amount)}. ¿Para cuándo la quieres?`,
          ),
        ],
        refreshed: false,
      };
    }

    case "goal_deadline": {
      let deadline: string | null = null;
      if (text !== "skip") {
        deadline = parseDeadline(text);
        if (!deadline) {
          replies.push(
            assistant(
              'No entendí la fecha. Prueba "diciembre 2026" o "06/2027", o toca "Sin fecha".',
            ),
          );
          return { state, replies, refreshed: false };
        }
      }
      await createGoal({
        title: state.draft.goalTitle!,
        targetAmountMinor: state.draft.goalAmountMinor!,
        deadline,
      });
      const eco = `Meta creada: ${state.draft.goalTitle} — ${formatMoney(state.draft.goalAmountMinor!)}${
        deadline ? ` para ${formatDeadline(deadline)}` : ""
      }. Ya vive en tu foto.`;
      return goMovementAsk([...replies, assistant(eco)], true);
    }

    // ---------- Acto 5 — Movimiento opcional ----------

    case "movement_ask": {
      if (text === "import") {
        return {
          state: {
            step: "movement_wait",
            draft: { source: "onboarding" },
            inputMode: "chips",
            chips: movementWaitChips(),
            placeholder: "",
          },
          replies: [
            ...replies,
            assistant(
              "Te abrí el importador — trae un Excel, CSV o PDF de tu banco. Cuando confirmes, Movimiento se llena solo.",
            ),
          ],
          refreshed: false,
          openImport: true,
        };
      }
      if (text === "email") {
        return {
          state: {
            step: "movement_wait",
            draft: { source: "onboarding" },
            inputMode: "chips",
            chips: movementWaitChips(),
            placeholder: "",
          },
          replies: [
            ...replies,
            assistant(
              "Te abrí Integraciones. Tu correo no sale de esta máquina: solo leemos la carpeta que tú filtras. Usa una contraseña de aplicación (abajo te dejo el paso a paso).",
              {
                blocks: [
                  {
                    type: "setup_guide",
                    guide: "email_app_password",
                    mailProvider: "auto",
                  },
                ],
              },
            ),
          ],
          refreshed: false,
          openSettings: "integrations",
        };
      }
      if (text === "skip") {
        return graduateResult(
          [
            ...replies,
            assistant(
              "Sin problema — puedes traer extractos o conectar el correo cuando quieras, desde Movimiento.",
            ),
          ],
          false,
        );
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    case "movement_wait": {
      if (text === "done") {
        return graduateResult(replies, true);
      }
      if (text === "skip") {
        return graduateResult(
          [...replies, assistant("Ok, lo dejamos para después.")],
          false,
        );
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    case "menu": {
      if (text === "close") {
        return {
          state: { ...state, inputMode: "none", chips: [], step: "done" },
          replies: [...replies, assistant("Mira la foto. Cuando quieras afinar, aquí estoy.")],
          refreshed: false,
          closePanel: true,
        };
      }
      if (text === "edit_income") {
        return {
          state: {
            step: "edit_income",
            draft: {},
            inputMode: "text",
            chips: [cancelChip()],
            placeholder: "Nuevo monto mensual, ej. 3.000.000",
          },
          replies: [
            ...replies,
            assistant("¿Cuál es el nuevo monto de tu ingreso principal (mensual)?"),
          ],
          refreshed: false,
        };
      }
      if (text === "edit_cash") {
        return {
          state: {
            step: "edit_cash",
            draft: {},
            inputMode: "text",
            chips: [
              { id: "skip", label: "Borrar liquidez", value: "clear" },
              cancelChip(),
            ],
            placeholder: "Ej. 1.200.000",
          },
          replies: [
            ...replies,
            assistant("¿Cuánto tienes a mano ahora (cuenta + efectivo)?"),
          ],
          refreshed: false,
        };
      }
      if (text === "manage_debt") {
        return {
          state: {
            step: "manage_debt",
            draft: { source: "menu" },
            inputMode: "chips",
            chips: [
              { id: "add", label: "Sumar", value: "add" },
              { id: "edit", label: "Editar", value: "edit" },
              { id: "remove", label: "Quitar", value: "remove" },
              { id: "back", label: "Volver", value: "back" },
            ],
            placeholder: "",
          },
          replies: [...replies, assistant("¿Qué haces con tus deudas?")],
          refreshed: false,
        };
      }
      if (text === "manage_sub") {
        return {
          state: {
            step: "manage_sub",
            draft: { source: "menu" },
            inputMode: "chips",
            chips: [
              { id: "add", label: "Sumar", value: "add" },
              { id: "edit", label: "Editar", value: "edit" },
              { id: "remove", label: "Quitar", value: "remove" },
              { id: "back", label: "Volver", value: "back" },
            ],
            placeholder: "",
          },
          replies: [...replies, assistant("¿Qué haces con tus suscripciones?")],
          refreshed: false,
        };
      }
      // Compat con chips viejos en localStorage / historial
      if (text === "add_debt") {
        return startDebtCapture(
          { ...state, draft: { source: "menu" } },
          replies,
          false,
        );
      }
      if (text === "add_sub") {
        return startSubCapture(replies, false, "menu");
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    case "manage_debt": {
      if (text === "back") {
        const menu = menuState();
        return {
          state: menu.state,
          replies: [...replies, ...menu.messages],
          refreshed: false,
        };
      }
      if (text === "add") {
        return startDebtCapture(
          { ...state, draft: { source: "menu" } },
          replies,
          false,
        );
      }
      if (text === "edit" || text === "remove") {
        return pickDebt(replies, text);
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    case "manage_sub": {
      if (text === "back") {
        const menu = menuState();
        return {
          state: menu.state,
          replies: [...replies, ...menu.messages],
          refreshed: false,
        };
      }
      if (text === "add") {
        return startSubCapture(replies, false, "menu");
      }
      if (text === "edit" || text === "remove") {
        return pickSub(replies, text);
      }
      replies.push(assistant("Elige una de las opciones."));
      return { state, replies, refreshed: false };
    }

    case "pick_debt": {
      if (text === "back") {
        return {
          state: {
            step: "manage_debt",
            draft: { source: "menu" },
            inputMode: "chips",
            chips: manageActionChips(),
            placeholder: "",
          },
          replies: [...replies, assistant("¿Qué haces con tus deudas?")],
          refreshed: false,
        };
      }
      const debt = await getDebt(text);
      if (!debt) {
        replies.push(assistant("No encontré esa deuda. Elige de la lista."));
        return { state, replies, refreshed: false };
      }
      if (state.draft.intent === "remove") {
        return {
          state: {
            step: "confirm_delete_debt",
            draft: {
              source: "menu",
              targetId: debt.id,
              targetLabel: debt.label,
              intent: "remove",
            },
            inputMode: "chips",
            chips: yesNo("Sí, quitar", "Cancelar"),
            placeholder: "",
          },
          replies: [
            ...replies,
            assistant(
              `¿Quito "${debt.label}" de tu foto? (queda archivada, no se borra del historial local)`,
            ),
          ],
          refreshed: false,
        };
      }
      return {
        state: {
          step: "edit_debt_what",
          draft: {
            source: "menu",
            targetId: debt.id,
            targetLabel: debt.label,
            intent: "edit",
          },
          inputMode: "chips",
          chips: [
            { id: "balance", label: "Saldo", value: "balance" },
            { id: "min", label: "Cuota / mínimo", value: "min" },
            { id: "label", label: "Nombre", value: "label" },
            { id: "back", label: "Volver", value: "back" },
          ],
          placeholder: "",
        },
        replies: [
          ...replies,
          assistant(
            `¿Qué ajustamos de ${debt.label}? Ahora: saldo ${formatMoney(debt.balanceMinor)}${
              debt.minPaymentMinor != null
                ? ` · cuota ${formatMoney(debt.minPaymentMinor)}`
                : " · cuota estimada"
            }.`,
          ),
        ],
        refreshed: false,
      };
    }

    case "pick_sub": {
      if (text === "back") {
        return {
          state: {
            step: "manage_sub",
            draft: { source: "menu" },
            inputMode: "chips",
            chips: manageActionChips(),
            placeholder: "",
          },
          replies: [...replies, assistant("¿Qué haces con tus suscripciones?")],
          refreshed: false,
        };
      }
      const sub = await getSubscription(text);
      if (!sub) {
        replies.push(assistant("No encontré esa suscripción. Elige de la lista."));
        return { state, replies, refreshed: false };
      }
      if (state.draft.intent === "remove") {
        return {
          state: {
            step: "confirm_delete_sub",
            draft: {
              source: "menu",
              targetId: sub.id,
              targetLabel: sub.label,
              intent: "remove",
            },
            inputMode: "chips",
            chips: yesNo("Sí, quitar", "Cancelar"),
            placeholder: "",
          },
          replies: [
            ...replies,
            assistant(`¿Quito "${sub.label}" de tus fijos?`),
          ],
          refreshed: false,
        };
      }
      return {
        state: {
          step: "edit_sub_what",
          draft: {
            source: "menu",
            targetId: sub.id,
            targetLabel: sub.label,
            intent: "edit",
          },
          inputMode: "chips",
          chips: [
            { id: "amount", label: "Monto", value: "amount" },
            { id: "label", label: "Nombre", value: "label" },
            { id: "back", label: "Volver", value: "back" },
          ],
          placeholder: "",
        },
        replies: [
          ...replies,
          assistant(
            `¿Qué ajustamos de ${sub.label}? Ahora: ${formatMoney(sub.amountMinor)}/mes.`,
          ),
        ],
        refreshed: false,
      };
    }

    case "edit_debt_what": {
      if (text === "back") {
        return pickDebt(replies, "edit");
      }
      const label = state.draft.targetLabel ?? "la deuda";
      if (text === "balance") {
        return {
          state: {
            ...state,
            step: "edit_debt_balance",
            inputMode: "text",
            chips: [cancelChip()],
            placeholder: "Nuevo saldo, ej. 4.000.000",
          },
          replies: [...replies, assistant(`¿Cuál es el nuevo saldo de ${label}?`)],
          refreshed: false,
        };
      }
      if (text === "min") {
        return {
          state: {
            ...state,
            step: "edit_debt_min",
            inputMode: "text",
            chips: [
              { id: "skip", label: "No la sé", value: "skip" },
              cancelChip(),
            ],
            placeholder: "Cuota o mínimo, ej. 350.000",
          },
          replies: [
            ...replies,
            assistant(`¿Cuál es la nueva cuota/mínimo de ${label}?`),
          ],
          refreshed: false,
        };
      }
      if (text === "label") {
        return {
          state: {
            ...state,
            step: "edit_debt_label",
            inputMode: "text",
            chips: [cancelChip()],
            placeholder: "Nuevo nombre",
          },
          replies: [...replies, assistant("¿Cómo la llamamos ahora?")],
          refreshed: false,
        };
      }
      replies.push(assistant("Elige qué quieres cambiar."));
      return { state, replies, refreshed: false };
    }

    case "edit_debt_balance": {
      const balance = parseAmountToMinor(text, "COP");
      if (balance == null || balance <= 0) {
        replies.push(assistant("Ese saldo no me cuadró."));
        return { state, replies, refreshed: false };
      }
      await updateDebt(state.draft.targetId!, { balanceMinor: balance });
      const menu = menuState(
        `Saldo de ${state.draft.targetLabel} actualizado.`,
      );
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "edit_debt_min": {
      let minPayment: number | null = null;
      if (text !== "skip") {
        minPayment = parseAmountToMinor(text, "COP");
        if (minPayment == null || minPayment <= 0) {
          replies.push(
            assistant('Monto inválido. Escribe la cuota o toca "No la sé".'),
          );
          return { state, replies, refreshed: false };
        }
      }
      await updateDebt(state.draft.targetId!, { minPaymentMinor: minPayment });
      const menu = menuState(
        minPayment
          ? `Cuota de ${state.draft.targetLabel} actualizada.`
          : `Sin cuota fija en ${state.draft.targetLabel}; estimaré el mínimo.`,
      );
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "edit_debt_label": {
      if (text.length < 2) {
        replies.push(assistant("Ponle un nombre corto."));
        return { state, replies, refreshed: false };
      }
      await updateDebt(state.draft.targetId!, { label: text });
      const menu = menuState(`Ahora se llama "${text}".`);
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "confirm_delete_debt": {
      if (text === "no") {
        const menu = menuState("Ok, no toqué nada.");
        return {
          state: menu.state,
          replies: [...replies, ...menu.messages],
          refreshed: false,
        };
      }
      if (text !== "yes") {
        replies.push(assistant("¿Sí o no?"));
        return { state, replies, refreshed: false };
      }
      await archiveDebt(state.draft.targetId!);
      const menu = menuState(
        `"${state.draft.targetLabel}" ya no cuenta en tu foto.`,
      );
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "edit_sub_what": {
      if (text === "back") {
        return pickSub(replies, "edit");
      }
      const label = state.draft.targetLabel ?? "la suscripción";
      if (text === "amount") {
        return {
          state: {
            ...state,
            step: "edit_sub_amount",
            inputMode: "text",
            chips: [cancelChip()],
            placeholder: "Nuevo monto, ej. 27.900",
          },
          replies: [...replies, assistant(`¿Cuánto pagas ahora por ${label}?`)],
          refreshed: false,
        };
      }
      if (text === "label") {
        return {
          state: {
            ...state,
            step: "edit_sub_label",
            inputMode: "text",
            chips: [cancelChip()],
            placeholder: "Nuevo nombre",
          },
          replies: [...replies, assistant("¿Cómo la llamamos ahora?")],
          refreshed: false,
        };
      }
      replies.push(assistant("Elige qué quieres cambiar."));
      return { state, replies, refreshed: false };
    }

    case "edit_sub_amount": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        replies.push(assistant("Ese monto no me cuadró."));
        return { state, replies, refreshed: false };
      }
      await updateSubscription(state.draft.targetId!, { amountMinor: amount });
      const menu = menuState(`Monto de ${state.draft.targetLabel} actualizado.`);
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "edit_sub_label": {
      if (text.length < 2) {
        replies.push(assistant("Nombre corto, porfa."));
        return { state, replies, refreshed: false };
      }
      await updateSubscription(state.draft.targetId!, { label: text });
      const menu = menuState(`Ahora se llama "${text}".`);
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "confirm_delete_sub": {
      if (text === "no") {
        const menu = menuState("Ok, no toqué nada.");
        return {
          state: menu.state,
          replies: [...replies, ...menu.messages],
          refreshed: false,
        };
      }
      if (text !== "yes") {
        replies.push(assistant("¿Sí o no?"));
        return { state, replies, refreshed: false };
      }
      await deactivateSubscription(state.draft.targetId!);
      const menu = menuState(
        `"${state.draft.targetLabel}" ya no cuenta en tus fijos.`,
      );
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "edit_income": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        replies.push(assistant("Monto inválido."));
        return { state, replies, refreshed: false };
      }
      await updatePrimaryIncome({ amountMinor: amount, frequency: "monthly" });
      const menu = menuState("Ingreso actualizado. La foto se recalcula sola.");
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "edit_cash": {
      if (text === "clear") {
        await updateCashOnHand(null, null);
        const menu = menuState("Liquidez borrada. El runway quedará pendiente.");
        return {
          state: menu.state,
          replies: [...replies, ...menu.messages],
          refreshed: true,
        };
      }
      const cash = parseAmountToMinor(text, "COP");
      if (cash == null || cash < 0) {
        replies.push(assistant("Monto inválido."));
        return { state, replies, refreshed: false };
      }
      await updateCashOnHand(cash, "COP");
      const menu = menuState("Liquidez actualizada.");
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
    }

    case "done":
      return {
        state: menuState().state,
        replies: [...replies, ...menuState("¿Ajustamos algo más?").messages],
        refreshed: false,
      };
  }
}

function displayLabel(text: string, state: OnboardingState): string {
  const chip = state.chips.find((c) => c.value === text);
  return chip?.label ?? text;
}

function cancelChip(): Chip {
  return { id: "cancel", label: "Cancelar", value: "cancel" };
}

/**
 * Error de monto: 1.er intento → ejemplo; 2.º → chips de rangos típicos
 * para desbloquear sin pelear con el teclado.
 */
function amountParseFail(
  state: OnboardingState,
  replies: ChatMessage[],
  example: string,
): StepResult {
  const attempts = (state.draft.parseAttempts ?? 0) + 1;
  if (attempts >= 2) {
    replies.push(
      assistant(
        "Va más fácil: elige el rango que más se acerque — luego lo afinamos.",
      ),
    );
    return {
      state: {
        ...state,
        draft: { ...state.draft, parseAttempts: attempts },
        inputMode: "chips",
        chips: [
          { id: "r1", label: "$1.400.000", value: "1400000" },
          { id: "r2", label: "$2.500.000", value: "2500000" },
          { id: "r3", label: "$4.000.000", value: "4000000" },
          { id: "r4", label: "$6.000.000", value: "6000000" },
        ],
      },
      replies,
      refreshed: false,
    };
  }
  replies.push(
    assistant(
      `No te entendí el monto. Escríbelo como ${example} o 2,5M.`,
    ),
  );
  return {
    state: {
      ...state,
      draft: { ...state.draft, parseAttempts: attempts },
    },
    replies,
    refreshed: false,
  };
}

function freqChips(): Chip[] {
  return [
    { id: "monthly", label: "Mensual", value: "monthly" },
    { id: "biweekly", label: "Quincenal", value: "biweekly" },
    { id: "weekly", label: "Semanal", value: "weekly" },
  ];
}

function yesNo(yes: string, no: string): Chip[] {
  return [
    { id: "yes", label: yes, value: "yes" },
    { id: "no", label: no, value: "no" },
  ];
}

function manageActionChips(): Chip[] {
  return [
    { id: "add", label: "Sumar", value: "add" },
    { id: "edit", label: "Editar", value: "edit" },
    { id: "remove", label: "Quitar", value: "remove" },
    { id: "back", label: "Volver", value: "back" },
  ];
}

function chipLabel(label: string, max = 28): string {
  if (label.length <= max) return label;
  return `${label.slice(0, max - 1)}…`;
}

async function pickDebt(
  replies: ChatMessage[],
  intent: "edit" | "remove",
): Promise<StepResult> {
  const debts = await listActiveDebts();
  if (debts.length === 0) {
    return {
      state: {
        step: "manage_debt",
        draft: { source: "menu" },
        inputMode: "chips",
        chips: manageActionChips(),
        placeholder: "",
      },
      replies: [
        ...replies,
        assistant(
          intent === "edit"
            ? "No tienes deudas registradas. Puedes sumar una."
            : "No hay deudas para quitar. Puedes sumar una.",
        ),
      ],
      refreshed: false,
    };
  }
  return {
    state: {
      step: "pick_debt",
      draft: { source: "menu", intent },
      inputMode: "chips",
      chips: [
        ...debts.map((d) => ({
          id: d.id,
          label: chipLabel(d.label),
          value: d.id,
        })),
        { id: "back", label: "Volver", value: "back" },
      ],
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant(
        intent === "edit"
          ? "¿Cuál quieres editar?"
          : "¿Cuál quieres quitar de la foto?",
      ),
    ],
    refreshed: false,
  };
}

async function pickSub(
  replies: ChatMessage[],
  intent: "edit" | "remove",
): Promise<StepResult> {
  const subs = await listActiveSubscriptions();
  if (subs.length === 0) {
    return {
      state: {
        step: "manage_sub",
        draft: { source: "menu" },
        inputMode: "chips",
        chips: manageActionChips(),
        placeholder: "",
      },
      replies: [
        ...replies,
        assistant(
          intent === "edit"
            ? "No tienes suscripciones registradas. Puedes sumar una."
            : "No hay suscripciones para quitar. Puedes sumar una.",
        ),
      ],
      refreshed: false,
    };
  }
  return {
    state: {
      step: "pick_sub",
      draft: { source: "menu", intent },
      inputMode: "chips",
      chips: [
        ...subs.map((s) => ({
          id: s.id,
          label: chipLabel(s.label),
          value: s.id,
        })),
        { id: "back", label: "Volver", value: "back" },
      ],
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant(
        intent === "edit"
          ? "¿Cuál quieres editar?"
          : "¿Cuál quieres quitar?",
      ),
    ],
    refreshed: false,
  };
}

function inferDebtKind(text: string): DebtKind {
  const lower = text.toLowerCase();
  if (lower.includes("icetex") || lower.includes("estudiante")) {
    return "student";
  }
  if (
    /tarjeta|rappicard|rappi\s*card|visa|mastercard|amex|cr[eé]dito/.test(
      lower,
    )
  ) {
    return "credit_card";
  }
  return "consumer";
}

const MAX_ONBOARDING_DEBTS = 3;

function parseDueDay(text: string): number | null {
  const m = text.trim().match(/\d{1,2}/);
  if (!m) return null;
  const n = Number(m[0]);
  if (!Number.isFinite(n) || n < 1 || n > 31) return null;
  return n;
}

/** Tras guardar una deuda en onboarding: ¿otra? o arriendo. */
function afterDebtSaved(
  state: OnboardingState,
  replies: ChatMessage[],
): StepResult {
  const count = state.draft.debtCount ?? 0;
  if (count >= MAX_ONBOARDING_DEBTS) {
    return goRent(state, replies, true);
  }
  return {
    state: {
      step: "debt_another_ask",
      draft: {
        ...state.draft,
        source: "onboarding",
        lastDebtId: undefined,
      },
      inputMode: "chips",
      chips: yesNo("Sí, otra", "No, seguimos"),
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant("¿Tienes otra deuda o tarjeta?"),
    ],
    refreshed: true,
  };
}

function startDebtCapture(
  state: OnboardingState,
  replies: ChatMessage[],
  refreshed: boolean,
): StepResult {
  const fromMenu = (state.draft.source ?? "onboarding") === "menu";
  return {
    state: {
      step: "debt_label",
      draft: {
        ...state.draft,
        debtKind: "credit_card",
        source: state.draft.source ?? "onboarding",
      },
      inputMode: "text",
      chips: fromMenu ? [cancelChip()] : [],
      placeholder: "Ej. Tarjeta Bancolombia o ICETEX",
    },
    replies: [...replies, assistant("¿Cómo la llamamos?")],
    refreshed,
  };
}

function startSubCapture(
  replies: ChatMessage[],
  refreshed: boolean,
  source: "onboarding" | "menu" = "onboarding",
): StepResult {
  return {
    state: {
      step: "sub_label",
      draft: { source },
      inputMode: "text",
      chips: source === "menu" ? [cancelChip()] : [],
      placeholder: "Ej. Netflix, Spotify, gym",
    },
    replies: [...replies, assistant("¿Cómo se llama la suscripción?")],
    refreshed,
  };
}

function goRent(
  state: OnboardingState,
  replies: ChatMessage[],
  refreshed: boolean,
): StepResult {
  return {
    state: {
      step: "rent_ask",
      draft: state.draft,
      inputMode: "chips",
      chips: yesNo("Sí", "No / vivo con familia"),
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant("¿Pagas arriendo u otro fijo grande cada mes?"),
    ],
    refreshed,
  };
}

function goSubAsk(replies: ChatMessage[], refreshed: boolean): StepResult {
  return {
    state: {
      step: "sub_ask",
      draft: { source: "onboarding" },
      inputMode: "chips",
      chips: yesNo("Sí", "No por ahora"),
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant(
        "¿Tienes alguna suscripción digital que quieras registrar (Netflix, Spotify, gym…)?",
      ),
    ],
    refreshed,
  };
}

function goCash(replies: ChatMessage[], refreshed: boolean): StepResult {
  return {
    state: {
      step: "cash_ask",
      draft: { source: "onboarding" },
      inputMode: "text",
      chips: [{ id: "skip", label: "Saltar", value: "skip" }],
      placeholder: "Ej. 800.000 en la cuenta",
    },
    replies: [
      ...replies,
      assistant(
        "¿Cuánto tienes a mano ahora (cuenta + efectivo)? Sirve para el runway. Puedes saltar.",
      ),
    ],
    refreshed,
  };
}

// ---------- Actos 1–2 y 4–6: helpers ----------

/** Guarda persona al cerrar el acto 1 — merge sobre el perfil existente. */
async function savePersona(
  draft: OnboardingState["draft"],
): Promise<void> {
  if (!draft.personaName && !draft.personaTone && !draft.personaIntention) {
    return;
  }
  const p = await loadProfile();
  await updateProfilePersona({
    displayName: draft.personaName ?? p.displayName,
    age: p.age,
    activity: p.activity,
    profession: p.profession,
    intention: draft.personaIntention ?? p.intention,
    agentTone: draft.personaTone ?? p.agentTone,
  });
}

function llmWaitChips(): Chip[] {
  return [
    { id: "yes", label: "Ya conecté", value: "yes" },
    { id: "connect", label: "Abrir Conexiones", value: "connect" },
    { id: "skip", label: "Después", value: "skip" },
  ];
}

function movementWaitChips(): Chip[] {
  return [
    { id: "done", label: "Listo, sigamos", value: "done" },
    { id: "skip", label: "Lo dejo para después", value: "skip" },
  ];
}

/** Acto 2 — si ya hay LLM conectado, se salta solo. */
function goLlmAsk(
  replies: ChatMessage[],
  draft: OnboardingState["draft"],
): StepResult {
  if (hasUsableLlm()) {
    return goIncome([
      ...replies,
      assistant("Veo que ya tienes un modelo conectado — perfecto."),
    ]);
  }
  return {
    state: {
      step: "llm_ask",
      draft: { ...draft, source: "onboarding" },
      inputMode: "chips",
      chips: [
        { id: "connect", label: "Conectar ahora", value: "connect" },
        { id: "skip", label: "Después", value: "skip" },
      ],
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant(
        "Ahora mi cerebro: conecto un modelo de IA para diagnosticar y responderte. Necesito una API key del proveedor — es una clave que ellos te dan; queda solo en esta máquina.",
        { blocks: [{ type: "setup_guide", guide: "llm_key" }] },
      ),
    ],
    refreshed: false,
  };
}

/** Arranque del acto 3 — la captura de la foto base. */
function goIncome(replies: ChatMessage[]): StepResult {
  return {
    state: {
      step: "income_amount",
      draft: { source: "onboarding" },
      inputMode: "text",
      chips: [],
      placeholder: "Ej. 2.500.000",
    },
    replies: [
      ...replies,
      assistant(
        "Vamos con tu foto. ¿Cuánto te llega al mes, más o menos? El neto que sientes que puedes usar.",
      ),
    ],
    refreshed: false,
  };
}

function goGoalAsk(replies: ChatMessage[], refreshed: boolean): StepResult {
  return {
    state: {
      step: "goal_ask",
      draft: { source: "onboarding" },
      inputMode: "chips",
      chips: [
        { id: "yes", label: "Sí, tengo una", value: "yes" },
        { id: "no", label: "Después", value: "no" },
      ],
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant(
        "¿Hay algo concreto que quieras juntar? (colchón de emergencia, viaje, laptop…)",
      ),
    ],
    refreshed,
  };
}

function goMovementAsk(
  replies: ChatMessage[],
  refreshed: boolean,
): StepResult {
  return {
    state: {
      step: "movement_ask",
      draft: { source: "onboarding" },
      inputMode: "chips",
      chips: [
        { id: "import", label: "Traer un extracto", value: "import" },
        { id: "email", label: "Conectar correo del banco", value: "email" },
        { id: "skip", label: "Manual por ahora", value: "skip" },
      ],
      placeholder: "",
    },
    replies: [
      ...replies,
      assistant(
        "Último: ¿cómo quieres que entre tu movimiento real — lo que gastas día a día?",
      ),
    ],
    refreshed,
  };
}

/** Acto 6 — graduación: menú + diagnóstico auto si hay LLM. */
function graduateResult(
  replies: ChatMessage[],
  refreshed: boolean,
): StepResult {
  clearFlowState();
  const menu = menuState();
  const llm = hasUsableLlm();
  const closing = llm
    ? "Tu foto ya está — el número grande es lo libre este mes. Dame un segundo y te doy el primer diagnóstico."
    : "Tu foto ya está — el número grande es lo libre este mes. Cuando conectes un modelo (Ajustes → Conexiones) te doy el diagnóstico completo.";
  return {
    state: menu.state,
    replies: [...replies, assistant(closing), ...menu.messages],
    refreshed,
    graduate: llm,
  };
}

const MONTHS_ES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

/**
 * Fecha objetivo de meta en lenguaje natural corto:
 * "diciembre 2026", "dic 2026", "12/2026", "2026-12", "diciembre".
 * Devuelve YYYY-MM-DD (último día del mes) o null.
 */
function parseDeadline(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  const now = new Date();
  let year: number | null = null;
  let month: number | null = null;

  const numeric = s.match(/^(\d{1,2})[/\-](\d{4})$/);
  const iso = s.match(/^(\d{4})[/\-](\d{1,2})$/);
  if (numeric) {
    month = Number(numeric[1]);
    year = Number(numeric[2]);
  } else if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
  } else {
    const parts = s.replace(/\bde\b/g, " ").split(/\s+/).filter(Boolean);
    for (const part of parts) {
      if (/^\d{4}$/.test(part)) {
        year = Number(part);
        continue;
      }
      const full = Object.keys(MONTHS_ES).find((m) => m.startsWith(part));
      if (full && part.length >= 3) month = MONTHS_ES[full]!;
    }
  }

  if (month == null || month < 1 || month > 12) return null;
  if (year == null) {
    year = now.getFullYear();
    if (month <= now.getMonth() + 1) year += 1;
  }
  if (year < now.getFullYear() || year > now.getFullYear() + 50) return null;

  const lastDay = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function formatDeadline(deadline: string): string {
  const [y, m] = deadline.split("-");
  const name = Object.keys(MONTHS_ES).find(
    (k) => MONTHS_ES[k] === Number(m) && k !== "setiembre",
  );
  return name ? `${name} ${y}` : deadline;
}
