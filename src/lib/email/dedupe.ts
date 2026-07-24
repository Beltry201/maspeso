/** Normaliza texto para dedupe y matching (misma lógica que merchants). */
export function normalizeLabel(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9+*. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function movementDedupeKey(input: {
  instrumentId: string | null;
  bookedAt: string;
  direction: string;
  amountMinor: number;
  label: string;
}): Promise<string> {
  const norm = normalizeLabel(input.label);
  const raw = [
    input.instrumentId ?? "",
    input.bookedAt.slice(0, 10),
    input.direction,
    String(input.amountMinor),
    norm,
  ].join("|");
  return sha256Hex(raw);
}
