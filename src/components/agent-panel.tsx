import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ArrowDown, Loader2, Paperclip, Pencil, X } from "lucide-react";
import type { AppView } from "@/components/app-rail";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ModelPicker } from "@/components/model-picker";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { track } from "@/lib/analytics";
import {
  applyMutation,
  hasUsableLlm,
  loadSelectedModel,
  mutationFromPayload,
  runAgentTurn,
  setRecommendationStatus,
  type PendingChange,
  type SelectedModel,
} from "@/lib/agent";
import {
  attachmentFromParsed,
  type AgentAttachment,
} from "@/lib/agent/attachments";
import { getRecommendationsByIds } from "@/lib/agent/recommendations";
import { parseImportFile } from "@/lib/import";
import {
  appendMessages,
  deleteMessages,
  ensureMainConversation,
  loadMessages,
  updateMessageMeta,
} from "@/lib/conversation";
import {
  advanceOnboarding,
  initialOnboarding,
  loadFlowState,
  MENU_CHIP_VALUES,
  menuState,
  saveFlowState,
  type ChatMessage,
  type Chip,
  type OnboardingState,
} from "@/lib/onboarding";
import { cn } from "@/lib/utils";
import type { Recommendation } from "@/lib/types";

const DOCK_WIDTH_KEY = "maspeso.agentDockWidth";
const DOCK_WIDTH_DEFAULT = 420;
const DOCK_WIDTH_MIN = 320;
const DOCK_WIDTH_MAX = 720;

/** Fillers de menú que se appendeaban al abrir; no aportan y ensucian el hilo. */
const MENU_FILLER_BODIES = new Set([
  "Aquí estoy. ¿Ajustamos algo o revisamos tu foto?",
  "Ya tienes foto. Pregúntame o ajusta lo que falte.",
  "Pregúntame algo (¿me alcanza este mes?) o ajusta tu foto con las opciones.",
]);

function withoutMenuFillers(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter(
    (m) => !(m.role === "assistant" && MENU_FILLER_BODIES.has(m.body)),
  );
}

/** Espera antes del stream: el logo respirando (estilo Claude), luego el texto. */
function ThinkingMark() {
  return (
    <div
      role="status"
      aria-label="El agente está pensando"
      className="flex items-center px-0.5 py-1"
    >
      <div className="flex size-6 origin-center animate-[thinking_1.4s_ease-in-out_infinite] items-center justify-center rounded-md bg-primary font-display text-[11px] font-semibold text-primary-foreground">
        M
      </div>
    </div>
  );
}

function loadDockWidth(): number {
  try {
    const raw = localStorage.getItem(DOCK_WIDTH_KEY);
    if (!raw) return DOCK_WIDTH_DEFAULT;
    const n = Number(raw);
    if (!Number.isFinite(n)) return DOCK_WIDTH_DEFAULT;
    return Math.min(DOCK_WIDTH_MAX, Math.max(DOCK_WIDTH_MIN, Math.round(n)));
  } catch {
    return DOCK_WIDTH_DEFAULT;
  }
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** dock: panel lateral que reflowea el layout (desktop); sheet: overlay (ventana estrecha). */
  variant: "dock" | "sheet";
  /** Vista activa del canvas — decide los chips contextuales del menú. */
  activeView: AppView;
  hasHeroGoal: boolean;
  onLedgerChanged: () => void;
  hasData: boolean;
  onOpenSettings: () => void;
  /** Sube cuando se guardan keys en Ajustes → Conexiones → refresca el picker. */
  connectionsEpoch: number;
  /** Seed desde la UI: valor de MENU_CHIP_VALUES (flujo scripted) o prompt para el LLM. Se consume una vez. */
  seed: string | null;
  onSeedConsumed: () => void;
};

/** Chips del menú que van al LLM con un prompt sembrado. */
const SEEDED_PROMPTS: Record<string, { prompt: string; display: string }> = {
  diagnose: {
    prompt:
      "Revisa mi foto del dinero: ¿cómo estoy? Dame orden de ataque de deudas si hay, y si ves fugas en suscripciones o fijos. Sé concreto.",
    display: "Diagnóstico",
  },
  new_goal: {
    prompt:
      "Quiero crear una meta de ahorro NUEVA (además de las que ya tenga). Usa listGoals primero. Pregúntame lo mínimo que falte (qué quiero, cuánto, para cuándo) y propón create_goal — nunca update_goal sobre otra meta. El plan debe caber en lo libre junto con los planes de mis otras metas activas.",
    display: "Nueva meta",
  },
  explain_cashflow: {
    prompt:
      "Mira mi entra y sale de los extractos (usa getCashflow): ¿qué está pasando con mi flujo? Explícame en simple qué meses fueron apretados y por qué, y si ves algo que deba ajustar.",
    display: "Explícame mi entra y sale",
  },
  review_goal_plan: {
    prompt:
      "Revisa el plan de mi meta activa: ¿sigue cabiendo en lo libre este mes? Si hay que ajustar el aporte mensual, el target o la fecha, propónmelo.",
    display: "Ajustar plan de mi meta",
  },
};

/** Chips contextuales por vista; se completan con el menú base hasta 4. */
const CONTEXT_CHIPS: Record<AppView, Chip[]> = {
  foto: [
    { id: "diagnose", label: "Diagnóstico", value: "diagnose" },
    { id: "cash", label: "Actualizar liquidez", value: "edit_cash" },
  ],
  movimiento: [
    { id: "diagnose", label: "Diagnóstico", value: "diagnose" },
    {
      id: "cashflow",
      label: "Explícame mi entra y sale",
      value: "explain_cashflow",
    },
  ],
  metas: [{ id: "goal", label: "Nueva meta", value: "new_goal" }],
  obligaciones: [
    { id: "diagnose", label: "Diagnóstico", value: "diagnose" },
    { id: "debt", label: "Deudas", value: "manage_debt" },
  ],
  ingresos: [
    { id: "diagnose", label: "Diagnóstico", value: "diagnose" },
    {
      id: "income",
      label: "Ajustar ingresos",
      value:
        "Quiero revisar o sumar ingresos (salario, proyectos, rentas). Usa listIncome y propón create_income o update_income.",
    },
  ],
};

function menuChipsFor(
  view: AppView,
  hasHeroGoal: boolean,
  base: Chip[],
): Chip[] {
  const chips = [...CONTEXT_CHIPS[view]];
  if (view === "metas" && hasHeroGoal) {
    chips.push({ id: "plan", label: "Ajustar plan", value: "review_goal_plan" });
  }
  const seen = new Set(chips.map((c) => c.value));
  for (const c of base) {
    if (chips.length >= 4) break;
    if (seen.has(c.value)) continue;
    chips.push(c);
    seen.add(c.value);
  }
  return chips.slice(0, 4);
}

export function AgentPanel({
  open,
  onOpenChange,
  variant,
  activeView,
  hasHeroGoal,
  onLedgerChanged,
  hasData,
  onOpenSettings,
  connectionsEpoch,
  seed,
  onSeedConsumed,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [state, setState] = useState<OnboardingState | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(false);
  const [model, setModel] = useState<SelectedModel>(() => loadSelectedModel());
  const [recsById, setRecsById] = useState<Record<string, Recommendation>>({});
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});
  const [streamStatus, setStreamStatus] = useState<"writing" | "tools" | null>(
    null,
  );
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  /** Hover por JS: el :hover de CSS queda pegado en WKWebView tras re-render/scroll. */
  const [hoveredMsgId, setHoveredMsgId] = useState<string | null>(null);
  /** Adjuntos ya parseados, listos para el próximo envío. */
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dockWidth, setDockWidth] = useState(loadDockWidth);
  const [resizing, setResizing] = useState(false);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  /** false hasta anclar scroll al final → evita flash top→bottom al abrir. */
  const [threadReady, setThreadReady] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const streamingIdRef = useRef<string | null>(null);
  const hasDataRef = useRef(hasData);
  hasDataRef.current = hasData;

  function getScrollViewport(): HTMLElement | null {
    return (
      scrollRootRef.current?.querySelector(
        '[data-slot="scroll-area-viewport"]',
      ) ?? null
    );
  }

  const pinToBottom = useCallback(() => {
    const el = getScrollViewport();
    if (el) el.scrollTop = el.scrollHeight;
    nearBottomRef.current = true;
    setAwayFromBottom(false);
  }, []);

  const updateAwayFromBottom = useCallback(() => {
    const el = getScrollViewport();
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = gap < 80;
    nearBottomRef.current = near;
    setAwayFromBottom(!near);
  }, []);

  function goToBottom() {
    const el = getScrollViewport();
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    nearBottomRef.current = true;
    setAwayFromBottom(false);
  }

  const onResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = dockWidth;
      setResizing(true);
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);

      const onMove = (ev: PointerEvent) => {
        // Arrastre a la izquierda = más ancho (borde izquierdo del panel).
        const next = Math.min(
          DOCK_WIDTH_MAX,
          Math.max(DOCK_WIDTH_MIN, startW + (startX - ev.clientX)),
        );
        setDockWidth(next);
      };
      const onUp = (ev: PointerEvent) => {
        target.releasePointerCapture(ev.pointerId);
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", onUp);
        target.removeEventListener("pointercancel", onUp);
        setResizing(false);
        setDockWidth((w) => {
          try {
            localStorage.setItem(DOCK_WIDTH_KEY, String(w));
          } catch {
            /* ignore */
          }
          return w;
        });
      };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", onUp);
      target.addEventListener("pointercancel", onUp);
    },
    [dockWidth],
  );

  useEffect(() => {
    setModel(loadSelectedModel());
  }, [open, connectionsEpoch]);

  useEffect(() => {
    if (!open) {
      setThreadReady(false);
      return;
    }
    let cancelled = false;
    setText("");
    setEditingId(null);
    setAttachments([]);
    setBooting(true);
    setThreadReady(false);
    nearBottomRef.current = true;
    setAwayFromBottom(false);

    void (async () => {
      try {
        const convId = await ensureMainConversation();
        const stored = await loadMessages(convId);
        if (cancelled) return;
        setConversationId(convId);

        const recIds = stored.flatMap((m) => m.meta?.recommendationIds ?? []);
        if (recIds.length > 0) {
          const recs = await getRecommendationsByIds(recIds);
          if (!cancelled) {
            setRecsById(Object.fromEntries(recs.map((r) => [r.id, r])));
          }
        }

        const savedFlow = loadFlowState();
        const inProgress =
          !!savedFlow &&
          savedFlow.step !== "menu" &&
          savedFlow.step !== "done";

        const visible = withoutMenuFillers(stored);

        if (inProgress && savedFlow && visible.length > 0) {
          setMessages(visible);
          setState(savedFlow);
          return;
        }

        if (hasDataRef.current) {
          // Menú silencioso: chips + placeholder. No fillers al abrir.
          const menu = menuState();
          setMessages(visible);
          setState(menu.state);
          saveFlowState(menu.state);
          return;
        }

        if (visible.length > 0 && savedFlow) {
          setMessages(visible);
          setState(savedFlow);
          return;
        }

        const boot = initialOnboarding();
        setMessages(boot.messages);
        setState(boot.state);
        saveFlowState(boot.state);
        await appendMessages(convId, boot.messages);
      } catch (err) {
        if (cancelled) return;
        const fail = {
          id: crypto.randomUUID(),
          role: "assistant" as const,
          body:
            err instanceof Error
              ? `No pude cargar el chat: ${err.message}`
              : "No pude cargar el chat.",
        };
        setMessages([fail]);
        const menu = menuState();
        setState(menu.state);
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !threadReady) return;
    const el = getScrollViewport();
    if (!el) return;
    el.addEventListener("scroll", updateAwayFromBottom, { passive: true });
    return () => el.removeEventListener("scroll", updateAwayFromBottom);
  }, [open, threadReady, updateAwayFromBottom]);

  // Anclar al final ANTES del paint — el hilo se revela ya abajo.
  useLayoutEffect(() => {
    if (!open || booting) return;
    pinToBottom();
    setThreadReady(true);
  }, [open, booting, messages.length, pinToBottom]);

  // Mensajes nuevos / streaming: mantener abajo si el usuario no subió a leer.
  useLayoutEffect(() => {
    if (!open || booting || !threadReady) return;
    if (!nearBottomRef.current) return;
    pinToBottom();
  }, [messages, busy, state, open, booting, threadReady, pinToBottom]);

  // Seed desde la UI: corre una vez, tras el boot. Los valores de menú
  // (ej. edit_cash) van al flujo scripted; el resto al LLM.
  useEffect(() => {
    if (!open || booting || busy || !seed || !state) return;
    onSeedConsumed();
    if (MENU_CHIP_VALUES.has(seed)) {
      void submit(seed);
    } else {
      void runLlm(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, booting, seed, state]);

  async function resolvePendingChange(
    messageId: string,
    change: PendingChange,
    decision: "apply" | "dismiss",
  ) {
    if (change.status !== "pending" || busy) return;
    setBusy(true);
    try {
      let confirmBody: string;
      let nextStatus: PendingChange["status"] =
        decision === "apply" ? "applied" : "dismissed";

      if (decision === "apply") {
        const result = await applyMutation(change.action, change.summary);
        if (!result.ok) {
          confirmBody = `No pude aplicar el cambio: ${result.error}`;
          nextStatus = "pending";
        } else {
          void track("agent.confirm", { op: change.action.op });
          confirmBody = result.message;
          onLedgerChanged();
          if (change.recommendationId) {
            await setRecommendationStatus(change.recommendationId, "accepted");
            setRecsById((prev) => {
              const cur = prev[change.recommendationId!];
              if (!cur) return prev;
              return {
                ...prev,
                [change.recommendationId!]: { ...cur, status: "accepted" },
              };
            });
          }
        }
      } else {
        void track("agent.dismiss", { op: change.action.op });
        confirmBody = "Ok, no apliqué ese cambio.";
        if (change.recommendationId) {
          await setRecommendationStatus(change.recommendationId, "dismissed");
          setRecsById((prev) => {
            const cur = prev[change.recommendationId!];
            if (!cur) return prev;
            return {
              ...prev,
              [change.recommendationId!]: { ...cur, status: "dismissed" },
            };
          });
        }
      }

      if (nextStatus !== "pending") {
        let nextMeta: ChatMessage["meta"] | undefined;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== messageId || !m.meta?.pendingChanges) return m;
            nextMeta = {
              ...m.meta,
              pendingChanges: m.meta.pendingChanges.map((c) =>
                c.id === change.id ? { ...c, status: nextStatus } : c,
              ),
            };
            return { ...m, meta: nextMeta };
          }),
        );
        if (nextMeta) await updateMessageMeta(messageId, nextMeta);
      }

      const note: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        body: confirmBody,
      };
      setMessages((prev) => [...prev, note]);
      if (conversationId) await appendMessages(conversationId, [note]);
    } finally {
      setBusy(false);
    }
  }

  async function resolveRecommendationAction(
    recId: string,
    decision: "apply" | "dismiss",
    messageId?: string,
  ) {
    const rec = recsById[recId];
    if (!rec || rec.status !== "open" || busy) return;

    if (messageId) {
      const msg = messages.find((m) => m.id === messageId);
      const existing = msg?.meta?.pendingChanges?.find(
        (c) => c.recommendationId === recId && c.status === "pending",
      );
      if (existing) {
        await resolvePendingChange(messageId, existing, decision);
        return;
      }
    }

    const mutation = mutationFromPayload(rec.payload);
    setBusy(true);
    try {
      if (decision === "dismiss") {
        void track("agent.dismiss", { source: "recommendation" });
        await setRecommendationStatus(recId, "dismissed");
        setRecsById((prev) => ({
          ...prev,
          [recId]: { ...rec, status: "dismissed" },
        }));
        const note: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          body: "Ok, descarté esa recomendación.",
        };
        setMessages((prev) => [...prev, note]);
        if (conversationId) await appendMessages(conversationId, [note]);
        return;
      }

      if (mutation) {
        const result = await applyMutation(mutation, rec.summary);
        if (!result.ok) {
          const fail: ChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            body: `No pude aplicar: ${result.error}`,
          };
          setMessages((prev) => [...prev, fail]);
          if (conversationId) await appendMessages(conversationId, [fail]);
          return;
        }
        void track("agent.confirm", {
          op: mutation.op,
          source: "recommendation",
        });
        await setRecommendationStatus(recId, "accepted");
        setRecsById((prev) => ({
          ...prev,
          [recId]: { ...rec, status: "accepted" },
        }));
        onLedgerChanged();
        const note: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          body: result.message,
        };
        setMessages((prev) => [...prev, note]);
        if (conversationId) await appendMessages(conversationId, [note]);
        return;
      }

      await setRecommendationStatus(recId, "accepted");
      setRecsById((prev) => ({
        ...prev,
        [recId]: { ...rec, status: "accepted" },
      }));
    } finally {
      setBusy(false);
    }
  }

  /** Parsea archivos (PDF/Excel/CSV/foto) y los deja listos para el próximo envío. */
  async function handleFiles(files: FileList | File[]) {
    const list = [...files];
    if (list.length === 0) return;
    setAttaching(true);
    try {
      for (const file of list) {
        const parsed = await parseImportFile(file);
        setAttachments((prev) => [...prev, attachmentFromParsed(parsed)]);
      }
    } catch (err) {
      const fail: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        body:
          err instanceof Error
            ? `No pude leer el archivo: ${err.message}`
            : "No pude leer el archivo.",
      };
      setMessages((prev) => [...prev, fail]);
    } finally {
      setAttaching(false);
    }
  }

  async function runLlm(
    userText: string,
    opts?: {
      history?: ChatMessage[];
      source?: string;
      attachments?: AgentAttachment[];
    },
  ) {
    const seeded = SEEDED_PROMPTS[userText];
    const prompt = seeded?.prompt ?? userText;
    const displayUser = seeded?.display ?? userText;

    void track("agent.send", {
      source: opts?.source ?? (seeded ? "seed" : "text"),
      seed: seeded ? userText.slice(0, 40) : null,
      files: opts?.attachments?.length ?? 0,
    });

    setBusy(true);
    setText("");
    setStreamStatus("writing");
    try {
      const result = await runAgentTurn({
        userText: prompt,
        conversationId,
        recentMessages: opts?.history ?? messages,
        attachments: opts?.attachments,
        handlers: {
          onUserMessage: (msg) => {
            setMessages((prev) => [...prev, { ...msg, body: displayUser }]);
          },
          onAssistantStart: (msg) => {
            streamingIdRef.current = msg.id;
            setStreamingId(msg.id);
            setMessages((prev) => [...prev, msg]);
          },
          onAssistantDelta: (fullText) => {
            const id = streamingIdRef.current;
            if (!id) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, body: fullText } : m)),
            );
          },
          onStatus: setStreamStatus,
        },
      });

      const replies = result.replies.map((m, i) =>
        i === 0 && m.role === "user" ? { ...m, body: displayUser } : m,
      );
      const finalAssistant = replies.find((m) => m.role === "assistant");
      if (finalAssistant) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === finalAssistant.id ? finalAssistant : m,
          ),
        );
      }
      if (result.recommendations.length > 0) {
        setRecsById((prev) => {
          const next = { ...prev };
          for (const r of result.recommendations) next[r.id] = r;
          return next;
        });
      }
      if (conversationId) {
        await appendMessages(conversationId, replies);
      }
      if (state?.step === "menu") {
        const stay = menuState();
        setState(stay.state);
        saveFlowState(stay.state);
      }
    } catch (err) {
      const fail: ChatMessage = {
        id: streamingIdRef.current ?? crypto.randomUUID(),
        role: "assistant",
        body:
          err instanceof Error
            ? `No pude hablar con el modelo: ${err.message}`
            : "No pude hablar con el modelo.",
      };
      setMessages((prev) => {
        if (streamingIdRef.current) {
          return prev.map((m) =>
            m.id === streamingIdRef.current ? fail : m,
          );
        }
        return [...prev, fail];
      });
      if (conversationId) await appendMessages(conversationId, [fail]);
    } finally {
      setBusy(false);
      setStreamStatus(null);
      setStreamingId(null);
      streamingIdRef.current = null;
    }
  }

  async function submit(value: string) {
    if (!state || state.inputMode === "none" || busy || booting) return;
    const trimmed = value.trim();

    const isMenuFreeText =
      state.step === "menu" &&
      (!MENU_CHIP_VALUES.has(trimmed) || trimmed === "diagnose");

    // Con adjuntos siempre va al LLM (solo en modo libre se pueden adjuntar).
    const pending = state.step === "menu" ? attachments : [];
    if (pending.length > 0 && (isMenuFreeText || !trimmed)) {
      if (attaching) return;
      setAttachments([]);
      await runLlm(trimmed || "Te adjunto un documento. Revísalo.", {
        attachments: pending,
      });
      return;
    }

    if (!trimmed) return;

    if (isMenuFreeText) {
      await runLlm(trimmed);
      return;
    }

    if (MENU_CHIP_VALUES.has(trimmed)) {
      void track("agent.chip", { chip: trimmed });
    }

    setBusy(true);
    setText("");
    try {
      const result = await advanceOnboarding(state, trimmed);
      setMessages((prev) => [...prev, ...result.replies]);
      setState(result.state);
      saveFlowState(result.state);
      if (conversationId) {
        await appendMessages(conversationId, result.replies);
      }
      if (result.refreshed) onLedgerChanged();
      if (result.closePanel) {
        onOpenChange(false);
      }
    } catch (err) {
      const fail: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        body:
          err instanceof Error
            ? `Algo falló al guardar: ${err.message}`
            : "Algo falló al guardar.",
      };
      setMessages((prev) => [...prev, fail]);
      const menu = menuState("Hubo un error, pero puedes seguir ajustando.");
      setState(menu.state);
      saveFlowState(menu.state);
      if (conversationId) {
        await appendMessages(conversationId, [fail, ...menu.messages]);
      }
    } finally {
      setBusy(false);
    }
  }

  function startEdit(m: ChatMessage) {
    if (busy || booting) return;
    setEditingId(m.id);
    setEditText(m.body);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditText("");
  }

  /** Edita un mensaje pasado: trunca el hilo desde ahí y relanza el turno. */
  async function submitEdit(messageId: string) {
    const trimmed = editText.trim();
    if (!trimmed || busy || booting) return;
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;

    const prior = messages.slice(0, idx);
    const removedIds = messages.slice(idx).map((m) => m.id);
    // Los adjuntos del mensaje editado se reenvían (texto extraído; las fotos
    // base64 no se persisten, así que no reviven).
    const oldAttachments = messages[idx]?.meta?.attachments?.map(
      (a): AgentAttachment => ({
        id: crypto.randomUUID(),
        fileName: a.fileName,
        kind: a.kind,
        text: a.text,
      }),
    );
    setEditingId(null);
    setEditText("");
    setMessages(prior);
    await deleteMessages(removedIds);
    await runLlm(trimmed, {
      history: prior,
      source: "edit",
      attachments: oldAttachments,
    });
  }

  /** Editar solo tiene sentido en modo libre (menú), no a mitad de un flujo scripted. */
  const canEditMessages = !busy && !booting && state?.step === "menu";

  // LLM en curso pero sin primer token visible (tools o pre-stream) → logo pulsando.
  const streamingBody = streamingId
    ? (messages.find((m) => m.id === streamingId)?.body ?? "")
    : "";
  const thinking = busy && streamStatus != null && streamingBody.length === 0;

  const displayChips =
    state?.step === "menu"
      ? menuChipsFor(activeView, hasHeroGoal, state.chips)
      : (state?.chips ?? []);

  const showChips =
    !!state && displayChips.length > 0 && state.inputMode !== "none";

  const canCancelAdjust =
    hasData &&
    !!state &&
    state.step !== "menu" &&
    state.step !== "done" &&
    state.inputMode !== "none" &&
    !state.chips.some((c) => c.value === "cancel" || c.value === "back");

  function cancelAdjust() {
    const menu = menuState("Ok, cancelado. ¿Qué quieres hacer?");
    setState(menu.state);
    saveFlowState(menu.state);
    setMessages((prev) => [...prev, ...menu.messages]);
    if (conversationId) {
      void appendMessages(conversationId, menu.messages);
    }
  }

  const headerActions = (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      <div className="flex items-center gap-1">
        <ModelPicker
          key={connectionsEpoch}
          locked={busy || booting}
          value={model}
          onChange={setModel}
        />
        {variant === "dock" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="size-7 p-0 text-muted-foreground"
            aria-label="Cerrar agente"
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={onOpenSettings}
      >
        {hasUsableLlm() ? "Ajustes" : "Conectar API"}
      </Button>
    </div>
  );

  const body = (
        <div ref={scrollRootRef} className="relative min-h-0 flex-1">
        {booting && (
          <p className="absolute inset-x-5 top-4 z-10 text-xs text-muted-foreground">
            Cargando…
          </p>
        )}
        <ScrollArea className="h-full px-5">
          <div
            className={cn(
              "flex flex-col gap-3 py-4",
              // Invisible hasta anclar scroll → sin flash top→bottom.
              (!threadReady || booting) && "invisible",
            )}
          >
            {messages.map((m) => {
              const isStreaming =
                busy && m.role === "assistant" && m.id === streamingId;
              // Sin texto aún → el ThinkingMark de abajo cubre la espera.
              if (m.role === "assistant" && m.body.length === 0) return null;
              return (
                <div key={m.id} className="flex flex-col gap-1.5">
                  {m.role === "assistant" ? (
                    <div className="px-0.5 py-1 text-sm leading-relaxed text-foreground">
                      <ChatMarkdown>{m.body}</ChatMarkdown>
                      {isStreaming && streamStatus === "writing" && (
                        <span
                          aria-hidden
                          className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-foreground/70"
                        />
                      )}
                    </div>
                  ) : editingId === m.id ? (
                    <div className="ml-auto w-full max-w-[85%] rounded-2xl border border-border bg-card p-2">
                      <Textarea
                        autoFocus
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEdit();
                          } else if (
                            e.key === "Enter" &&
                            !e.shiftKey &&
                            !e.nativeEvent.isComposing
                          ) {
                            e.preventDefault();
                            void submitEdit(m.id);
                          }
                        }}
                        className="max-h-48 min-h-9 resize-none border-none bg-transparent px-1.5 py-1 shadow-none focus-visible:ring-0"
                      />
                      <div className="mt-1.5 flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={cancelEdit}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy || !editText.trim()}
                          onClick={() => void submitEdit(m.id)}
                        >
                          Enviar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="ml-auto flex max-w-[85%] items-center gap-1.5"
                      onMouseEnter={() => setHoveredMsgId(m.id)}
                      onMouseLeave={() =>
                        setHoveredMsgId((cur) => (cur === m.id ? null : cur))
                      }
                    >
                      {canEditMessages && (
                        <button
                          type="button"
                          aria-label="Editar mensaje"
                          className={cn(
                            "cursor-pointer rounded-md p-1 text-muted-foreground transition-opacity hover:bg-card hover:text-foreground focus-visible:opacity-100",
                            hoveredMsgId === m.id
                              ? "opacity-100"
                              : "pointer-events-none opacity-0",
                          )}
                          onClick={() => startEdit(m)}
                        >
                          <Pencil className="size-3.5" aria-hidden />
                        </button>
                      )}
                      <div className="rounded-2xl bg-card px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                        {m.body}
                        {(m.meta?.attachments?.length ?? 0) > 0 && (
                          <div
                            className={cn(
                              "flex flex-wrap gap-1.5",
                              m.body && "mt-2",
                            )}
                          >
                            {m.meta?.attachments?.map((a, i) => (
                              <span
                                key={`${a.fileName}-${i}`}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-xs text-muted-foreground"
                              >
                                <Paperclip className="size-3" aria-hidden />
                                <span className="max-w-44 truncate">
                                  {a.fileName}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {m.role === "assistant" &&
                    m.meta?.pendingChanges
                      ?.filter((c) => c.status === "pending")
                      .filter(
                        (c) =>
                          !c.recommendationId ||
                          !m.meta?.recommendationIds?.includes(
                            c.recommendationId,
                          ),
                      )
                      .map((change) => (
                        <div
                          key={change.id}
                          className="max-w-[90%] rounded-xl border border-border bg-background px-3 py-2"
                        >
                          <p className="text-sm font-medium text-foreground">
                            {change.summary}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void resolvePendingChange(m.id, change, "apply")
                              }
                            >
                              Aplicar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void resolvePendingChange(
                                  m.id,
                                  change,
                                  "dismiss",
                                )
                              }
                            >
                              No
                            </Button>
                          </div>
                        </div>
                      ))}

                  {m.role === "assistant" &&
                    m.meta?.recommendationIds?.map((rid) => {
                      const rec = recsById[rid];
                      if (!rec) return null;
                      const openWhy = !!expandedWhy[rid];
                      const actionable = !!mutationFromPayload(rec.payload);
                      const pendingTwin = m.meta?.pendingChanges?.find(
                        (c) =>
                          c.recommendationId === rid && c.status === "pending",
                      );
                      const showActions =
                        rec.status === "open" &&
                        (actionable || pendingTwin);
                      return (
                        <div
                          key={rid}
                          className="max-w-[90%] rounded-xl border border-border bg-background px-3 py-2"
                        >
                          <p className="text-sm font-medium text-foreground">
                            {rec.summary}
                          </p>
                          {rec.status !== "open" && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {rec.status === "accepted"
                                ? "Aplicada"
                                : "Descartada"}
                            </p>
                          )}
                          <button
                            type="button"
                            className="mt-1 cursor-pointer text-xs text-muted-foreground underline-offset-2 hover:underline"
                            onClick={() =>
                              setExpandedWhy((prev) => ({
                                ...prev,
                                [rid]: !prev[rid],
                              }))
                            }
                          >
                            {openWhy ? "Ocultar porqué" : "¿Por qué?"}
                          </button>
                          {openWhy && (
                            <div className="mt-1.5 text-xs leading-relaxed text-muted-foreground [&_.chat-md]:text-xs">
                              <ChatMarkdown>{rec.rationale}</ChatMarkdown>
                            </div>
                          )}
                          {showActions && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void resolveRecommendationAction(
                                    rid,
                                    "apply",
                                    m.id,
                                  )
                                }
                              >
                                Aplicar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  void resolveRecommendationAction(
                                    rid,
                                    "dismiss",
                                    m.id,
                                  )
                                }
                              >
                                Descartar
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              );
            })}
            {thinking && <ThinkingMark />}
            {busy && !streamStatus && state?.step !== "menu" && (
              <p className="text-xs text-muted-foreground">Guardando…</p>
            )}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>
        {threadReady && awayFromBottom && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 gap-1.5 border border-border bg-background/95 shadow-[0_4px_16px_rgba(28,27,25,0.12)] backdrop-blur-sm"
            onClick={goToBottom}
          >
            <ArrowDown className="size-3.5" aria-hidden />
            Ir al final
          </Button>
        )}
        </div>
  );

  const footer = (
        <div className="shrink-0 border-t border-border bg-background px-5 py-4">
          {showChips && (
            <div className="mb-3 flex flex-wrap gap-2">
              {displayChips.map((chip) => (
                <Button
                  key={chip.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy || booting}
                  onClick={() => void submit(chip.value)}
                >
                  {chip.label}
                </Button>
              ))}
            </div>
          )}

          {state?.inputMode === "text" &&
            (attachments.length > 0 || attaching) && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {attachments.map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground"
                  >
                    <Paperclip
                      className="size-3 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="max-w-44 truncate">{a.fileName}</span>
                    <button
                      type="button"
                      aria-label={`Quitar ${a.fileName}`}
                      className="cursor-pointer text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((x) => x.id !== a.id),
                        )
                      }
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </span>
                ))}
                {attaching && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground">
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                    Leyendo…
                  </span>
                )}
              </div>
            )}

          {state?.inputMode === "text" && (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(text);
              }}
            >
              {state.step === "menu" && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.csv,.tsv,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.heic,.gif"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) void handleFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="size-9 shrink-0 p-0 text-muted-foreground"
                    aria-label="Adjuntar documento (PDF, Excel, CSV o foto)"
                    disabled={busy || booting || attaching}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip className="size-4" aria-hidden />
                  </Button>
                </>
              )}
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  // Enter envía; Shift+Enter hace salto de línea.
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void submit(text);
                  }
                }}
                placeholder={state.placeholder}
                disabled={busy || booting}
                autoFocus
                rows={1}
                className="max-h-40 min-h-9 resize-none bg-card py-2"
              />
              <Button
                type="submit"
                disabled={
                  busy ||
                  booting ||
                  attaching ||
                  (!text.trim() && attachments.length === 0)
                }
              >
                Enviar
              </Button>
            </form>
          )}

          {canCancelAdjust && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 w-full text-muted-foreground"
              disabled={busy || booting}
              onClick={cancelAdjust}
            >
              Cancelar
            </Button>
          )}

          {state?.inputMode === "chips" && showChips && (
            <p className="text-xs text-muted-foreground">
              Elige una opción arriba.
            </p>
          )}

          {state?.inputMode === "none" && (
            <Button
              className="w-full"
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              Ver mi foto
            </Button>
          )}

          {state &&
            state.inputMode !== "none" &&
            !showChips &&
            state.inputMode !== "text" && (
              <Button
                className="w-full"
                variant="secondary"
                onClick={() => {
                  const menu = menuState("Volvamos al menú.");
                  setState(menu.state);
                  saveFlowState(menu.state);
                  setMessages((prev) => [...prev, ...menu.messages]);
                  if (conversationId) {
                    void appendMessages(conversationId, menu.messages);
                  }
                }}
              >
                Volver al menú
              </Button>
            )}
        </div>
  );

  if (variant === "dock") {
    if (!open) return null;
    return (
      <aside
        aria-label="Agente"
        className={cn(
          "relative z-10 flex h-full shrink-0 flex-col border-l border-border bg-background",
          resizing && "select-none",
        )}
        style={{ width: dockWidth }}
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar panel del agente"
          aria-valuemin={DOCK_WIDTH_MIN}
          aria-valuemax={DOCK_WIDTH_MAX}
          aria-valuenow={dockWidth}
          tabIndex={0}
          onPointerDown={onResizePointerDown}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 40 : 16;
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              setDockWidth((w) => {
                const next = Math.min(DOCK_WIDTH_MAX, w + step);
                try {
                  localStorage.setItem(DOCK_WIDTH_KEY, String(next));
                } catch {
                  /* ignore */
                }
                return next;
              });
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              setDockWidth((w) => {
                const next = Math.max(DOCK_WIDTH_MIN, w - step);
                try {
                  localStorage.setItem(DOCK_WIDTH_KEY, String(next));
                } catch {
                  /* ignore */
                }
                return next;
              });
            }
          }}
          className={cn(
            "absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none",
            "after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-transparent after:transition-colors",
            "hover:after:bg-primary/40 focus-visible:outline-none focus-visible:after:bg-primary",
            resizing && "after:bg-primary",
          )}
        />
        <div className="shrink-0 border-b border-border px-5 py-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold text-foreground">
                Agente
              </p>
              <p className="text-sm text-muted-foreground">
                Diagnóstico y captura mínima — una pregunta a la vez.
              </p>
            </div>
            {headerActions}
          </div>
        </div>
        {body}
        {footer}
      </aside>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 border-l border-border bg-background p-0 sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 text-left">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <SheetTitle className="font-display text-lg">Agente</SheetTitle>
              <SheetDescription>
                Diagnóstico y captura mínima — una pregunta a la vez.
              </SheetDescription>
            </div>
            {headerActions}
          </div>
        </SheetHeader>
        {body}
        {footer}
      </SheetContent>
    </Sheet>
  );
}
