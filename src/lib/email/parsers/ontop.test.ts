import { describe, expect, it } from "vitest";
import { ontopParser } from "./ontop";
import type { EmailParserContext } from "./types";

function ctx(partial: Partial<EmailParserContext>): EmailParserContext {
  return {
    from: "Ontop <notifications@getontop.com>",
    subject: "Your transfer was sent",
    bodyText: "",
    receivedAt: "2026-07-25T15:52:00Z",
    ...partial,
  };
}

const TRANSFER_BODY = `
Ontop Transfer in motion Lifestyle + Product
Your transfer is on its way
Transfer [3204883] is in motion. Expected arrival: Jul 28, 2026.
Payment details
Amount sent 100.00 USD
Transaction fee 2.00 USD
Amount to be received 307433.91 COP
Transaction date 25/07/26 10:52
Expected arrival date Jul 28, 2026
Transaction order 3204883
Recipient details
Account holder Dav**** Bel****
Bank name Bancolombia
ID Number ****5720
`;

describe("ontopParser", () => {
  it("matches Ontop sender", () => {
    expect(ontopParser.matches(ctx({ bodyText: TRANSFER_BODY }))).toBe(true);
  });

  it("parses transfer out with Amount sent USD", () => {
    const result = ontopParser.parse(ctx({ bodyText: TRANSFER_BODY }));
    expect(result).toMatchObject({
      parserKey: "ontop_transfer_out_v1",
      direction: "out",
      amountMinor: 10_000,
      currency: "USD",
      bookedAt: "2026-07-25T10:52:00",
      label: "Transferencia a Bancolombia",
      category: "transfer_out",
    });
  });

  it("ignores statement emails", () => {
    const result = ontopParser.parse(
      ctx({
        subject: "Your Ontop statement is here. It's all yours.",
        bodyText: "Download your statement for June.",
      }),
    );
    expect(result).toBeNull();
  });

  it("parses payment arrived as income", () => {
    const result = ontopParser.parse(
      ctx({
        subject: "Your payment has arrived, David.",
        bodyText: "Great news. Amount received 3197.32 USD landed in your Global Account.",
      }),
    );
    expect(result).toMatchObject({
      parserKey: "ontop_in_v1",
      direction: "in",
      amountMinor: 319_732,
      currency: "USD",
      category: "salary",
    });
  });
});
