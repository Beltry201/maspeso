import type { PendingChange } from "./agent/mutations";
import {
  archiveDebt,
  createDebt,
  createIncome,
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
} from "./ledger";
import { formatMoney } from "./money";
import { parseAmountToMinor } from "./parse-amount";
import type { DebtKind, IncomeFrequency } from "./types";

export type ChatRole = "assistant" | "user";

export type ChatMessageMeta = {
  recommendationIds?: string[];
  /** Cambios propuestos por el LLM; requieren Aplicar. */
  pendingChanges?: PendingChange[];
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
  | "income_amount"
  | "income_frequency"
  | "debt_ask"
  | "debt_label"
  | "debt_balance"
  | "debt_min"
  | "rent_ask"
  | "rent_amount"
  | "sub_ask"
  | "sub_label"
  | "sub_amount"
  | "sub_another"
  | "cash_ask"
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
    subLabel?: string;
    /** Entidad elegida para editar/quitar */
    targetId?: string;
    targetLabel?: string;
    intent?: "edit" | "remove";
  };
  inputMode: "text" | "chips" | "none";
  chips: Chip[];
  placeholder: string;
};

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
      step: "income_amount",
      draft: { source: "onboarding" },
      inputMode: "text",
      chips: [],
      placeholder: "Ej. 2.500.000",
    },
    messages: [
      assistant(
        "Hola. Vamos a armar tu foto con lo mínimo — sin formularios eternos.",
      ),
      assistant(
        "¿Cuánto te llega al mes, más o menos? El neto que sientes que puedes usar.",
      ),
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
};

function assistant(body: string): ChatMessage {
  return { id: crypto.randomUUID(), role: "assistant", body };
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
    case "income_amount": {
      const amount = parseAmountToMinor(text, "COP");
      if (amount == null || amount <= 0) {
        replies.push(
          assistant("No me cuadró ese monto. Prueba con algo como 2.500.000"),
        );
        return { state, replies, refreshed: false };
      }
      return {
        state: {
          step: "income_frequency",
          draft: { ...state.draft, incomeAmountMinor: amount },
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
      return {
        state: {
          step: "debt_ask",
          draft: { ...state.draft, incomeFrequency: freq },
          inputMode: "chips",
          chips: yesNo("Sí, tengo", "No por ahora"),
          placeholder: "",
        },
        replies: [
          ...replies,
          assistant(
            "Listo, ya quedó tu ingreso. ¿Tienes alguna deuda grande (tarjeta, ICETEX, préstamo)?",
          ),
        ],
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
        replies.push(assistant("Ese saldo no me cuadró. Intenta de nuevo."));
        return { state, replies, refreshed: false };
      }
      const fromMenu = state.draft.source === "menu";
      return {
        state: {
          step: "debt_min",
          draft: { ...state.draft, debtBalanceMinor: balance },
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
            "¿Cuánto pagas al mes (cuota o mínimo)? Si no sabes, dime y estimamos.",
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
      await createDebt({
        label: state.draft.debtLabel!,
        kind: state.draft.debtKind ?? "other",
        balanceMinor: state.draft.debtBalanceMinor!,
        currency: "COP",
        minPaymentMinor: minPayment,
      });
      const note = minPayment
        ? "Deuda registrada."
        : "Deuda registrada; estimaré un pago mínimo para la foto.";
      // Solo el onboarding inicial sigue a arriendo; cualquier otro caso vuelve al menú.
      if (state.draft.source === "onboarding") {
        return goRent(state, [...replies, assistant(note)], true);
      }
      const menu = menuState(note);
      return {
        state: menu.state,
        replies: [...replies, ...menu.messages],
        refreshed: true,
      };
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
        replies.push(assistant("Ese monto no me cuadró."));
        return { state, replies, refreshed: false };
      }
      await createSubscription({
        label: "Arriendo",
        amountMinor: amount,
        currency: "COP",
        cycle: "monthly",
      });
      return goSubAsk(
        [...replies, assistant("Arriendo sumado a tus fijos.")],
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
        replies.push(assistant("Ese monto no me cuadró."));
        return { state, replies, refreshed: false };
      }
      await createSubscription({
        label: state.draft.subLabel!,
        amountMinor: amount,
        currency: "COP",
        cycle: "monthly",
      });
      if (state.draft.source !== "onboarding") {
        const menu = menuState(`${state.draft.subLabel} quedó registrada.`);
        return {
          state: menu.state,
          replies: [...replies, ...menu.messages],
          refreshed: true,
        };
      }
      return {
        state: {
          step: "sub_another",
          draft: { ...state.draft, subLabel: undefined, source: "onboarding" },
          inputMode: "chips",
          chips: yesNo("Otra más", "No, seguimos"),
          placeholder: "",
        },
        replies: [
          ...replies,
          assistant("Listo. ¿Registramos otra suscripción?"),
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
        const menu = menuState(
          "Sin liquidez por ahora. Cuando sepas cuánto tienes a mano, lo sumamos al runway.",
        );
        clearFlowState();
        return {
          state: menu.state,
          replies: [
            ...replies,
            ...menu.messages.slice(0, 1),
            assistant("Tu foto base ya está. El número grande es lo libre este mes."),
            ...menu.messages.slice(1),
          ],
          refreshed: true,
        };
      }
      const cash = parseAmountToMinor(text, "COP");
      if (cash == null || cash < 0) {
        replies.push(assistant('Monto inválido, o toca "Saltar".'));
        return { state, replies, refreshed: false };
      }
      await updateCashOnHand(cash, "COP");
      const menu = menuState("Liquidez guardada — ya puedo estimar el runway.");
      clearFlowState();
      return {
        state: menu.state,
        replies: [
          ...replies,
          assistant("Listo. Tu foto está armada."),
          ...menu.messages.slice(1),
        ],
        refreshed: true,
      };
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
  if (lower.includes("icetex")) return "student";
  if (lower.includes("tarjeta")) return "credit_card";
  return "consumer";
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
        "Última: ¿cuánto tienes a mano ahora (cuenta + efectivo)? Sirve para el runway. Puedes saltar.",
      ),
    ],
    refreshed,
  };
}
