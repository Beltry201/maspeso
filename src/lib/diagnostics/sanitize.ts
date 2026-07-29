const BLOCKED_META_KEYS = new Set([
  "apikey",
  "api_key",
  "apiKey",
  "password",
  "passwd",
  "secret",
  "token",
  "authorization",
  "body",
  "content",
  "amount",
  "amountminor",
  "amountMinor",
  "balance",
  "balanceminor",
  "balanceMinor",
]);

const MAX_MESSAGE = 500;
const MAX_META_STRING = 200;
const MAX_META_KEYS = 12;

function isBlockedKey(key: string): boolean {
  if (BLOCKED_META_KEYS.has(key)) return true;
  const lower = key.toLowerCase();
  return (
    lower.includes("password") ||
    lower.includes("secret") ||
    lower.includes("apikey") ||
    lower.includes("token") ||
    lower.includes("amount") ||
    lower.includes("balance")
  );
}

export function truncateMessage(message: string): string {
  if (message.length <= MAX_MESSAGE) return message;
  return `${message.slice(0, MAX_MESSAGE)}…`;
}

export function sanitizeMeta(
  meta: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(meta)) {
    if (count >= MAX_META_KEYS) break;
    if (isBlockedKey(key)) continue;
    if (value == null || typeof value === "boolean" || typeof value === "number") {
      out[key] = value;
      count += 1;
      continue;
    }
    if (typeof value === "string") {
      out[key] =
        value.length <= MAX_META_STRING
          ? value
          : `${value.slice(0, MAX_META_STRING)}…`;
      count += 1;
      continue;
    }
    // objetos/arrays: solo tipo, sin contenido sensible
    out[key] = Array.isArray(value) ? `array(${value.length})` : typeof value;
    count += 1;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return truncateMessage(err.message);
  return truncateMessage(String(err));
}
