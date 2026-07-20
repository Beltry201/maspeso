import { useEffect, useRef, useState } from "react";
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
  appendMessages,
  ensureMainConversation,
  loadMessages,
} from "@/lib/conversation";
import {
  advanceOnboarding,
  clearFlowState,
  initialOnboarding,
  loadFlowState,
  menuState,
  saveFlowState,
  type ChatMessage,
  type OnboardingState,
} from "@/lib/onboarding";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLedgerChanged: () => void;
  hasData: boolean;
};

export function AgentPanel({
  open,
  onOpenChange,
  onLedgerChanged,
  hasData,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [state, setState] = useState<OnboardingState | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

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

        const savedFlow = loadFlowState();
        const midOnboarding =
          savedFlow &&
          savedFlow.step !== "menu" &&
          savedFlow.step !== "done" &&
          savedFlow.draft.source !== "menu";

        if (hasData && !midOnboarding) {
          const menu = menuState(
            stored.length > 0
              ? "Aquí estoy. ¿Ajustamos algo de tu foto?"
              : "Ya tienes foto. ¿Qué quieres ajustar?",
          );
          const seed =
            stored.length > 0
              ? stored
              : menu.messages;
          // Si hay historial, solo añade el prompt del menú si el último no es menú reciente
          if (stored.length > 0) {
            setMessages([...stored, ...menu.messages]);
            await appendMessages(convId, menu.messages);
          } else {
            setMessages(seed);
            await appendMessages(convId, seed);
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
        setMessages([
          {
            id: crypto.randomUUID(),
            role: "assistant",
            body:
              err instanceof Error
                ? `No pude cargar el chat: ${err.message}`
                : "No pude cargar el chat.",
          },
        ]);
        setState(menuState().state);
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, hasData]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function submit(value: string) {
    if (!state || state.inputMode === "none" || busy || booting) return;
    const trimmed = value.trim();
    if (!trimmed) return;

    setBusy(true);
    setText("");
    try {
      const result = await advanceOnboarding(state, trimmed);
      setMessages((prev) => [...prev, ...result.replies]);
      setState(result.state);
      saveFlowState(result.state);
      if (result.state.step === "menu" || result.state.step === "done") {
        // mantener menú en storage
      }
      if (conversationId) {
        await appendMessages(conversationId, result.replies);
      }
      if (result.refreshed) onLedgerChanged();
      if (result.closePanel) {
        clearFlowState();
        saveFlowState(result.state);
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
      if (conversationId) await appendMessages(conversationId, [fail]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-l border-border bg-background p-0 sm:max-w-md"
      >
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-display text-lg">Agente</SheetTitle>
          <SheetDescription>
            Captura mínima — una pregunta a la vez.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1 px-5">
          <div className="flex flex-col gap-3 py-4">
            {booting && (
              <p className="text-xs text-muted-foreground">Cargando…</p>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.role === "assistant"
                    ? "max-w-[90%] rounded-2xl bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground"
                    : "ml-auto max-w-[85%] rounded-2xl bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground"
                }
              >
                {m.body}
              </div>
            ))}
            {busy && (
              <p className="text-xs text-muted-foreground">Guardando…</p>
            )}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>

        <div className="border-t border-border px-5 py-4">
          {state && state.chips.length > 0 && state.inputMode !== "none" && (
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

          {state?.inputMode === "chips" && (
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
        </div>
      </SheetContent>
    </Sheet>
  );
}
