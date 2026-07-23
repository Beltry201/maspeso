/**
 * Compleción JSON sin tools — para análisis de extractos.
 * Soporta texto y (opcional) imagen base64.
 */
import { agentFetch } from "./http";
import { resolveActiveLlm } from "./models";

export type JsonCompletionInput = {
  system: string;
  userText: string;
  /** base64 puro + mime; varias para PDFs escaneados multi-página */
  images?: Array<{ mime: string; base64: string }>;
};

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("El modelo no devolvió JSON válido");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

export async function jsonCompletion(
  input: JsonCompletionInput,
): Promise<unknown> {
  const llm = resolveActiveLlm();
  if (!llm) {
    throw new Error(
      "No hay modelo listo. Conecta una API key en Ajustes → Conexiones.",
    );
  }

  if (llm.protocol === "anthropic") {
    return anthropicJson(llm, input);
  }
  return openaiJson(llm, input);
}

async function openaiJson(
  llm: NonNullable<ReturnType<typeof resolveActiveLlm>>,
  input: JsonCompletionInput,
): Promise<unknown> {
  const content: Array<Record<string, unknown>> = [
    { type: "text", text: input.userText },
  ];
  for (const image of input.images ?? []) {
    content.push({
      type: "image_url",
      image_url: {
        url: `data:${image.mime};base64,${image.base64}`,
      },
    });
  }

  const url = `${llm.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const res = await agentFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${llm.apiKey}`,
    },
    body: JSON.stringify({
      model: llm.modelId,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: input.system },
        { role: "user", content },
      ],
    }),
  });

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message ?? `HTTP ${res.status}`);
  }
  const text = data.choices?.[0]?.message?.content ?? "";
  return extractJson(text);
}

async function anthropicJson(
  llm: NonNullable<ReturnType<typeof resolveActiveLlm>>,
  input: JsonCompletionInput,
): Promise<unknown> {
  const content: Array<Record<string, unknown>> = [];
  for (const image of input.images ?? []) {
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: image.mime,
        data: image.base64,
      },
    });
  }
  content.push({ type: "text", text: input.userText });

  const url = `${llm.baseUrl.replace(/\/$/, "")}/v1/messages`;
  const res = await agentFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": llm.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: llm.modelId,
      max_tokens: 8192,
      temperature: 0.2,
      system: `${input.system}\n\nResponde SOLO con un objeto JSON válido, sin markdown.`,
      messages: [{ role: "user", content }],
    }),
  });

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message ?? `HTTP ${res.status}`);
  }
  const text = (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("\n");
  return extractJson(text);
}
