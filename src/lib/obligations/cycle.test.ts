import { describe, expect, it } from "vitest";
import {
  advanceChargeDate,
  cardWindow,
  cardWindowsForMonth,
  daysBetween,
  nextDueDateDebt,
  nextDueDateSub,
  occurrencesInMonthDebt,
  occurrencesInMonthSub,
  periodStatus,
  relativeDueLabel,
  rollbackChargeDate,
} from "./cycle";

describe("advanceChargeDate / rollbackChargeDate", () => {
  it("advances monthly across year boundary", () => {
    expect(advanceChargeDate("2026-12-15", "monthly")).toBe("2027-01-15");
  });

  it("advances weekly", () => {
    expect(advanceChargeDate("2026-07-10", "weekly")).toBe("2026-07-17");
  });

  it("advances yearly and clamps Feb 29", () => {
    expect(advanceChargeDate("2024-02-29", "yearly")).toBe("2025-02-28");
  });

  it("rollback is inverse of advance for monthly", () => {
    const next = advanceChargeDate("2026-07-15", "monthly");
    expect(rollbackChargeDate(next, "monthly")).toBe("2026-07-15");
  });
});

describe("nextDueDateDebt", () => {
  it("returns this month when unpaid", () => {
    expect(
      nextDueDateDebt(
        { dueDay: 16, satisfiedMonth: null },
        "2026-07-10",
      ),
    ).toBe("2026-07-16");
  });

  it("returns next month when satisfied this period", () => {
    expect(
      nextDueDateDebt(
        { dueDay: 16, satisfiedMonth: "2026-07" },
        "2026-07-20",
      ),
    ).toBe("2026-08-16");
  });

  it("keeps overdue date when unpaid past due", () => {
    expect(
      nextDueDateDebt(
        { dueDay: 10, satisfiedMonth: null },
        "2026-07-20",
      ),
    ).toBe("2026-07-10");
  });
});

describe("nextDueDateSub", () => {
  it("returns nextCharge as-is", () => {
    expect(
      nextDueDateSub({
        cycle: "monthly",
        nextCharge: "2026-08-05",
        satisfiedMonth: "2026-07",
      }),
    ).toBe("2026-08-05");
  });
});

describe("periodStatus", () => {
  it("paid when satisfied this month", () => {
    expect(
      periodStatus({
        satisfiedMonth: "2026-07",
        dueYmd: "2026-07-16",
        todayYmd: "2026-07-20",
      }),
    ).toBe("paid");
  });

  it("overdue when past and unpaid", () => {
    expect(
      periodStatus({
        satisfiedMonth: null,
        dueYmd: "2026-07-10",
        todayYmd: "2026-07-20",
      }),
    ).toBe("overdue");
  });

  it("due_soon within 7 days", () => {
    expect(
      periodStatus({
        satisfiedMonth: null,
        dueYmd: "2026-07-25",
        todayYmd: "2026-07-20",
      }),
    ).toBe("due_soon");
  });

  it("upcoming when farther out", () => {
    expect(
      periodStatus({
        satisfiedMonth: null,
        dueYmd: "2026-08-10",
        todayYmd: "2026-07-20",
      }),
    ).toBe("upcoming");
  });
});

describe("occurrencesInMonth", () => {
  it("debt once per month", () => {
    expect(
      occurrencesInMonthDebt(
        { dueDay: 7, satisfiedMonth: "2026-07" },
        2026,
        7,
      ),
    ).toEqual([{ ymd: "2026-07-07", paid: true }]);
  });

  it("weekly fills the month", () => {
    const occ = occurrencesInMonthSub(
      {
        cycle: "weekly",
        nextCharge: "2026-07-03",
        satisfiedMonth: null,
      },
      2026,
      7,
    );
    expect(occ.map((o) => o.ymd)).toEqual([
      "2026-07-03",
      "2026-07-10",
      "2026-07-17",
      "2026-07-24",
      "2026-07-31",
    ]);
  });

  it("yearly only in its month", () => {
    expect(
      occurrencesInMonthSub(
        {
          cycle: "yearly",
          nextCharge: "2026-11-20",
          satisfiedMonth: null,
        },
        2026,
        7,
      ),
    ).toEqual([]);
    expect(
      occurrencesInMonthSub(
        {
          cycle: "yearly",
          nextCharge: "2026-11-20",
          satisfiedMonth: null,
        },
        2026,
        11,
      ),
    ).toEqual([{ ymd: "2026-11-20", paid: false }]);
  });
});

describe("cardWindow", () => {
  it("same-month close and pay", () => {
    const w = cardWindow(5, 20, 2026, 7);
    expect(w.closeYmd).toBe("2026-07-05");
    expect(w.dueYmd).toBe("2026-07-20");
    expect(w.days[0]).toBe("2026-07-05");
    expect(w.days[w.days.length - 1]).toBe("2026-07-20");
  });

  it("wraps close into previous month", () => {
    const w = cardWindow(27, 7, 2026, 7);
    expect(w.closeYmd).toBe("2026-06-27");
    expect(w.dueYmd).toBe("2026-07-07");
  });

  it("cardWindowsForMonth includes opening window when wrap", () => {
    const ws = cardWindowsForMonth(27, 7, 2026, 7);
    expect(ws).toHaveLength(2);
    expect(ws[0].dueYmd).toBe("2026-07-07");
    expect(ws[1].closeYmd).toBe("2026-07-27");
    expect(ws[1].dueYmd).toBe("2026-08-07");
  });
});

describe("helpers", () => {
  it("daysBetween and relativeDueLabel", () => {
    expect(daysBetween("2026-07-20", "2026-07-24")).toBe(4);
    expect(relativeDueLabel("2026-07-20", "2026-07-20")).toBe("hoy");
    expect(relativeDueLabel("2026-07-24", "2026-07-20")).toBe("en 4 días");
    expect(relativeDueLabel("2026-07-17", "2026-07-20")).toBe(
      "venció hace 3 días",
    );
  });
});
