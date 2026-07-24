import { bancolombiaParser } from "./bancolombia";
import { nequiParser } from "./nequi";
import type { EmailParser, EmailParserContext, ParsedMovement } from "./types";

const PARSERS: EmailParser[] = [bancolombiaParser, nequiParser];

export function parseBankEmail(
  ctx: EmailParserContext,
): ParsedMovement | null {
  for (const parser of PARSERS) {
    if (!parser.matches(ctx)) continue;
    const result = parser.parse(ctx);
    if (result) return result;
  }
  return null;
}

export { bancolombiaParser, nequiParser };
export type { EmailParserContext, ParsedMovement } from "./types";
