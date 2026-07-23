import { agentFetch } from "./http";
import { readSseLines } from "./sse";
import type { ToolDef } from "./tools";

export type ChatRole = "system" | "user" | "assistant" | "tool";

/** Parte multimodal (formato OpenAI); Anthropic la convierte a sus bloques. */
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type ChatCompletionMessage = {
  role: ChatRole;
  content: string | ContentPart[] | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type StreamHandlers = {
  onTextDelta?: (delta: string, fullText: string) => void;
};

type ToolCallAcc = {
  id: string;
  name: string;
  arguments: string;
};

/** OpenAI Chat Completions streaming — también xAI / proxies compatibles. */
export async function openaiChatCompletionStream(input: {
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: ChatCompletionMessage[];
  tools: ToolDef[];
  onTextDelta?: (delta: string, fullText: string) => void;
}): Promise<ChatCompletionMessage> {
  const url = `${input.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const res = await agentFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.apiKey}`,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      model: input.model,
      messages: input.messages,
      tools: input.tools,
      tool_choice: "auto",
      temperature: 0.4,
      stream: true,
    }),
  });

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { error?: { message?: string } };
      if (err.error?.message) msg = err.error.message;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }

  let content = "";
  const toolAcc = new Map<number, ToolCallAcc>();

  for await (const line of readSseLines(res)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;

    let chunk: {
      choices?: Array<{
        delta?: {
          content?: string | null;
          tool_calls?: Array<{
            index: number;
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
      error?: { message?: string };
    };
    try {
      chunk = JSON.parse(payload);
    } catch {
      continue;
    }
    if (chunk.error?.message) throw new Error(chunk.error.message);

    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (delta.content) {
      content += delta.content;
      input.onTextDelta?.(delta.content, content);
    }

    for (const tc of delta.tool_calls ?? []) {
      const prev = toolAcc.get(tc.index) ?? {
        id: "",
        name: "",
        arguments: "",
      };
      if (tc.id) prev.id = tc.id;
      if (tc.function?.name) prev.name += tc.function.name;
      if (tc.function?.arguments) prev.arguments += tc.function.arguments;
      toolAcc.set(tc.index, prev);
    }
  }

  const toolCalls: ToolCall[] = [...toolAcc.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, t]) => ({
      id: t.id || crypto.randomUUID(),
      type: "function" as const,
      function: { name: t.name, arguments: t.arguments },
    }));

  return {
    role: "assistant",
    content: content || null,
    tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
  };
}
