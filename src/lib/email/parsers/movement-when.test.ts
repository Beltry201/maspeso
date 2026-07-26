import { describe, expect, it } from "vitest";
import {
  extractMovementWhen,
  formatMovementWhen,
  formatWhenFromRaw,
} from "./movement-when";

describe("extractMovementWhen", () => {
  it("reads date and time from Bancolombia body", () => {
    expect(
      extractMovementWhen(
        "el 25/07/26 a las 10:52. Con llaves",
        "2026-07-25T15:00:00Z",
      ),
    ).toBe("2026-07-25T10:52:00");
  });

  it("falls back to receivedAt time when body has no hour", () => {
    expect(
      extractMovementWhen("el 25/07/2026 sin hora", "2026-07-25T15:03:11Z"),
    ).toBe("2026-07-25T15:03:11");
  });

  it("falls back to date-only when nothing else", () => {
    expect(extractMovementWhen("sin fecha", "2026-07-25")).toBe("2026-07-25");
  });
});

describe("formatMovementWhen", () => {
  it("shows time when present", () => {
    expect(formatMovementWhen("2026-07-25T10:52:00")).toMatch(/10:52/);
  });
});

describe("formatWhenFromRaw", () => {
  it("scrapes time from raw_description for old proposals", () => {
    const label = formatWhenFromRaw(
      "2026-07-25",
      "pagaste $17,000.00 ... el 25/07/2026 a las 10:49. Con codigo",
    );
    expect(label).toMatch(/10:49/);
  });
});
