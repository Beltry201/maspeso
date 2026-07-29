import { parseAmountToMinor } from "../../parse-amount";
import { matchMerchant } from "../../import/merchants";
import { extractMovementWhen } from "./movement-when";
import type { Currency } from "../../types";
import type { EmailParser, EmailParserContext, ParsedMovement } from "./types";

function isOntop(ctx: EmailParserContext): boolean {
  const hay = `${ctx.from} ${ctx.subject} ${ctx.bodyText}`.toLowerCase();
  return (
    hay.includes("getontop.com") ||
    hay.includes("@ontop.") ||
    /\bontop\b/.test(hay)
  );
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

function parseLabeledAmount(
  text: string,
  label: RegExp,
): { amountMinor: number; currency: Currency } | null {
  const m = text.match(label);
  if (!m?.[1] || !m[2]) return null;
  const currency = m[2].toUpperCase() as Currency;
  if (currency !== "USD" && currency !== "COP" && currency !== "MXN") return null;
  const amountMinor = parseAmountToMinor(m[1], currency);
  if (amountMinor == null || amountMinor <= 0) return null;
  return { amountMinor, currency };
}

function bankLabel(text: string): string {
  const bank =
    text
      .match(
        /Bank name[ \t]+([A-Za-zÁÉÍÓÚáéíóúñÑ][A-Za-zÁÉÍÓÚáéíóúñÑ.]*(?:[ \t]+[A-Za-zÁÉÍÓÚáéíóúñÑ.]+){0,3})/i,
      )?.[1]
      ?.trim() ?? null;
  if (bank) return `Transferencia a ${bank}`;
  return "Transferencia a cuenta bancaria";
}

function parseOntop(ctx: EmailParserContext): ParsedMovement | null {
  const text = `${ctx.subject}\n${ctx.bodyText}`;
  const lower = text.toLowerCase();

  // Statement / account updates — no movimiento
  if (
    lower.includes("statement is here") ||
    lower.includes("details updated") ||
    lower.includes("information was just updated")
  ) {
    return null;
  }

  const bookedAt = extractMovementWhen(text, ctx.receivedAt);

  // Transfer out (Global Account → bank): "Your transfer was sent" / "on its way"
  if (
    lower.includes("transfer was sent") ||
    lower.includes("transfer is on its way") ||
    lower.includes("transfer in motion") ||
    lower.includes("amount sent")
  ) {
    const sent =
      parseLabeledAmount(
        text,
        /Amount sent\s+([\d.,]+)\s*(USD|COP|MXN)/i,
      ) ??
      parseLabeledAmount(
        text,
        /([\d.,]+)\s*(USD|COP|MXN)\s+(?:Transaction fee|Amount to be received)/i,
      );
    if (!sent) return null;

    return enrichMovement({
      parserKey: "ontop_transfer_out_v1",
      direction: "out",
      amountMinor: sent.amountMinor,
      currency: sent.currency,
      bookedAt,
      label: bankLabel(text),
      rawDescription: text.slice(0, 500),
      confidence: 0.94,
      category: "transfer_out",
    });
  }

  // Salary / payment arrived into Ontop
  if (
    lower.includes("payment has arrived") ||
    lower.includes("you got paid") ||
    lower.includes("salary")
  ) {
    const received =
      parseLabeledAmount(
        text,
        /(?:Amount|Total|Payment)\s+(?:received|arrived)?\s*:?\s*([\d.,]+)\s*(USD|COP|MXN)/i,
      ) ??
      parseLabeledAmount(text, /([\d.,]+)\s*(USD|COP|MXN)/i);
    if (!received) return null;

    return enrichMovement({
      parserKey: "ontop_in_v1",
      direction: "in",
      amountMinor: received.amountMinor,
      currency: received.currency,
      bookedAt,
      label: "Pago recibido Ontop",
      rawDescription: text.slice(0, 500),
      confidence: 0.9,
      category: "salary",
    });
  }

  return null;
}

export const ontopParser: EmailParser = {
  key: "ontop",
  matches: isOntop,
  parse: parseOntop,
};
