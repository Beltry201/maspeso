import { describe, expect, it } from "vitest";
import { groupOsNotifications } from "./deliver";
import { planAlertSync, type UpsertAlertInput } from "./sync-plan";
import type { Alert, AlertKind } from "./types";

const MANAGED: AlertKind[] = [
  "payment_due",
  "obligation_digest",
  "balance_stale",
];

function input(over: Partial<UpsertAlertInput> = {}): UpsertAlertInput {
  return {
    kind: "payment_due",
    title: "Hoy: Visa",
    body: "$ 100 COP",
    payload: { route: "obligaciones" },
    dedupeKey: "payment_due:debt:1:2026-12:t0",
    firesAt: "2026-12-26T09:00:00-05:00",
    expiresAt: "2026-12-26T23:59:59-05:00",
    ...over,
  };
}

function active(over: Partial<Alert> = {}): Alert {
  const { expiresAt, ...rest } = input();
  return {
    id: "a1",
    status: "active",
    priority: "normal",
    createdAt: "2026-12-25 10:00:00",
    resolvedAt: null,
    expiresAt: expiresAt ?? null,
    ...rest,
    ...over,
  };
}

const plan = (
  desired: UpsertAlertInput[],
  current: Alert[] = [],
  handled: string[] = [],
) =>
  planAlertSync({
    desired,
    active: current,
    handledKeys: new Set(handled),
    managedKinds: MANAGED,
  });

describe("planAlertSync", () => {
  it("no escribe nada si nada cambió", () => {
    expect(plan([input()], [active()])).toEqual({
      insert: [],
      update: [],
      expireIds: [],
    });
  });

  it("crea las nuevas y actualiza solo las que cambiaron", () => {
    const changed = input({ body: "$ 200 COP" });
    const fresh = input({ dedupeKey: "payment_due:debt:2:2026-12:t0" });
    const out = plan([changed, fresh], [active()]);
    expect(out.insert).toEqual([fresh]);
    expect(out.update).toEqual([{ id: "a1", input: changed }]);
    expect(out.expireIds).toEqual([]);
  });

  it("no revive una alerta que el usuario descartó", () => {
    expect(plan([input()], [], [input().dedupeKey]).insert).toEqual([]);
  });

  it("expira lo que ya no aplica, sin tocar los movimientos del correo", () => {
    const old = active({ id: "old", dedupeKey: "obligation_digest:2026-W30", kind: "obligation_digest" });
    const mail = active({ id: "mail", dedupeKey: "intercept_pending:p1", kind: "intercept_pending" });
    expect(plan([], [old, mail]).expireIds).toEqual(["old"]);
  });

  it("keepFiresAt conserva la hora original", () => {
    const stale = input({
      kind: "balance_stale",
      dedupeKey: "balance_stale:i1:2026-W52",
      firesAt: "2026-12-26T15:00:00.000Z",
      expiresAt: null,
      keepFiresAt: true,
    });
    const current = active({
      kind: "balance_stale",
      dedupeKey: stale.dedupeKey,
      firesAt: "2026-12-22T15:00:00.000Z",
      expiresAt: null,
    });
    expect(plan([stale], [current]).update).toEqual([]);
    const renamed = { ...stale, title: "Saldo de Nequi" };
    expect(plan([renamed], [current]).update[0].input.firesAt).toBe(
      current.firesAt,
    );
  });
});

describe("groupOsNotifications", () => {
  const mail = (id: string) => active({ id, kind: "intercept_pending" });

  it("agrupa los movimientos del correo y deja los pagos aparte", () => {
    const out = groupOsNotifications(
      [mail("m1"), active({ id: "pay" }), mail("m2")],
      true,
    );
    expect(out.map((n) => n.alertIds)).toEqual([["pay"], ["m1", "m2"]]);
    expect(out[1].title).toBe("2 movimientos por confirmar");
  });

  it("uno solo conserva su texto; sin agrupar salen todos", () => {
    expect(groupOsNotifications([mail("m1")], true)[0].title).toBe("Hoy: Visa");
    expect(groupOsNotifications([mail("m1"), mail("m2")], false)).toHaveLength(2);
  });
});
