/**
 * Estimación de contexto por chat. Aproximación ~4 chars/token (suficiente
 * para la ruedita); el límite es deliberadamente corto: las conversaciones
 * largas degradan al agente y cuestan más.
 */
import type { ChatMessage } from "../onboarding";

const CHARS_PER_TOKEN = 4;
/** Prompt de sistema + definiciones de tools + briefing. */
const SYSTEM_OVERHEAD_TOKENS = 3_500;

export const CONTEXT_LIMIT_TOKENS = 40_000;

export function estimateConversationTokens(messages: ChatMessage[]): number {
  let chars = 0;
  for (const m of messages) {
    chars += m.body.length;
    for (const a of m.meta?.attachments ?? []) {
      chars += a.text?.length ?? 0;
    }
  }
  return SYSTEM_OVERHEAD_TOKENS + Math.round(chars / CHARS_PER_TOKEN);
}

export function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}
