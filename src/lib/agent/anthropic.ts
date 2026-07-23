import { agentFetch } from "./http";
import type { ChatCompletionMessage, ToolCall } from "./openai";
import { readSseLines } from "./sse";
import type { ToolDef } from "./tools";

type AnthropicContentBlock =
  | { type: "text"; text: string }
  | {
      type: "image";
      source: { type: "base64"; media_type: string; data: string };
    }
  | {
      type: "tool_use";
      id: string;
      name: string;
      input: Record<string, unknown>;
    }
  | {
      type: "tool_result";
      tool_use_id: string;
      content: string;
    };

type AnthropicMessage = {
  role: "user" | "assistant";
  content: string | AnthropicContentBlock[];
};

function toAnthropicTools(tools: ToolDef[]) {
  return tools.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters,
  }));
}

/** Convierte historial estilo OpenAI → Messages API de Anthropic. */
export function toAnthropicMessages(messages: ChatCompletionMessage[]): {
  system: string;
  messages: AnthropicMessage[];
} {
  let system = "";
  const out: AnthropicMessage[] = [];

  for (const m of messages) {
    if (m.role === "system") {
      if (typeof m.content === "string") {
        system += (system ? "\n\n" : "") + m.content;
      }
      continue;
    }

    if (m.role === "user") {
      if (Array.isArray(m.content)) {
        const blocks: AnthropicContentBlock[] = [];
        for (const part of m.content) {
          if (part.type === "text") {
            blocks.push({ type: "text", text: part.text });
          } else {
            // data URL (data:mime;base64,...) → bloque base64 de Anthropic.
            const match = part.image_url.url.match(
              /^data:([^;]+);base64,(.+)$/,
            );
            if (match) {
              blocks.push({
                type: "image",
                source: {
                  type: "base64",
                  media_type: match[1]!,
                  data: match[2]!,
                },
              });
            }
          }
        }
        out.push({ role: "user", content: blocks });
      } else {
        out.push({ role: "user", content: m.content ?? "" });
      }
      continue;
    }

    if (m.role === "assistant") {
      const blocks: AnthropicContentBlock[] = [];
      if (typeof m.content === "string" && m.content) {
        blocks.push({ type: "text", text: m.content });
      }
      for (const call of m.tool_calls ?? []) {
        let input: Record<string, unknown> = {};
        try {
          input = JSON.parse(call.function.arguments || "{}") as Record<
            string,
            unknown
          >;
        } catch {
          input = {};
        }
        blocks.push({
          type: "tool_use",
          id: call.id,
          name: call.function.name,
          input,
        });
      }
      if (blocks.length === 0) blocks.push({ type: "text", text: "" });
      out.push({ role: "assistant", content: blocks });
      continue;
    }

    if (m.role === "tool") {
      const block: AnthropicContentBlock = {
        type: "tool_result",
        tool_use_id: m.tool_call_id ?? "",
        content: typeof m.content === "string" ? m.content : "",
      };
      const last = out[out.length - 1];
      if (last?.role === "user" && Array.isArray(last.content)) {
        last.content.push(block);
      } else {
        out.push({ role: "user", content: [block] });
      }
    }
  }

  return { system, messages: out };
}

type ToolUseAcc = {
  id: string;
  name: string;
  json: string;
};

/** Anthropic Messages API con stream SSE. */
export async function anthropicChatCompletionStream(input: {
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: ChatCompletionMessage[];
  tools: ToolDef[];
  onTextDelta?: (delta: string, fullText: string) => void;
}): Promise<ChatCompletionMessage> {
  const { system, messages } = toAnthropicMessages(input.messages);
  const url = `${input.baseUrl.replace(/\/$/, "")}/v1/messages`;

  const res = await agentFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": input.apiKey,
      "anthropic-version": "2023-06-01",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: 4096,
      system: system || undefined,
      messages,
      tools: toAnthropicTools(input.tools),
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
  const tools = new Map<number, ToolUseAcc>();
  let eventName = "";

  for await (const line of readSseLines(res)) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
      continue;
    }
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload) continue;

    let data: {
      type?: string;
      index?: number;
      content_block?: {
        type?: string;
        id?: string;
        name?: string;
        text?: string;
      };
      delta?: {
        type?: string;
        text?: string;
        partial_json?: string;
      };
      error?: { message?: string };
    };
    try {
      data = JSON.parse(payload);
    } catch {
      continue;
    }

    if (data.error?.message) throw new Error(data.error.message);
    const type = data.type ?? eventName;

    if (type === "content_block_start" && data.content_block) {
      const idx = data.index ?? 0;
      if (data.content_block.type === "tool_use") {
        tools.set(idx, {
          id: data.content_block.id ?? "",
          name: data.content_block.name ?? "",
          json: "",
        });
      }
    }

    if (type === "content_block_delta" && data.delta) {
      if (data.delta.type === "text_delta" && data.delta.text) {
        content += data.delta.text;
        input.onTextDelta?.(data.delta.text, content);
      }
      if (
        data.delta.type === "input_json_delta" &&
        data.delta.partial_json != null
      ) {
        const idx = data.index ?? 0;
        const acc = tools.get(idx);
        if (acc) {
          acc.json += data.delta.partial_json;
          tools.set(idx, acc);
        }
      }
    }
  }

  const toolCalls: ToolCall[] = [...tools.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, t]) => {
      let args = t.json || "{}";
      try {
        JSON.parse(args);
      } catch {
        args = "{}";
      }
      return {
        id: t.id || crypto.randomUUID(),
        type: "function" as const,
        function: { name: t.name, arguments: args },
      };
    });

  return {
    role: "assistant",
    content: content || null,
    tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
  };
}
