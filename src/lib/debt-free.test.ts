import { describe, expect, it } from "vitest";
import {
  isDebtTransactor,
  mergeInterestNote,
  paysInFull,
  projectDebtFree,
} from "./debt-free";
import type { Debt } from "./types";

function debt(partial: Partial<Debt> & Pick<Debt, "id" | "label">): Debt {
  return {
    kind: "credit_card",
    balanceMinor: 566_299,
    originalBalanceMinor: null,
    currency: "COP",
    minPaymentMinor: null,
    interestNote: null,
    dueDay: 16,
    archivedAt: null,
    satisfiedMonth: null,
    instrumentId: "inst-1",
    paymentsCount: 0,
    paidTotalMinor: 0,
    lastPaidAt: null,
    ...partial,
  };
}

describe("paysInFull", () => {
  it("detects paga el total cada mes", () => {
    expect(paysInFull("paga el total cada mes")).toBe(true);
    expect(paysInFull("2.13% mensual · paga el total cada mes")).toBe(true);
    expect(paysInFull("siempre la pago completa")).toBe(true);
  });

  it("rejects plain rate notes", () => {
    expect(paysInFull("2.13% mensual (28.75% EA)")).toBe(false);
  });
});

describe("mergeInterestNote", () => {
  it("preserves transactor when a rate overwrites", () => {
    expect(
      mergeInterestNote(
        "paga el total cada mes",
        "2.13% mensual (28.75% EA)",
      ),
    ).toBe("2.13% mensual (28.75% EA) · paga el total cada mes");
  });

  it("keeps incoming pays-in-full as-is", () => {
    expect(mergeInterestNote("2.13% mensual", "paga el total cada mes")).toBe(
      "paga el total cada mes",
    );
  });
});

describe("projectDebtFree", () => {
  it("does not treat minPayment 0 as missing when pays in full", () => {
    const result = projectDebtFree([
      debt({
        id: "d1",
        label: "Bancolombia · Visa Gold",
        minPaymentMinor: 0,
        interestNote: "paga el total cada mes",
      }),
    ]);
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.months).toBe(1);
    }
  });

  it("treats paymentStrategy full as transactor even with rate-only note", () => {
    const result = projectDebtFree(
      [
        debt({
          id: "d1",
          label: "Bancolombia · Visa Gold",
          minPaymentMinor: 0,
          interestNote: "2.13% mensual (28.75% EA)",
          instrumentId: "inst-visa",
        }),
      ],
      new Date(),
      { "inst-visa": "full" },
    );
    expect(result.status).toBe("ok");
    expect(
      isDebtTransactor(
        {
          interestNote: "2.13% mensual (28.75% EA)",
          instrumentId: "inst-visa",
          kind: "credit_card",
          minPaymentMinor: null,
        },
        { "inst-visa": "full" },
      ),
    ).toBe(true);
  });

  it("treats credit_card with cuota 0 as transactor (extracto pago mínimo $0)", () => {
    const result = projectDebtFree([
      debt({
        id: "d1",
        label: "Visa",
        minPaymentMinor: 0,
        interestNote: "2.13% mensual",
        instrumentId: null,
      }),
    ]);
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(result.months).toBe(1);
  });

  it("treats loan cuota 0 with rate as stalled, not incomplete", () => {
    const result = projectDebtFree([
      debt({
        id: "d1",
        label: "Préstamo",
        kind: "consumer",
        minPaymentMinor: 0,
        interestNote: "2.13% mensual",
        instrumentId: null,
      }),
    ]);
    expect(result.status).toBe("stalled");
  });

  it("still flags null cuota as incomplete", () => {
    const result = projectDebtFree([
      debt({
        id: "d1",
        label: "Visa",
        minPaymentMinor: null,
        interestNote: "2.13% mensual",
      }),
    ]);
    expect(result.status).toBe("incomplete");
    if (result.status === "incomplete") {
      expect(result.missing[0]?.needs).toContain("cuota");
    }
  });
});
