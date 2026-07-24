import { useCallback, useMemo, useRef, useState } from "react";
import type { PlanCurvePoint } from "@/lib/payment-plan";
import { formatMoney } from "@/lib/money";
import type { Currency } from "@/lib/types";

const W = 480;
const H = 140;
const PAD = { t: 14, r: 12, b: 22, l: 52 };

type Props = {
  curve: PlanCurvePoint[];
  baselineCurve: PlanCurvePoint[];
  baseCurrency?: Currency;
};

function monthLong(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, 1));
}

function pathFrom(
  points: Array<{ balance: number }>,
  x: (i: number) => number,
  y: (v: number) => number,
): string {
  if (points.length === 0) return "";
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(p.balance)}`)
    .join(" ");
}

/** Curva saldo deudas → 0. Ghost = ritmo mínimo. Hover con detalle. */
export function PaymentPlanTrend({
  curve,
  baselineCurve,
  baseCurrency = "COP",
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const baselineByMonth = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of baselineCurve) m.set(p.month, p.balanceCop);
    return m;
  }, [baselineCurve]);

  const series = useMemo(
    () =>
      curve.map((p) => ({
        month: p.month,
        monthIndex: p.monthIndex,
        plan: p.balanceCop,
        baseline: baselineByMonth.get(p.month) ?? null,
      })),
    [curve, baselineByMonth],
  );

  const n = series.length;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;

  const { maxY, planPath, basePath, x, y } = useMemo(() => {
    const max = Math.max(
      1,
      ...series.map((p) => p.plan),
      ...series.map((p) => p.baseline ?? 0),
    );
    const xAt = (i: number) => PAD.l + (i / Math.max(n - 1, 1)) * plotW;
    const yAt = (v: number) => PAD.t + plotH * (1 - v / max);
    const alignedBase = series.every((p) => p.baseline != null)
      ? series.map((p) => ({ balance: p.baseline! }))
      : [];

    return {
      maxY: max,
      planPath: pathFrom(
        series.map((p) => ({ balance: p.plan })),
        xAt,
        yAt,
      ),
      basePath:
        alignedBase.length > 1 ? pathFrom(alignedBase, xAt, yAt) : "",
      x: xAt,
      y: yAt,
    };
  }, [series, n, plotW, plotH]);

  const onMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const svg = svgRef.current;
      if (!svg || n < 2) return;
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * W;
      const t = (px - PAD.l) / plotW;
      const idx = Math.round(t * (n - 1));
      setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
    },
    [n, plotW],
  );

  if (curve.length < 2) return null;

  const activeIdx = hoverIdx ?? 0;
  const active = series[activeIdx];
  const saved =
    active.baseline != null
      ? Math.max(0, active.baseline - active.plan)
      : null;
  const endLabel = series[series.length - 1]?.month;

  return (
    <div className="mt-2">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-xs text-muted-foreground">Saldo de deudas</p>
        <p className="text-[11px] text-muted-foreground">
          {hoverIdx == null ? "Pasa el cursor para ver el detalle" : "\u00a0"}
        </p>
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full cursor-crosshair text-foreground"
          role="img"
          aria-label="Tendencia del saldo de deudas bajo el plan. Pasa el cursor para ver el saldo por mes."
          onMouseMove={onMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Eje Y suave */}
          <text
            x={PAD.l - 6}
            y={PAD.t + 3}
            textAnchor="end"
            className="fill-muted-foreground"
            style={{ fontSize: 9, fontVariantNumeric: "tabular-nums" }}
          >
            {formatAxis(maxY, baseCurrency)}
          </text>
          <text
            x={PAD.l - 6}
            y={H - PAD.b + 3}
            textAnchor="end"
            className="fill-muted-foreground"
            style={{ fontSize: 9, fontVariantNumeric: "tabular-nums" }}
          >
            0
          </text>
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={H - PAD.b}
            y2={H - PAD.b}
            stroke="var(--border)"
            strokeOpacity={0.7}
          />

          {basePath && (
            <path
              d={basePath}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.22}
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
          )}
          <path
            d={planPath}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Puntos sutiles; el activo destaca */}
          {series.map((p, i) => {
            const focused = hoverIdx === i;
            const isEnd = i === n - 1 || i === 0;
            if (!focused && !isEnd && n > 24 && i % Math.ceil(n / 12) !== 0) {
              return null;
            }
            return (
              <circle
                key={p.month}
                cx={x(i)}
                cy={y(p.plan)}
                r={focused ? 3.5 : isEnd ? 2.5 : 1.75}
                fill="var(--foreground)"
                opacity={focused ? 1 : isEnd ? 0.55 : 0.25}
              />
            );
          })}

          {hoverIdx != null && (
            <g pointerEvents="none">
              <line
                x1={x(hoverIdx)}
                x2={x(hoverIdx)}
                y1={PAD.t}
                y2={H - PAD.b}
                stroke="var(--foreground)"
                strokeOpacity={0.18}
              />
              {active.baseline != null && (
                <circle
                  cx={x(hoverIdx)}
                  cy={y(active.baseline)}
                  r={3}
                  fill="var(--background)"
                  stroke="var(--foreground)"
                  strokeOpacity={0.35}
                  strokeWidth={1.25}
                  strokeDasharray="2 2"
                />
              )}
              <circle
                cx={x(hoverIdx)}
                cy={y(active.plan)}
                r={4.5}
                fill="var(--background)"
                stroke="var(--foreground)"
                strokeWidth={1.75}
              />
            </g>
          )}

          <text
            x={PAD.l}
            y={H - 4}
            className="fill-muted-foreground"
            style={{ fontSize: 10 }}
          >
            Hoy
          </text>
          {endLabel && (
            <text
              x={W - PAD.r}
              y={H - 4}
              textAnchor="end"
              className="fill-muted-foreground"
              style={{ fontSize: 10 }}
            >
              {endLabel}
            </text>
          )}

          {/* Hit area */}
          <rect
            x={PAD.l}
            y={PAD.t}
            width={plotW}
            height={plotH}
            fill="transparent"
          />
        </svg>

        {hoverIdx != null && (
          <div
            className="pointer-events-none absolute z-10 min-w-[10rem] rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-[0_4px_16px_rgba(28,27,25,0.1)]"
            style={{
              left: `clamp(0px, calc(${(x(hoverIdx) / W) * 100}% - 5rem), calc(100% - 10.5rem))`,
              top: 4,
            }}
          >
            <p className="capitalize text-muted-foreground">
              {active.monthIndex === 0
                ? "Hoy"
                : monthLong(active.month)}
            </p>
            <p className="mt-0.5 font-medium tabular-nums text-foreground">
              {formatMoney(active.plan, baseCurrency)}
            </p>
            {active.baseline != null && (
              <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                Mínimas: {formatMoney(active.baseline, baseCurrency)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Detalle persistente: mes activo (hover o hoy) */}
      <div className="mt-3 space-y-1.5 border-t border-border/50 pt-3">
        <p className="text-xs capitalize text-muted-foreground">
          {active.monthIndex === 0 ? "Hoy" : monthLong(active.month)}
          {hoverIdx == null ? " · inicio" : ""}
        </p>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm text-muted-foreground">Con el plan</p>
          <p className="text-sm font-medium tabular-nums text-foreground">
            {formatMoney(active.plan, baseCurrency)}
          </p>
        </div>
        {active.baseline != null && (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm text-muted-foreground">A ritmo mínimo</p>
              <p className="text-sm tabular-nums text-muted-foreground">
                {formatMoney(active.baseline, baseCurrency)}
              </p>
            </div>
            {saved != null && saved > 0 && (
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm text-muted-foreground">Menos deuda</p>
                <p className="text-sm font-medium tabular-nums text-foreground">
                  {formatMoney(saved, baseCurrency)}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {basePath && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Línea punteada: a ritmo de cuotas mínimas
        </p>
      )}
    </div>
  );
}

/** Eje Y compacto (sin código de divisa para no saturar). */
function formatAxis(amountMinor: number, currency: Currency): string {
  const decimals = currency === "COP" ? 0 : 2;
  const amount = amountMinor / (currency === "COP" ? 1 : 100);
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const rounded = m >= 10 ? Math.round(m) : Math.round(m * 10) / 10;
    return `${rounded}M`;
  }
  if (abs >= 1000) {
    const k = abs / 1000;
    const rounded = k >= 10 ? Math.round(k) : Math.round(k * 10) / 10;
    return `${rounded}k`;
  }
  return new Intl.NumberFormat("es-CO", {
    maximumFractionDigits: decimals,
  }).format(amount);
}
