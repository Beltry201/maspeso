import { matchMerchant } from "../../import/merchants";
import { parseAmountToMinor } from "../../parse-amount";
import type { EmailParser, EmailParserContext, ParsedMovement } from "./types";

const AMOUNT_RE =
  /\$\s*([\d]{1,3}(?:[.\s]\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/i;

function extractAmount(text: string): number | null {
  const m = text.match(AMOUNT_RE);
  if (!m?.[1]) return null;
  return parseAmountToMinor(m[1].replace(/\s/g, ""), "COP");
}

function extractBookedAt(ctx: EmailParserContext): string {
  const dateInBody = ctx.bodyText.match(
    /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/,
  );
  if (dateInBody) {
    const day = Number(dateInBody[1]);
    const month = Number(dateInBody[2]);
    let year = Number(dateInBody[3]);
    if (year < 100) year += 2000;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return ctx.receivedAt.slice(0, 10);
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

function isBancolombia(ctx: EmailParserContext): boolean {
  const hay = `${ctx.from} ${ctx.subject} ${ctx.bodyText}`.toLowerCase();
  return (
    hay.includes("bancolombia") ||
    hay.includes("@notificacionesbancolombia") ||
    hay.includes("@bancolombia.com")
  );
}

function parseBancolombia(ctx: EmailParserContext): ParsedMovement | null {
  const text = `${ctx.subject}\n${ctx.bodyText}`;
  const upper = text.toUpperCase();
  const amountMinor = extractAmount(text);
  if (amountMinor == null || amountMinor <= 0) return null;

  const bookedAt = extractBookedAt(ctx);

  if (
    upper.includes("RECIBISTE") ||
    upper.includes("ABONO") ||
    upper.includes("TRANSFERENCIA RECIBIDA") ||
    upper.includes("TE ENVIARON")
  ) {
    const labelMatch = text.match(
      /(?:de|desde)\s+([A-Za-z0-9\s*.-]{3,40})/i,
    );
    return enrichMovement({
      parserKey: "bancolombia_in_v1",
      direction: "in",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: labelMatch?.[1]?.trim() ?? "Transferencia recibida",
      rawDescription: text.slice(0, 500),
      confidence: 0.92,
      category: "transfer_in",
    });
  }

  if (upper.includes("COMPRA") || upper.includes("REALIZASTE UNA COMPRA")) {
    const merchantMatch =
      text.match(/(?:en|comercio)\s+([A-Za-z0-9\s*.-]{3,50})/i) ??
      text.match(/COMPRA\s+(?:EN\s+)?([A-Za-z0-9\s*.-]{3,50})/i);
    return enrichMovement({
      parserKey: "bancolombia_purchase_v1",
      direction: "out",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: merchantMatch?.[1]?.trim().replace(/\s+/g, " ") ?? "Compra",
      rawDescription: text.slice(0, 500),
      confidence: 0.9,
    });
  }

  if (
    upper.includes("TRANSFERENCIA") ||
    upper.includes("ENVIASTE") ||
    upper.includes("TRANSFERISTE")
  ) {
    const toMatch = text.match(/(?:a|para)\s+([A-Za-z0-9\s*.-]{3,40})/i);
    return enrichMovement({
      parserKey: "bancolombia_transfer_out_v1",
      direction: "out",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: toMatch?.[1]?.trim() ?? "Transferencia enviada",
      rawDescription: text.slice(0, 500),
      confidence: 0.88,
      category: "transfer_out",
    });
  }

  if (upper.includes("RETIRO") || upper.includes("CAJERO")) {
    return enrichMovement({
      parserKey: "bancolombia_atm_v1",
      direction: "out",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: "Retiro en cajero",
      rawDescription: text.slice(0, 500),
      confidence: 0.85,
    });
  }

  return null;
}

export const bancolombiaParser: EmailParser = {
  key: "bancolombia",
  matches: isBancolombia,
  parse: parseBancolombia,
};
