export type ParsedEml = {
  messageId: string;
  from: string;
  subject: string;
  receivedAt: string;
  bodyText: string;
};

function unfoldHeaders(raw: string): string {
  return raw.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ");
}

function parseHeaders(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of unfoldHeaders(block).split("\n")) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    map.set(key, val);
  }
  return map;
}

function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
}

function decodeBody(raw: string, encoding: string | undefined): string {
  const enc = (encoding ?? "").toLowerCase();
  if (enc.includes("quoted-printable")) {
    return decodeQuotedPrintable(raw);
  }
  return raw;
}

function extractTextFromMultipart(body: string, boundary: string): string {
  const parts = body.split(`--${boundary}`);
  let plain = "";
  let html = "";

  for (const part of parts) {
    if (!part.trim() || part.trim() === "--") continue;
    const splitAt = part.search(/\n\n/);
    if (splitAt < 0) continue;
    const head = part.slice(0, splitAt);
    const partBody = part.slice(splitAt + 2).replace(/\n--\s*$/, "");
    const headers = parseHeaders(head);
    const type = headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    const encoding = headers.get("content-transfer-encoding");
    const decoded = decodeBody(partBody, encoding);

    if (type === "text/plain" && !plain) plain = decoded.trim();
    if (type === "text/html" && !html) {
      html = decoded
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
  }

  return plain || html;
}

function parseDateHeader(raw: string | undefined): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/** Parser mínimo de .eml — suficiente para alertas bancarias en texto plano. */
export function parseEml(raw: string): ParsedEml {
  const normalized = raw.replace(/\r\n/g, "\n");
  const splitAt = normalized.search(/\n\n/);
  const headerBlock = splitAt >= 0 ? normalized.slice(0, splitAt) : normalized;
  const bodyBlock = splitAt >= 0 ? normalized.slice(splitAt + 2) : "";
  const headers = parseHeaders(headerBlock);

  const contentType = headers.get("content-type") ?? "text/plain";
  const encoding = headers.get("content-transfer-encoding");
  let bodyText = "";

  const boundaryMatch = contentType.match(/boundary="?([^";\s]+)"?/i);
  if (boundaryMatch) {
    bodyText = extractTextFromMultipart(bodyBlock, boundaryMatch[1]!);
  } else {
    bodyText = decodeBody(bodyBlock, encoding).trim();
  }

  const messageId =
    headers.get("message-id")?.replace(/^<|>$/g, "").trim() ||
    `generated-${bodyText.slice(0, 80)}-${headerBlock.length}`;

  return {
    messageId,
    from: headers.get("from") ?? "",
    subject: headers.get("subject") ?? "",
    receivedAt: parseDateHeader(headers.get("date")),
    bodyText,
  };
}
