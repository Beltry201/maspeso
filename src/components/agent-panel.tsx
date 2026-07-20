import { useEffect, useRef, useState } from "react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ModelPicker } from "@/components/model-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
import { getRecommendationsByIds } from "@/lib/agent/recommendations";
import {
  appendMessages,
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
  type OnboardingState,
} from "@/lib/onboarding";
import type { Recommendation } from "@/lib/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLedgerChanged: () => void;
  hasData: boolean;
  onOpenConnections: () => void;
  /** Sube cuando se guardan keys en Conexiones → refresca el picker. */
  connectionsEpoch: number;
};

const DIAGNOSE_PROMPT =
  "Revisa mi foto del dinero: ¿cómo estoy? Dame orden de ataque de deudas si hay, y si ves fugas en suscripciones o fijos. Sé concreto.";

export function AgentPanel({
  open,
  onOpenChange,
  onLedgerChanged,
  hasData,
  onOpenConnections,
  connectionsEpoch,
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
  const bottomRef = useRef<HTMLDivElement>(null);
  const streamingIdRef = useRef<string | null>(null);
  const hasDataRef = useRef(hasData);
  hasDataRef.current = hasData;

  useEffect(() => {
    setModel(loadSelectedModel());
  }, [open, connectionsEpoch]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setText("");
    setBooting(true);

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

        if (inProgress && savedFlow && stored.length > 0) {
          setMessages(stored);
          setState(savedFlow);
          return;
        }

        if (hasDataRef.current) {
          const menu = menuState(
            stored.length > 0
              ? "Aquí estoy. ¿Ajustamos algo o revisamos tu foto?"
              : "Ya tienes foto. Pregúntame o ajusta lo que falte.",
          );
          if (stored.length > 0) {
            setMessages([...stored, ...menu.messages]);
            await appendMessages(convId, menu.messages);
          } else {
            setMessages(menu.messages);
            await appendMessages(convId, menu.messages);
          }
          setState(menu.state);
          saveFlowState(menu.state);
          return;
        }

        if (stored.length > 0 && savedFlow) {
          setMessages(stored);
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
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, state]);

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

  async function runLlm(userText: string) {
    const isDiagnose = userText === "diagnose";
    const prompt = isDiagnose ? DIAGNOSE_PROMPT : userText;
    const displayUser = isDiagnose ? "Diagnóstico" : userText;

    setBusy(true);
    setText("");
    setStreamStatus("writing");
    try {
      const result = await runAgentTurn({
        userText: prompt,
        conversationId,
        recentMessages: messages,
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
    if (!trimmed) return;

    const isMenuFreeText =
      state.step === "menu" &&
      (!MENU_CHIP_VALUES.has(trimmed) || trimmed === "diagnose");

    if (isMenuFreeText) {
      await runLlm(trimmed);
      return;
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

  const showChips =
    !!state && state.chips.length > 0 && state.inputMode !== "none";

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
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <ModelPicker
                key={connectionsEpoch}
                locked={busy || booting}
                value={model}
                onChange={setModel}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={onOpenConnections}
              >
                {hasUsableLlm() ? "Conexiones" : "Conectar API"}
              </Button>
            </div>
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1 px-5">
          <div className="flex flex-col gap-3 py-4">
            {booting && (
              <p className="text-xs text-muted-foreground">Cargando…</p>
            )}
            {messages.map((m) => {
              const isStreaming =
                busy && m.role === "assistant" && m.id === streamingId;
              const showBubble =
                m.body.length > 0 ||
                (isStreaming && streamStatus === "writing");
              if (!showBubble && m.role === "assistant") return null;
              return (
                <div key={m.id} className="flex flex-col gap-1.5">
                  <div
                    className={
                      m.role === "assistant"
                        ? "max-w-[90%] rounded-2xl bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground"
                        : "ml-auto max-w-[85%] rounded-2xl bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground"
                    }
                  >
                    {m.role === "assistant" ? (
                      <>
                        <ChatMarkdown>{m.body}</ChatMarkdown>
                        {isStreaming && streamStatus === "writing" && (
                          <span
                            aria-hidden
                            className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-foreground/70"
                          />
                        )}
                      </>
                    ) : (
                      m.body
                    )}
                  </div>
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
            {busy && state?.step === "menu" && streamStatus === "tools" && (
              <p className="text-xs text-muted-foreground">
                Revisando tu foto…
              </p>
            )}
            {busy &&
              state?.step === "menu" &&
              streamStatus === "writing" &&
              !streamingId && (
                <p className="text-xs text-muted-foreground">Pensando…</p>
              )}
            {busy && state?.step !== "menu" && (
              <p className="text-xs text-muted-foreground">Guardando…</p>
            )}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>

        <div className="shrink-0 border-t border-border bg-background px-5 py-4">
          {showChips && (
            <div className="mb-3 flex flex-wrap gap-2">
              {state.chips.map((chip) => (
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

          {state?.inputMode === "text" && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(text);
              }}
            >
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={state.placeholder}
                disabled={busy || booting}
                autoFocus
                className="bg-card"
              />
              <Button type="submit" disabled={busy || booting || !text.trim()}>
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
      </SheetContent>
    </Sheet>
  );
}
