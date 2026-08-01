import type { ChatMessage } from "../onboarding";
import type { Recommendation } from "../types";
import { track } from "../analytics";
import { loadProfile } from "../ledger";
import {
  attachmentsAsText,
  toStoredAttachment,
  type AgentAttachment,
} from "./attachments";
import { streamChatWithTools } from "./client";
import { hasUsableLlm, loadSelectedModel, resolveActiveLlm } from "./models";
import type { PendingChange } from "./mutations";
import type { ChatCompletionMessage, ContentPart } from "./openai";
import { listOpenRecommendations } from "./recommendations";
import { buildSystemPrompt } from "./system-prompt";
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

function userMsg(body: string, meta?: ChatMessage["meta"]): ChatMessage {
  return { id: crypto.randomUUID(), role: "user", body, meta };
}

/** Cuerpo de un mensaje pasado + texto de sus adjuntos (capado) para el LLM. */
function historyContent(m: ChatMessage): string {
  const attachments = m.meta?.attachments;
  if (!attachments || attachments.length === 0) return m.body;
  return m.body + attachmentsAsText(attachments, { forHistory: true });
}

/** Turno libre del agente con streaming + propuestas de mutación. */
export async function runAgentTurn(input: {
  userText: string;
  conversationId: string | null;
  recentMessages: ChatMessage[];
  attachments?: AgentAttachment[];
  handlers?: AgentTurnHandlers;
}): Promise<AgentTurnResult> {
  const attachments = input.attachments ?? [];
  const userReply = userMsg(
    input.userText,
    attachments.length > 0
      ? { attachments: attachments.map(toStoredAttachment) }
      : undefined,
  );
  input.handlers?.onUserMessage?.(userReply);

  if (!hasUsableLlm()) {
    const sel = loadSelectedModel();
    const fail = assistantMsg(
      `Para usar ${sel.provider === "xai" ? "Grok" : sel.provider === "anthropic" ? "Claude" : "este modelo"} necesito la API key. Ábrela en Ajustes → Conexiones, guárdala, y vuelve a preguntarme.`,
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

  const profile = await loadProfile().catch(() => null);

  // Turno actual: texto + texto extraído de adjuntos; fotos/escaneados como imagen.
  const confirmNudge =
    /^(sí|si|ok|okay|dale|confirmo|listo|yes|de acuerdo|aplicar)$/i.test(
      input.userText.trim(),
    )
      ? "\n\n[Sistema: el usuario confirma. Si acordaron un cambio al ledger y aún no hay chip Aplicar, LLAMA proposeChange ahora con la mutación concreta. No digas «Toca Aplicar» sin haber propuesto el cambio en este turno.]"
      : "";
  const turnText =
    input.userText + attachmentsAsText(attachments) + confirmNudge;
  const images = attachments.flatMap((a) => a.images ?? []);
  const turnContent: string | ContentPart[] =
    images.length > 0
      ? [
          { type: "text", text: turnText },
          ...images.map(
            (im): ContentPart => ({
              type: "image_url",
              image_url: { url: `data:${im.mime};base64,${im.base64}` },
            }),
          ),
        ]
      : turnText;

  const history: ChatCompletionMessage[] = [
    { role: "system", content: buildSystemPrompt(profile) },
    ...input.recentMessages.slice(-12).map((m) => ({
      role: m.role as "user" | "assistant",
      content: historyContent(m),
    })),
    { role: "user", content: turnContent },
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
      const rawContent =
        typeof message.content === "string" ? message.content : "";
      let text = (rawContent || streamedText).trim();

      // Prometió chip Aplicar sin encolar mutación → un round más con corrección.
      const promisedApply =
        pendingChanges.length === 0 &&
        createdRecIds.length === 0 &&
        /toca\s+aplicar|cambio\s+propuesto|para\s+guardar|¿(?:me\s+)?aplic(?:o|amos)\??|quieres\s+que\s+(?:lo\s+)?(?:aplique|actualice)/i.test(
          text,
        );
      if (promisedApply && rounds < MAX_TOOL_ROUNDS) {
        history.push({ role: "assistant", content: text });
        history.push({
          role: "user",
          content:
            "[sistema interno] Prometiste un chip Aplicar o pediste confirmación de un cambio, pero NO llamaste proposeChange en este turno. Llama proposeChange YA con la mutación exacta. Sin esa tool el usuario no ve la cajita Aplicar. No vuelvas a decir 'Toca Aplicar' sin tool.",
        });
        input.handlers?.onAssistantDelta?.("");
        input.handlers?.onStatus?.("tools");
        continue;
      }

      if (!text && pendingChanges.length > 0) {
        text =
          pendingChanges.length === 1
            ? `Propongo este cambio. Si te parece bien, toca Aplicar.`
            : `Propongo ${pendingChanges.length} cambios. Revisa y toca Aplicar en los que quieras:\n${pendingChanges
                .map((c, i) => `${i + 1}. ${c.summary}`)
                .join("\n")}`;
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
      void track("agent.tool", { tool: call.function.name });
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

  const failBody =
    pendingChanges.length > 0 || createdRecIds.length > 0
      ? `Llegué al límite de pasos internos (${active?.label ?? "el modelo"}). Revisa lo pendiente abajo (Aplicar) o reformula en una sola petición.`
      : `Me enredé con demasiados pasos internos (${active?.label ?? "el modelo"}). Pregúntame de nuevo, más concreto.`;
  input.handlers?.onAssistantDelta?.(failBody);

  const open = await listOpenRecommendations();
  const fresh = open.filter((r) => createdRecIds.includes(r.id));
  const fail = assistantMsg(
    failBody,
    {
      recommendationIds: fresh.length > 0 ? fresh.map((r) => r.id) : undefined,
      pendingChanges: pendingChanges.length > 0 ? pendingChanges : undefined,
    },
    assistantId,
  );
  return {
    replies: [userReply, fail],
    recommendations: fresh,
    pendingChanges,
  };
}
