import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bogotaDateIso, daysInMonth, parseYmd } from "@/lib/alerts/dates";
import {
  listMovementsForMonth,
  type CalendarMovement,
} from "@/lib/cashflow";
import { formatMoney } from "@/lib/money";
import {
  formatShortDay,
  occurrencesInMonthDebt,
  occurrencesInMonthSub,
  periodStatus,
  relativeDueLabel,
  type PeriodStatus,
} from "@/lib/obligations/cycle";
import { cn } from "@/lib/utils";
import type { Debt, Subscription } from "@/lib/types";

const WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

const MONTH_TITLE = new Intl.DateTimeFormat("es-CO", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const CASH_KEY = "__cash__";

type DayOccurrence = {
  id: string;
  kind: "card" | "debt" | "subscription";
  label: string;
  amountMinor: number;
  currency: Debt["currency"];
  paid: boolean;
  status: PeriodStatus;
  colorIndex: number;
};

type InstrumentColor = {
  key: string;
  label: string;
  colorIndex: number | null;
};

type Props = {
  debts: Debt[];
  subscriptions: Subscription[];
  refreshKey?: number;
  onMarkSatisfied: (
    kind: "debt" | "subscription",
    id: string,
  ) => Promise<void>;
  onClearSatisfied: (
    kind: "debt" | "subscription",
    id: string,
  ) => Promise<void>;
  onGoToObligaciones: () => void;
};

function monthLabel(year: number, month: number): string {
  const raw = MONTH_TITLE.format(new Date(Date.UTC(year, month - 1, 1)));
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function instrumentKey(m: CalendarMovement): string {
  return m.instrumentId ?? CASH_KEY;
}

function instrumentDisplayLabel(m: CalendarMovement): string {
  if (m.institution) {
    return m.instrumentLabel
      ? `${m.institution} · ${m.instrumentLabel}`
      : m.institution;
  }
  return "Efectivo";
}

function heatLevel(dayOut: number, maxOut: number): 0 | 1 | 2 | 3 | 4 {
  if (dayOut <= 0 || maxOut <= 0) return 0;
  const ratio = dayOut / maxOut;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

const HEAT_BG: Record<1 | 2 | 3 | 4, string> = {
  1: "bg-foreground/[0.03]",
  2: "bg-foreground/[0.05]",
  3: "bg-foreground/[0.08]",
  4: "bg-foreground/[0.10]",
};

/** Job: ver el mes de pagos — vencimientos y qué ya salió; capa de gastos. */
export function CalendarioView({
  debts,
  subscriptions,
  refreshKey = 0,
  onMarkSatisfied,
  onClearSatisfied,
  onGoToObligaciones,
}: Props) {
  const todayYmd = bogotaDateIso();
  const today = parseYmd(todayYmd);
  const [cursor, setCursor] = useState({
    year: today.year,
    month: today.month,
  });
  const [selectedYmd, setSelectedYmd] = useState(todayYmd);
  const [movements, setMovements] = useState<CalendarMovement[]>([]);

  useEffect(() => {
    let alive = true;
    void listMovementsForMonth(cursor.year, cursor.month).then((list) => {
      if (alive) setMovements(list);
    });
    return () => {
      alive = false;
    };
  }, [cursor.year, cursor.month, refreshKey]);

  const cards = debts.filter(
    (d) => d.kind === "credit_card" || d.instrumentId != null,
  );
  const loans = debts.filter((d) => !cards.includes(d));

  const colorById = useMemo(() => {
    const map = new Map<string, number>();
    let i = 0;
    for (const d of debts) {
      map.set(d.id, (i % 6) + 1);
      i += 1;
    }
    for (const s of subscriptions) {
      map.set(s.id, (i % 6) + 1);
      i += 1;
    }
    return map;
  }, [debts, subscriptions]);

  const instrumentColors = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of movements) {
      const key = instrumentKey(m);
      if (!seen.has(key)) seen.set(key, instrumentDisplayLabel(m));
    }
    const entries = [...seen.entries()].sort((a, b) =>
      a[1].localeCompare(b[1], "es"),
    );
    const map = new Map<string, InstrumentColor>();
    let i = 0;
    for (const [key, label] of entries) {
      map.set(key, {
        key,
        label,
        colorIndex: key === CASH_KEY ? null : (i % 6) + 1,
      });
      if (key !== CASH_KEY) i += 1;
    }
    return map;
  }, [movements]);

  const byDay = useMemo(() => {
    const map = new Map<string, DayOccurrence[]>();

    function push(ymd: string, occ: DayOccurrence) {
      const list = map.get(ymd) ?? [];
      list.push(occ);
      map.set(ymd, list);
    }

    for (const d of cards) {
      for (const occ of occurrencesInMonthDebt(d, cursor.year, cursor.month)) {
        const status = periodStatus({
          satisfiedMonth: d.satisfiedMonth,
          dueYmd: occ.ymd,
          todayYmd,
        });
        push(occ.ymd, {
          id: d.id,
          kind: "card",
          label: d.label,
          amountMinor: d.balanceMinor,
          currency: d.currency,
          paid: occ.paid,
          status: occ.paid ? "paid" : status,
          colorIndex: colorById.get(d.id) ?? 1,
        });
      }
    }

    for (const d of loans) {
      for (const occ of occurrencesInMonthDebt(d, cursor.year, cursor.month)) {
        const status = periodStatus({
          satisfiedMonth: d.satisfiedMonth,
          dueYmd: occ.ymd,
          todayYmd,
        });
        push(occ.ymd, {
          id: d.id,
          kind: "debt",
          label: d.label,
          amountMinor: d.minPaymentMinor ?? d.balanceMinor,
          currency: d.currency,
          paid: occ.paid,
          status: occ.paid ? "paid" : status,
          colorIndex: colorById.get(d.id) ?? 1,
        });
      }
    }

    for (const s of subscriptions) {
      for (const occ of occurrencesInMonthSub(s, cursor.year, cursor.month)) {
        const status = periodStatus({
          satisfiedMonth: s.satisfiedMonth,
          dueYmd: occ.ymd,
          todayYmd,
        });
        push(occ.ymd, {
          id: s.id,
          kind: "subscription",
          label: s.label,
          amountMinor: s.amountMinor,
          currency: s.currency,
          paid: occ.paid,
          status: occ.paid ? "paid" : status,
          colorIndex: colorById.get(s.id) ?? 1,
        });
      }
    }

    return map;
  }, [cards, loans, subscriptions, cursor, todayYmd, colorById]);

  const movementsByDay = useMemo(() => {
    const map = new Map<string, CalendarMovement[]>();
    for (const m of movements) {
      const list = map.get(m.bookedYmd) ?? [];
      list.push(m);
      map.set(m.bookedYmd, list);
    }
    return map;
  }, [movements]);

  const dayOutTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const [ymd, list] of movementsByDay) {
      let out = 0;
      for (const m of list) {
        if (m.direction === "out") out += m.amountBaseMinor;
      }
      map.set(ymd, out);
    }
    return map;
  }, [movementsByDay]);

  const maxDayOut = useMemo(() => {
    let max = 0;
    for (const v of dayOutTotals.values()) {
      if (v > max) max = v;
    }
    return max;
  }, [dayOutTotals]);

  const stackedByDay = useMemo(() => {
    const map = new Map<string, { key: string; amount: number }[]>();
    for (const [ymd, list] of movementsByDay) {
      const byInst = new Map<string, number>();
      for (const m of list) {
        if (m.direction !== "out") continue;
        const key = instrumentKey(m);
        byInst.set(key, (byInst.get(key) ?? 0) + m.amountBaseMinor);
      }
      const segments = [...byInst.entries()]
        .map(([key, amount]) => ({ key, amount }))
        .filter((s) => s.amount > 0)
        .sort((a, b) => b.amount - a.amount);
      if (segments.length > 0) map.set(ymd, segments);
    }
    return map;
  }, [movementsByDay]);

  const topCategories = useMemo(() => {
    const byCat = new Map<string, { label: string; amount: number }>();
    let total = 0;
    for (const m of movements) {
      if (m.direction !== "out") continue;
      total += m.amountBaseMinor;
      const prev = byCat.get(m.category);
      if (prev) {
        prev.amount += m.amountBaseMinor;
      } else {
        byCat.set(m.category, {
          label: m.categoryLabel,
          amount: m.amountBaseMinor,
        });
      }
    }
    if (total <= 0) return [];
    return [...byCat.values()]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map((c) => ({
        label: c.label,
        pct: Math.round((c.amount / total) * 100),
      }));
  }, [movements]);

  const undatedSubs = subscriptions.filter((s) => s.nextCharge == null);

  const dim = daysInMonth(cursor.year, cursor.month);
  const firstDow = new Date(
    Date.UTC(cursor.year, cursor.month - 1, 1),
  ).getUTCDay();
  // Monday-first: Sun=0 → 6
  const lead = firstDow === 0 ? 6 : firstDow - 1;
  const cells: (string | null)[] = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let day = 1; day <= dim; day += 1) {
    cells.push(
      `${cursor.year}-${String(cursor.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    );
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedOccs = byDay.get(selectedYmd) ?? [];
  const selectedMovements = movementsByDay.get(selectedYmd) ?? [];
  const selectedDayIn = selectedMovements
    .filter((m) => m.direction === "in")
    .reduce((s, m) => s + m.amountBaseMinor, 0);
  const selectedDayOut = selectedMovements
    .filter((m) => m.direction === "out")
    .reduce((s, m) => s + m.amountBaseMinor, 0);

  function shiftMonth(delta: number) {
    let { year, month } = cursor;
    month += delta;
    while (month > 12) {
      month -= 12;
      year += 1;
    }
    while (month < 1) {
      month += 12;
      year -= 1;
    }
    setCursor({ year, month });
    const clampDay = Math.min(
      parseYmd(selectedYmd).day,
      daysInMonth(year, month),
    );
    setSelectedYmd(
      `${year}-${String(month).padStart(2, "0")}-${String(clampDay).padStart(2, "0")}`,
    );
  }

  function goToday() {
    setCursor({ year: today.year, month: today.month });
    setSelectedYmd(todayYmd);
  }

  const empty =
    debts.length === 0 &&
    subscriptions.length === 0 &&
    movements.length === 0;

  const instrumentLegend = [...instrumentColors.values()];

  return (
    <section className="flex flex-col gap-8 py-2">
      {empty ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium text-foreground">
            Aún no hay fechas que mostrar
          </p>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
            Cuando tengas deudas, tarjetas o servicios con día de cobro, o
            movimientos del extracto, aquí ves el mes completo.
          </p>
          <Button size="lg" variant="outline" onClick={onGoToObligaciones}>
            Ir a Obligaciones
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="size-8 p-0"
                aria-label="Mes anterior"
                onClick={() => shiftMonth(-1)}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <p className="min-w-[10rem] text-center font-display text-lg font-semibold tracking-tight text-foreground">
                {monthLabel(cursor.year, cursor.month)}
              </p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="size-8 p-0"
                aria-label="Mes siguiente"
                onClick={() => shiftMonth(1)}
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={goToday}>
              Hoy
            </Button>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <LegendDot className="bg-primary" label="Tarjeta" />
            <LegendDot className="bg-warning" label="Deuda" />
            <LegendDot className="bg-[var(--plan-debt-3)]" label="Servicio" />
            <LegendDot className="bg-destructive" label="Vencida" />
            {instrumentLegend.map((inst) => (
              <LegendDot
                key={inst.key}
                label={inst.label}
                style={
                  inst.colorIndex != null
                    ? {
                        backgroundColor: `var(--account-${inst.colorIndex})`,
                      }
                    : undefined
                }
                className={
                  inst.colorIndex == null ? "bg-muted-foreground" : undefined
                }
              />
            ))}
          </div>

          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-border bg-border">
                {WEEKDAYS.map((d) => (
                  <div
                    key={d}
                    className="bg-card/80 px-1.5 py-2 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
                  >
                    {d}
                  </div>
                ))}
                {cells.map((ymd, idx) => {
                  if (ymd == null) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="min-h-[4.5rem] bg-background/40"
                      />
                    );
                  }
                  const dayNum = Number(ymd.slice(-2));
                  const occs = byDay.get(ymd) ?? [];
                  const isToday = ymd === todayYmd;
                  const isSelected = ymd === selectedYmd;
                  const level = heatLevel(dayOutTotals.get(ymd) ?? 0, maxDayOut);
                  const segments = stackedByDay.get(ymd) ?? [];
                  const segmentTotal = segments.reduce(
                    (s, seg) => s + seg.amount,
                    0,
                  );

                  return (
                    <button
                      key={ymd}
                      type="button"
                      onClick={() => setSelectedYmd(ymd)}
                      className={cn(
                        "relative flex min-h-[4.5rem] flex-col gap-1 bg-background p-1.5 pb-2.5 text-left transition-colors hover:bg-card/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                        level > 0 && HEAT_BG[level as 1 | 2 | 3 | 4],
                        isSelected &&
                          "bg-card ring-1 ring-inset ring-primary/40",
                        isToday && !isSelected && level === 0 && "bg-primary/5",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex size-6 items-center justify-center rounded-full text-xs tabular",
                          isToday
                            ? "bg-primary font-semibold text-primary-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {dayNum}
                      </span>

                      <div className="mt-auto flex flex-wrap gap-0.5 pb-0.5">
                        {occs.slice(0, 4).map((o) => (
                          <span
                            key={`${o.kind}-${o.id}`}
                            title={o.label}
                            className={cn(
                              "size-1.5 rounded-full",
                              o.paid && "bg-primary",
                              !o.paid &&
                                o.status === "overdue" &&
                                "bg-destructive",
                              !o.paid &&
                                o.status === "due_soon" &&
                                "bg-warning",
                              !o.paid &&
                                (o.status === "upcoming" ||
                                  o.status === "paid") &&
                                "opacity-80",
                            )}
                            style={
                              !o.paid &&
                              o.status !== "overdue" &&
                              o.status !== "due_soon"
                                ? {
                                    backgroundColor: `var(--plan-debt-${o.colorIndex})`,
                                  }
                                : undefined
                            }
                          />
                        ))}
                        {occs.length > 4 && (
                          <span className="text-[9px] text-muted-foreground">
                            +{occs.length - 4}
                          </span>
                        )}
                      </div>

                      {segments.length > 0 && segmentTotal > 0 && (
                        <span
                          className="absolute inset-x-0 bottom-0 flex h-[3px] overflow-hidden"
                          aria-hidden
                        >
                          {segments.map((seg) => {
                            const color = instrumentColors.get(seg.key);
                            const widthPct = (seg.amount / segmentTotal) * 100;
                            return (
                              <span
                                key={seg.key}
                                className={cn(
                                  color?.colorIndex == null &&
                                    "bg-muted-foreground/70",
                                )}
                                style={{
                                  width: `${widthPct}%`,
                                  ...(color?.colorIndex != null
                                    ? {
                                        backgroundColor: `var(--account-${color.colorIndex})`,
                                      }
                                    : {}),
                                }}
                              />
                            );
                          })}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {topCategories.length > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  En qué se fue:{" "}
                  {topCategories
                    .map((c) => `${c.label} ${c.pct}%`)
                    .join(" · ")}
                </p>
              )}
            </div>

            <aside className="flex flex-col gap-4 lg:col-span-4">
              <div>
                <p className="text-sm font-medium text-foreground">
                  {selectedYmd === todayYmd
                    ? "Hoy"
                    : formatShortDay(selectedYmd)}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {selectedOccs.length === 0 && selectedMovements.length === 0
                    ? "Sin vencimientos ni movimientos este día"
                    : [
                        selectedOccs.length > 0
                          ? `${selectedOccs.length} ${selectedOccs.length === 1 ? "pago" : "pagos"}`
                          : null,
                        selectedMovements.length > 0
                          ? `${selectedMovements.length} ${selectedMovements.length === 1 ? "movimiento" : "movimientos"}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </p>
              </div>

              {selectedOccs.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {selectedOccs.map((o) => (
                    <DayAgendaRow
                      key={`${o.kind}-${o.id}`}
                      occ={o}
                      todayYmd={todayYmd}
                      selectedYmd={selectedYmd}
                      onMark={() =>
                        onMarkSatisfied(
                          o.kind === "subscription" ? "subscription" : "debt",
                          o.id,
                        )
                      }
                      onClear={() =>
                        onClearSatisfied(
                          o.kind === "subscription" ? "subscription" : "debt",
                          o.id,
                        )
                      }
                    />
                  ))}
                </ul>
              )}

              {selectedMovements.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Movimientos
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Salieron {formatMoney(selectedDayOut, "COP")}
                    {" · "}
                    Entraron {formatMoney(selectedDayIn, "COP")}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {selectedMovements.map((m) => {
                      const key = instrumentKey(m);
                      const color = instrumentColors.get(key);
                      return (
                        <li
                          key={m.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border/60 bg-card/30 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <span
                              className={cn(
                                "mt-1.5 size-1.5 shrink-0 rounded-full",
                                color?.colorIndex == null &&
                                  "bg-muted-foreground",
                              )}
                              style={
                                color?.colorIndex != null
                                  ? {
                                      backgroundColor: `var(--account-${color.colorIndex})`,
                                    }
                                  : undefined
                              }
                              aria-hidden
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm text-foreground">
                                {m.label}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                {m.categoryLabel}
                                {" · "}
                                {color?.label ?? "Efectivo"}
                              </p>
                            </div>
                          </div>
                          <p
                            className={cn(
                              "tabular shrink-0 text-sm",
                              m.direction === "in"
                                ? "text-primary"
                                : "text-foreground",
                            )}
                          >
                            {m.direction === "in" ? "+" : "−"}
                            {formatMoney(m.amountMinor, m.currency)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {selectedOccs.length === 0 && selectedMovements.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Elige un día con puntos o barra de gasto para ver el detalle.
                </p>
              )}
            </aside>
          </div>

          {undatedSubs.length > 0 && (
            <div className="rounded-xl border border-dashed border-border px-4 py-3">
              <p className="text-sm font-medium text-foreground">
                Sin fecha — ponles día de cobro
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Estos servicios no aparecen en el calendario hasta que tengan
                próximo cobro.
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {undatedSubs.map((s) => (
                  <li key={s.id}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={onGoToObligaciones}
                    >
                      {s.label}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function LegendDot({
  className,
  label,
  style,
}: {
  className?: string;
  label: string;
  style?: CSSProperties;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={cn("size-1.5 rounded-full", className)}
        style={style}
      />
      {label}
    </span>
  );
}

function DayAgendaRow({
  occ,
  todayYmd,
  selectedYmd,
  onMark,
  onClear,
}: {
  occ: DayOccurrence;
  todayYmd: string;
  selectedYmd: string;
  onMark: () => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const kindLabel =
    occ.kind === "card"
      ? "Tarjeta"
      : occ.kind === "debt"
        ? "Deuda"
        : "Servicio";

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-card/40 px-3.5 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            className={cn(
              "truncate text-sm font-medium",
              occ.paid
                ? "text-muted-foreground line-through"
                : "text-foreground",
            )}
          >
            {occ.label}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {kindLabel}
            {" · "}
            <span
              className={cn(
                occ.status === "overdue" && "text-destructive",
                occ.status === "due_soon" && "text-warning",
                occ.status === "paid" && "text-primary",
              )}
            >
              {occ.paid
                ? "pagada"
                : relativeDueLabel(selectedYmd, todayYmd).startsWith("venc")
                  ? relativeDueLabel(selectedYmd, todayYmd)
                  : selectedYmd === todayYmd
                    ? "vence hoy"
                    : `vence ${formatShortDay(selectedYmd)}`}
            </span>
          </p>
        </div>
        <p className="tabular shrink-0 text-sm text-foreground">
          {formatMoney(occ.amountMinor, occ.currency)}
        </p>
      </div>
      {occ.paid ? (
        <div className="flex items-center gap-1">
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 text-xs font-medium text-primary">
            <Check className="size-3" aria-hidden />
            Pagada
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => void onClear()}
          >
            Pendiente
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 w-fit text-xs"
          onClick={() => void onMark()}
        >
          Marcar pagada
        </Button>
      )}
    </li>
  );
}
