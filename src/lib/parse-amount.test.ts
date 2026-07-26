import { describe, expect, it } from "vitest";
import { parseAmountToMinor } from "./parse-amount";
import { bancolombiaParser } from "./email/parsers/bancolombia";
import { extractEmailAmount } from "./email/parsers/extract-amount";
import type { EmailParserContext } from "./email/parsers/types";

describe("parseAmountToMinor", () => {
  it("parses Colombian thousands + decimals", () => {
    expect(parseAmountToMinor("6.400,00", "COP")).toBe(6400);
    expect(parseAmountToMinor("2.500.000", "COP")).toBe(2_500_000);
    expect(parseAmountToMinor("$ 45.900", "COP")).toBe(45_900);
  });

  it("parses Anglo-style COP thousands (Bancolombia alerts)", () => {
    expect(parseAmountToMinor("307,433.91", "COP")).toBe(307_434);
    expect(parseAmountToMinor("17,000.00", "COP")).toBe(17_000);
    expect(parseAmountToMinor("17,000", "COP")).toBe(17_000);
    expect(parseAmountToMinor("1,234.56", "COP")).toBe(1235);
  });

  it("parses CO decimal without thousands", () => {
    expect(parseAmountToMinor("2,5", "COP")).toBe(3);
    expect(parseAmountToMinor("2,50", "COP")).toBe(3);
  });
});

describe("extractEmailAmount", () => {
  it("does not stop at US thousands comma", () => {
    expect(extractEmailAmount("por $307,433.91 en tu cuenta")).toBe(307_434);
    expect(extractEmailAmount("pagaste $17,000.00 por codigo QR")).toBe(17_000);
    expect(extractEmailAmount("Compraste $6.400,00 en CYRANO")).toBe(6400);
  });
});

function ctx(bodyText: string): EmailParserContext {
  return {
    from: "notificaciones@bancolombia.com.co",
    subject: "Alerta Bancolombia",
    bodyText,
    receivedAt: "2026-07-25T10:52:00-05:00",
  };
}

describe("bancolombiaParser amounts", () => {
  it("parses transferencia recibida with US amount", () => {
    const result = bancolombiaParser.parse(
      ctx(
        "Bancolombia: DAVID, recibiste una transferencia de Pexto Colombia por $307,433.91 en tu cuenta *1142 conectada a la llave 1000795720 el 25/07/26 a las 10:52.",
      ),
    );
    expect(result?.amountMinor).toBe(307_434);
    expect(result?.direction).toBe("in");
    expect(result?.label).toMatch(/Pexto Colombia/i);
    expect(result?.bookedAt).toBe("2026-07-25T10:52:00");
  });

  it("parses pago QR with US amount", () => {
    const result = bancolombiaParser.parse(
      ctx(
        "Bancolombia: DAVID BELTRAN GONZALEZ pagaste $17,000.00 por codigo QR desde tu cuenta *1142 a la llave 0093154522 el 25/07/2026 a las 10:49.",
      ),
    );
    expect(result?.amountMinor).toBe(17_000);
    expect(result?.direction).toBe("out");
    expect(result?.parserKey).toBe("bancolombia_qr_v1");
    expect(result?.bookedAt).toBe("2026-07-25T10:49:00");
  });

  it("parses compra with CO amount and merchant", () => {
    const result = bancolombiaParser.parse(
      ctx(
        "Bancolombia: Compraste $6.400,00 en CYRANO PORTAL SUBA con tu T.Deb *3492, el 25/07/2026 a las 09:31.",
      ),
    );
    expect(result?.amountMinor).toBe(6400);
    expect(result?.direction).toBe("out");
    expect(result?.label).toMatch(/CYRANO PORTAL SUBA/i);
    expect(result?.bookedAt).toBe("2026-07-25T09:31:00");
  });
});
