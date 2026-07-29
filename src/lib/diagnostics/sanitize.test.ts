import { describe, expect, it } from "vitest";
import { sanitizeMeta, truncateMessage } from "./sanitize";

describe("diagnostics sanitize", () => {
  it("strips sensitive meta keys", () => {
    const out = sanitizeMeta({
      kind: "sync",
      password: "secret",
      amountMinor: 1000,
      apiKey: "sk-x",
      fileName: "extracto.pdf",
    });
    expect(out).toEqual({ kind: "sync", fileName: "extracto.pdf" });
  });

  it("truncates long messages", () => {
    const long = "x".repeat(600);
    const out = truncateMessage(long);
    expect(out.length).toBeLessThanOrEqual(501);
    expect(out.endsWith("…")).toBe(true);
  });
});
