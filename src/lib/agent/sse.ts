/** Lee un body SSE línea a línea (OpenAI / Anthropic). */
export async function* readSseLines(
  res: Response,
): AsyncGenerator<string> {
  const body = res.body;
  if (!body) {
    const text = await res.text();
    for (const line of text.split("\n")) {
      const trimmed = line.replace(/\r$/, "");
      if (trimmed) yield trimmed;
    }
    return;
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.replace(/\r$/, "");
      if (line) yield line;
    }
  }
  if (buffer.trim()) yield buffer.replace(/\r$/, "");
}
