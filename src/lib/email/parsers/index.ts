import { bancolombiaParser } from "./bancolombia";
import { nequiParser } from "./nequi";
import { ontopParser } from "./ontop";
import type { EmailParser, EmailParserContext, ParsedMovement } from "./types";

const PARSERS: EmailParser[] = [ontopParser, nequiParser, bancolombiaParser];

/**
 * Palabras que debe traer un correo para que algún parser lo reconozca.
 * Rust solo descarga los que las mencionan: si agregas un parser, súmala aquí.
 */
export const BANK_KEYWORDS = ["bancolombia", "nequi", "ontop"];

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

export { bancolombiaParser, nequiParser, ontopParser };
export type { EmailParserContext, ParsedMovement } from "./types";
