import { describe, expect, it } from "vitest";
import {
  dueDateInMonth,
  firesAtIso,
  isInQuietHours,
  paymentDedupeKey,
  upcomingDueDates,
} from "./dates";
import { decideDelivery } from "./policy";
import { DEFAULT_NOTIFICATION_PREFS } from "./types";

describe("dueDateInMonth", () => {
  it("clamps day 31 in February", () => {
    expect(dueDateInMonth(2026, 2, 31)).toBe("2026-02-28");
  });
  it("keeps valid days", () => {
    expect(dueDateInMonth(2026, 8, 15)).toBe("2026-08-15");
  });
});

describe("upcomingDueDates", () => {
  it("skips satisfied month and past dues", () => {
    const dues = upcomingDueDates({
      dueDay: 10,
      todayYmd: "2026-07-23",
      satisfiedMonth: "2026-07",
      horizonMonths: 2,
    });
    expect(dues).toEqual(["2026-08-10"]);
  });

  it("includes remaining due this month", () => {
    const dues = upcomingDueDates({
      dueDay: 28,
      todayYmd: "2026-07-23",
      satisfiedMonth: null,
      horizonMonths: 2,
    });
    expect(dues).toEqual(["2026-07-28", "2026-08-28"]);
  });
});

describe("firesAtIso + dedupe", () => {
  it("builds T-3 / T-1 / T0", () => {
    expect(firesAtIso("2026-08-10", "t3", 9)).toBe(
      "2026-08-07T09:00:00-05:00",
    );
    expect(firesAtIso("2026-08-10", "t1", 9)).toBe(
      "2026-08-09T09:00:00-05:00",
    );
    expect(firesAtIso("2026-08-10", "t0", 9)).toBe(
      "2026-08-10T09:00:00-05:00",
    );
  });

  it("dedupe keys are unique per window", () => {
    const a = paymentDedupeKey("debt", "abc", "2026-08-10", "t3");
    const b = paymentDedupeKey("debt", "abc", "2026-08-10", "t1");
    expect(a).toBe("payment_due:debt:abc:2026-08:t3");
    expect(a).not.toBe(b);
  });
});

describe("isInQuietHours", () => {
  it("detects overnight quiet window", () => {
    // 22:30 Bogotá — construct a Date that formats as 22:30 in Bogotá
    // Use fixed offset trick: UTC = Bogotá+5
    const evening = new Date("2026-07-24T03:30:00.000Z"); // 22:30 Bogotá
    expect(isInQuietHours(evening, "21:00", "08:00")).toBe(true);

    const noon = new Date("2026-07-23T17:00:00.000Z"); // 12:00 Bogotá
    expect(isInQuietHours(noon, "21:00", "08:00")).toBe(false);
  });
});

describe("decideDelivery", () => {
  const baseAlert = {
    kind: "payment_due" as const,
    status: "active" as const,
    firesAt: "2020-01-01T09:00:00-05:00",
  };

  it("blocks OS in quiet hours but allows in-app", () => {
    const evening = new Date("2026-07-24T03:30:00.000Z");
    const d = decideDelivery(baseAlert, DEFAULT_NOTIFICATION_PREFS, {
      now: evening,
      osDeliveredToday: 0,
      alreadyDeliveredOs: false,
      alreadyDeliveredInApp: false,
    });
    expect(d.inApp).toBe(true);
    expect(d.os).toBe(false);
  });

  it("respects max OS per day", () => {
    const noon = new Date("2026-07-23T17:00:00.000Z");
    const d = decideDelivery(baseAlert, DEFAULT_NOTIFICATION_PREFS, {
      now: noon,
      osDeliveredToday: 3,
      alreadyDeliveredOs: false,
      alreadyDeliveredInApp: false,
    });
    expect(d.os).toBe(false);
    expect(d.inApp).toBe(true);
  });

  it("skips retroactive OS on catch-up", () => {
    const noon = new Date("2026-07-23T17:00:00.000Z");
    const d = decideDelivery(
      { ...baseAlert, firesAt: "2026-07-20T09:00:00-05:00" },
      DEFAULT_NOTIFICATION_PREFS,
      {
        now: noon,
        osDeliveredToday: 0,
        alreadyDeliveredOs: false,
        alreadyDeliveredInApp: false,
        skipOsCatchUp: true,
      },
    );
    expect(d.os).toBe(false);
    expect(d.inApp).toBe(true);
  });

  it("respects kind off", () => {
    const prefs = {
      ...DEFAULT_NOTIFICATION_PREFS,
      kind: {
        ...DEFAULT_NOTIFICATION_PREFS.kind,
        payment_due: "off" as const,
      },
    };
    const d = decideDelivery(baseAlert, prefs, {
      now: new Date("2026-07-23T17:00:00.000Z"),
      osDeliveredToday: 0,
      alreadyDeliveredOs: false,
      alreadyDeliveredInApp: false,
    });
    expect(d.inApp).toBe(false);
    expect(d.os).toBe(false);
  });
});
