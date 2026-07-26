import { matchMerchant } from "../../import/merchants";
import { extractEmailAmount } from "./extract-amount";
import { extractMovementWhen } from "./movement-when";
import type { EmailParser, EmailParserContext, ParsedMovement } from "./types";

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
  const amountMinor = extractEmailAmount(text);
  if (amountMinor == null || amountMinor <= 0) return null;

  const bookedAt = extractMovementWhen(
    `${ctx.subject}\n${ctx.bodyText}`,
    ctx.receivedAt,
  );

  if (
    upper.includes("RECIBISTE") ||
    upper.includes("ABONO") ||
    upper.includes("TRANSFERENCIA RECIBIDA") ||
    upper.includes("TE ENVIARON")
  ) {
    const labelMatch = text.match(
      /(?:de|desde)\s+([A-Za-z0-9\s*.-]{3,40}?)(?=\s+por\b|\s+\$|$)/i,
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
      text.match(
        /\ben\s+([A-Za-z0-9][A-Za-z0-9\s*.-]{2,50}?)(?=\s+con\s+tu|\s*,?\s*el\s+\d|$)/i,
      ) ??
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

  // Pago QR / "pagaste" (Bancolombia a veces escribe COP como $17,000.00)
  if (
    upper.includes("PAGASTE") ||
    upper.includes("CODIGO QR") ||
    upper.includes("CÓDIGO QR")
  ) {
    const toMatch = text.match(
      /(?:a la llave|a|para)\s+([A-Za-z0-9*]{3,40})/i,
    );
    const isQr = upper.includes("QR");
    return enrichMovement({
      parserKey: isQr ? "bancolombia_qr_v1" : "bancolombia_transfer_out_v1",
      direction: "out",
      amountMinor,
      currency: "COP",
      bookedAt,
      label: toMatch?.[1]?.trim() ?? (isQr ? "Pago QR" : "Pago"),
      rawDescription: text.slice(0, 500),
      confidence: 0.9,
      category: "transfer_out",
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
