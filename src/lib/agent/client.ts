import { anthropicChatCompletionStream } from "./anthropic";
import { openaiChatCompletionStream, type ChatCompletionMessage } from "./openai";
import { resolveActiveLlm } from "./models";
import type { ToolDef } from "./tools";

/** Despacha streaming al protocolo del proveedor activo. */
export async function streamChatWithTools(input: {
  messages: ChatCompletionMessage[];
  tools: ToolDef[];
  onTextDelta?: (delta: string, fullText: string) => void;
}): Promise<ChatCompletionMessage> {
  const llm = resolveActiveLlm();
  if (!llm) {
    throw new Error(
      "No hay modelo listo. Conecta una API key en Ajustes → Conexiones y elige un modelo.",
    );
  }

  if (llm.protocol === "anthropic") {
    return anthropicChatCompletionStream({
      apiKey: llm.apiKey,
      baseUrl: llm.baseUrl,
      model: llm.modelId,
      messages: input.messages,
      tools: input.tools,
      onTextDelta: input.onTextDelta,
    });
  }

  return openaiChatCompletionStream({
    apiKey: llm.apiKey,
    baseUrl: llm.baseUrl,
    model: llm.modelId,
    messages: input.messages,
    tools: input.tools,
    onTextDelta: input.onTextDelta,
  });
}
