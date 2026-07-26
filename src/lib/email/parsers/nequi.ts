import { matchMerchant } from "../../import/merchants";
import { extractEmailAmount } from "./extract-amount";
import { extractMovementWhen } from "./movement-when";
import type { EmailParser, EmailParserContext, ParsedMovement } from "./types";

function isNequi(ctx: EmailParserContext): boolean {
  const hay = `${ctx.from} ${ctx.subject} ${ctx.bodyText}`.toLowerCase();
  return hay.includes("nequi") || hay.includes("@nequi.com");
}

function enrichMovement(
  base: Omit<ParsedMovement, "merchantKey" | "isSubscription" | "category"> & {
    category?: string;
  },
): ParsedMovement {
  const merchant = matchMerchant(base.label + " " + base.rawDescription);
  const category =
    base.category ??
    merchant?.category ??
    (base.direction === "in" ? "other_income" : "other");
  return {
    ...base,
    category,
    merchantKey: merchant?.key ?? null,
    isSubscription: merchant?.kind === "subscription",
  };
}

function parseNequi(ctx: EmailParserContext): ParsedMovement | null {
  const text = `${ctx.subject}\n${ctx.bodyText}`;
  const lower = text.toLowerCase();
  const amountMinor = extractEmailAmount(text);
  if (amountMinor == null || amountMinor <= 0) return null;

  const bookedAt = extractMovementWhen(text, ctx.receivedAt);

  if (lower.includes("recibiste") || lower.includes("te enviaron")) {
    const fromMatch = text.match(/(?:de|desde)\s+([A-Za-z0-9\s*.-]{3,40})/i);
    return enrichMovement({
      parserKey: "nequi_in_v1",
      direction: "in",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: fromMatch?.[1]?.trim() ?? "Recibido en Nequi",
      rawDescription: text.slice(0, 500),
      confidence: 0.93,
      category: "transfer_in",
    });
  }

  if (
    lower.includes("enviaste") ||
    lower.includes("transferiste") ||
    lower.includes("pagaste")
  ) {
    const toMatch = text.match(/(?:a|para)\s+([A-Za-z0-9\s*.-]{3,40})/i);
    const isQr = lower.includes("qr") || lower.includes("comercio");
    return enrichMovement({
      parserKey: isQr ? "nequi_qr_v1" : "nequi_out_v1",
      direction: "out",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: toMatch?.[1]?.trim() ?? (isQr ? "Pago QR" : "Envío Nequi"),
      rawDescription: text.slice(0, 500),
      confidence: 0.91,
      category: lower.includes("transfer") ? "transfer_out" : "other",
    });
  }

  return null;
}

export const nequiParser: EmailParser = {
  key: "nequi",
  matches: isNequi,
  parse: parseNequi,
};
