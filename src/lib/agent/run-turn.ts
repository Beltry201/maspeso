import type { ChatMessage } from "../onboarding";
import type { Recommendation } from "../types";
import { streamChatWithTools } from "./client";
import { hasUsableLlm, loadSelectedModel, resolveActiveLlm } from "./models";
import type { PendingChange } from "./mutations";
import type { ChatCompletionMessage } from "./openai";
import { listOpenRecommendations } from "./recommendations";
import { MASTER_AGENT_SYSTEM_PROMPT } from "./system-prompt";
import { AGENT_TOOLS, executeTool } from "./tools";

const MAX_TOOL_ROUNDS = 8;

export type AgentTurnResult = {
  replies: ChatMessage[];
  recommendations: Recommendation[];
  pendingChanges: PendingChange[];
};

export type AgentTurnHandlers = {
  onUserMessage?: (msg: ChatMessage) => void;
  onAssistantStart?: (msg: ChatMessage) => void;
  onAssistantDelta?: (fullText: string) => void;
  onStatus?: (status: "writing" | "tools") => void;
};

function assistantMsg(
  body: string,
  meta?: ChatMessage["meta"],
  id?: string,
): ChatMessage {
  return {
    id: id ?? crypto.randomUUID(),
    role: "assistant",
    body,
    meta,
  };
}

function userMsg(body: string): ChatMessage {
  return { id: crypto.randomUUID(), role: "user", body };
}

/** Turno libre del agente con streaming + propuestas de mutación. */
export async function runAgentTurn(input: {
  userText: string;
  conversationId: string | null;
  recentMessages: ChatMessage[];
  handlers?: AgentTurnHandlers;
}): Promise<AgentTurnResult> {
  const userReply = userMsg(input.userText);
  input.handlers?.onUserMessage?.(userReply);

  if (!hasUsableLlm()) {
    const sel = loadSelectedModel();
    const fail = assistantMsg(
      `Para usar ${sel.provider === "xai" ? "Grok" : sel.provider === "anthropic" ? "Claude" : "este modelo"} necesito la API key. Ábrela en Conexiones, guárdala, y vuelve a preguntarme.`,
    );
    input.handlers?.onAssistantStart?.(fail);
    return {
      replies: [userReply, fail],
      recommendations: [],
      pendingChanges: [],
    };
  }

  const active = resolveActiveLlm();
  const assistantId = crypto.randomUUID();
  const placeholder = assistantMsg("", undefined, assistantId);
  input.handlers?.onAssistantStart?.(placeholder);

  const history: ChatCompletionMessage[] = [
    { role: "system", content: MASTER_AGENT_SYSTEM_PROMPT },
    ...input.recentMessages.slice(-12).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.body,
    })),
    { role: "user", content: input.userText },
  ];

  const createdRecIds: string[] = [];
  const pendingChanges: PendingChange[] = [];
  let rounds = 0;
  let streamedText = "";

  while (rounds < MAX_TOOL_ROUNDS) {
    rounds += 1;
    input.handlers?.onStatus?.("writing");
    streamedText = "";

    const message = await streamChatWithTools({
      messages: history,
      tools: AGENT_TOOLS,
      onTextDelta: (_delta, full) => {
        streamedText = full;
        input.handlers?.onAssistantDelta?.(full);
      },
    });

    const toolCalls = message.tool_calls ?? [];
    if (toolCalls.length === 0) {
      let text = (message.content ?? streamedText).trim();
      if (!text && pendingChanges.length > 0) {
        text =
          pendingChanges.length === 1
            ? `Propongo este cambio. Si te parece bien, toca Aplicar.`
            : `Propongo ${pendingChanges.length} cambios. Revisa y toca Aplicar en los que quieras.`;
      }
      const body =
        text ||
        "Revisé tu foto, pero no tengo una respuesta clara aún. ¿Qué quieres priorizar: deudas, fugas o si te alcanza este mes?";
      input.handlers?.onAssistantDelta?.(body);

      const open = await listOpenRecommendations();
      const fresh = open.filter((r) => createdRecIds.includes(r.id));
      const finalMsg = assistantMsg(
        body,
        {
          recommendationIds: fresh.map((r) => r.id),
          pendingChanges:
            pendingChanges.length > 0 ? pendingChanges : undefined,
        },
        assistantId,
      );
      return {
        replies: [userReply, finalMsg],
        recommendations: fresh,
        pendingChanges,
      };
    }

    input.handlers?.onAssistantDelta?.("");
    input.handlers?.onStatus?.("tools");

    history.push({
      role: "assistant",
      content: message.content,
      tool_calls: toolCalls,
    });

    for (const call of toolCalls) {
      const result = await executeTool(
        call.function.name,
        call.function.arguments,
        {
          conversationId: input.conversationId,
          pendingChanges,
        },
      );
      if (
        call.function.name === "createRecommendation" &&
        result.ok &&
        result.data &&
        typeof result.data === "object" &&
        "id" in result.data
      ) {
        createdRecIds.push(String((result.data as { id: string }).id));
      }
      history.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }

  const failBody = `Me enredé con demasiados pasos internos (${active?.label ?? "el modelo"}). Pregúntame de nuevo, más concreto.`;
  input.handlers?.onAssistantDelta?.(failBody);
  const fail = assistantMsg(
    failBody,
    pendingChanges.length > 0 ? { pendingChanges } : undefined,
    assistantId,
  );
  return {
    replies: [userReply, fail],
    recommendations: [],
    pendingChanges,
  };
}
