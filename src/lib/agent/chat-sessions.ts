/**
 * Store de sesiones de chat — vive a nivel de módulo para que los turnos del
 * LLM sigan corriendo al cambiar de chat, y la lista muestre estados
 * (corriendo / completado sin leer) por conversación.
 */
import { useSyncExternalStore } from "react";
import {
  appendMessages,
  deleteMessages,
  getConversationTitle,
  loadMessages,
  NEW_CHAT_TITLE,
  renameConversation,
  updateMessageMeta as dbUpdateMessageMeta,
} from "../conversation";
import { errorMessage, logError } from "../diagnostics";
import type { ChatMessage } from "../onboarding";
import type { AgentAttachment } from "./attachments";

export type RunState = "idle" | "running" | "done";

export type ChatSession = {
  conversationId: string;
  messages: ChatMessage[];
  loaded: boolean;
  /** done = terminó mientras el chat no estaba visible (badge en la lista). */
  run: RunState;
  streamStatus: "writing" | "tools" | null;
  streamingId: string | null;
};

export type ChatSessionsSnapshot = {
  sessions: Record<string, ChatSession>;
  /** Sube cuando cambia la lista (título nuevo, actividad) → recargar sidebar. */
  listEpoch: number;
};

/** Borrador del composer por chat — sobrevive a navegar entre vistas/chats. */
export type ChatDraft = { text: string; attachments: AgentAttachment[] };

const drafts = new Map<string, ChatDraft>();

export function getDraft(conversationId: string): ChatDraft | null {
  return drafts.get(conversationId) ?? null;
}

export function saveDraft(
  conversationId: string,
  patch: Partial<ChatDraft>,
): void {
  const cur = drafts.get(conversationId) ?? { text: "", attachments: [] };
  drafts.set(conversationId, { ...cur, ...patch });
}

export function clearDraft(conversationId: string): void {
  drafts.delete(conversationId);
}

/** El modelo manda decenas de trozos por segundo; se pintan agrupados. */
const STREAM_PAINT_MS = 60;

const sessions = new Map<string, ChatSession>();
let activeId: string | null = null;
let listEpoch = 0;
let snapshot: ChatSessionsSnapshot = { sessions: {}, listEpoch };
const listeners = new Set<() => void>();

function emit() {
  snapshot = { sessions: Object.fromEntries(sessions), listEpoch };
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useChatSessions(): ChatSessionsSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot);
}

function ensure(conversationId: string): ChatSession {
  let s = sessions.get(conversationId);
  if (!s) {
    s = {
      conversationId,
      messages: [],
      loaded: false,
      run: "idle",
      streamStatus: null,
      streamingId: null,
    };
    sessions.set(conversationId, s);
  }
  return s;
}

function patch(conversationId: string, partial: Partial<ChatSession>) {
  const s = ensure(conversationId);
  sessions.set(conversationId, { ...s, ...partial });
  emit();
}

/** El chat visible en pantalla: sus turnos terminan en "idle", no en "done". */
export function setActiveConversation(conversationId: string | null) {
  activeId = conversationId;
  if (conversationId) markSeen(conversationId);
}

export function markSeen(conversationId: string) {
  const s = sessions.get(conversationId);
  if (s?.run === "done") patch(conversationId, { run: "idle" });
}

export async function loadSession(
  conversationId: string,
): Promise<ChatSession> {
  const s = ensure(conversationId);
  if (s.loaded || s.run === "running") return sessions.get(conversationId)!;
  const messages = await loadMessages(conversationId);
  patch(conversationId, { messages, loaded: true });
  return sessions.get(conversationId)!;
}

/** Mensajes locales (flujo scripted, notas de confirmación) + persistencia. */
export async function appendToSession(
  conversationId: string,
  messages: ChatMessage[],
): Promise<void> {
  if (messages.length === 0) return;
  const s = ensure(conversationId);
  patch(conversationId, { messages: [...s.messages, ...messages] });
  await appendMessages(conversationId, messages);
  listEpoch += 1;
  emit();
}

export async function updateSessionMessageMeta(
  conversationId: string,
  messageId: string,
  meta: ChatMessage["meta"],
): Promise<void> {
  const s = ensure(conversationId);
  patch(conversationId, {
    messages: s.messages.map((m) =>
      m.id === messageId ? { ...m, meta } : m,
    ),
  });
  await dbUpdateMessageMeta(messageId, meta);
}

/** Trunca el hilo desde un mensaje (edición). Devuelve el historial previo. */
export async function truncateSessionFrom(
  conversationId: string,
  messageId: string,
): Promise<ChatMessage[] | null> {
  const s = ensure(conversationId);
  const idx = s.messages.findIndex((m) => m.id === messageId);
  if (idx < 0) return null;
  const prior = s.messages.slice(0, idx);
  const removedIds = s.messages.slice(idx).map((m) => m.id);
  patch(conversationId, { messages: prior });
  await deleteMessages(removedIds);
  return prior;
}

/**
 * Turno del LLM. Corre aunque el usuario cambie de chat; al terminar marca
 * "done" si el chat ya no está activo.
 */
export async function sendTurn(
  conversationId: string,
  input: {
    prompt: string;
    displayUser: string;
    attachments?: AgentAttachment[];
    /** Historial explícito (edición de mensaje); por defecto el de la sesión. */
    history?: ChatMessage[];
  },
): Promise<void> {
  const start = ensure(conversationId);
  if (start.run === "running") return;
  patch(conversationId, { run: "running", streamStatus: "writing" });

  // Auto-título estilo Claude: el primer mensaje nombra el chat.
  try {
    const title = await getConversationTitle(conversationId);
    if (title === NEW_CHAT_TITLE) {
      await renameConversation(
        conversationId,
        input.displayUser.slice(0, 48) || NEW_CHAT_TITLE,
      );
      listEpoch += 1;
      emit();
    }
  } catch {
    /* el título no bloquea el turno */
  }

  const setMessages = (fn: (prev: ChatMessage[]) => ChatMessage[]) => {
    const s = ensure(conversationId);
    patch(conversationId, { messages: fn(s.messages) });
  };

  let latestText = "";
  let paintTimer: ReturnType<typeof setTimeout> | null = null;
  const paint = () => {
    paintTimer = null;
    const id = sessions.get(conversationId)?.streamingId;
    if (!id) return;
    const body = latestText;
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, body } : m)));
  };
  const cancelPaint = () => {
    if (paintTimer) clearTimeout(paintTimer);
    paintTimer = null;
  };

  try {
    // El rail usa este store al arrancar; el agente completo, solo al hablarle.
    const { runAgentTurn } = await import("./run-turn");
    const result = await runAgentTurn({
      userText: input.prompt,
      conversationId,
      recentMessages: input.history ?? ensure(conversationId).messages,
      attachments: input.attachments,
      handlers: {
        onUserMessage: (msg) => {
          setMessages((prev) => [
            ...prev,
            { ...msg, body: input.displayUser },
          ]);
        },
        onAssistantStart: (msg) => {
          patch(conversationId, { streamingId: msg.id });
          setMessages((prev) => [...prev, msg]);
        },
        onAssistantDelta: (fullText) => {
          latestText = fullText;
          paintTimer ??= setTimeout(paint, STREAM_PAINT_MS);
        },
        onStatus: (status) => patch(conversationId, { streamStatus: status }),
      },
    });

    cancelPaint();
    const replies = result.replies.map((m, i) =>
      i === 0 && m.role === "user" ? { ...m, body: input.displayUser } : m,
    );
    const finalAssistant = replies.find((m) => m.role === "assistant");
    if (finalAssistant) {
      setMessages((prev) =>
        prev.map((m) => (m.id === finalAssistant.id ? finalAssistant : m)),
      );
    }
    await appendMessages(conversationId, replies);
  } catch (err) {
    cancelPaint();
    logError("agent", errorMessage(err), { kind: "model_turn" });
    const streamingId = sessions.get(conversationId)?.streamingId;
    const fail: ChatMessage = {
      id: streamingId ?? crypto.randomUUID(),
      role: "assistant",
      body:
        err instanceof Error
          ? `No pude hablar con el modelo: ${err.message}`
          : "No pude hablar con el modelo.",
    };
    setMessages((prev) =>
      streamingId
        ? prev.map((m) => (m.id === streamingId ? fail : m))
        : [...prev, fail],
    );
    await appendMessages(conversationId, [fail]).catch(() => undefined);
  } finally {
    listEpoch += 1;
    patch(conversationId, {
      run: activeId === conversationId ? "idle" : "done",
      streamStatus: null,
      streamingId: null,
    });
  }
}
