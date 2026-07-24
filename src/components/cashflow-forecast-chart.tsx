import { useCallback, useRef, useState } from "react";
import { Minus, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { computeCashflowForecast } from "@/lib/cashflow-forecast";
import { convertMinor, formatMoney, type FxRates } from "@/lib/money";
import type { CashflowSnapshot } from "@/lib/cashflow";
import type { Currency } from "@/lib/types";

const W = 560;
const H = 168;
const PAD_L = 46;
const PAD_R = 10;
const PAD_T = 14;
const PAD_B = 10;

function monthShort(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", { month: "short" }).format(
    new Date(y, m - 1, 1),
  );
}

function monthLong(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, 1));
}

/** Compacto para ticks del eje Y (sin código de divisa). */
function formatAxis(amountMinor: number, currency: Currency): string {
  const amount = amountMinor / (currency === "COP" ? 1 : 100);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : amount > 0 ? "+" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const rounded = m >= 10 ? Math.round(m) : Math.round(m * 10) / 10;
    return `${sign}${rounded}M`;
  }
  if (abs >= 1000) {
    const k = abs / 1000;
    const rounded = k >= 10 ? Math.round(k) : Math.round(k * 10) / 10;
    return `${sign}${rounded}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

/** Ticks "bonitos" que incluyen 0 si cae en el rango. */
function niceTicks(min: number, max: number, target = 4): number[] {
  const span = Math.max(max - min, 1);
  const raw = span / Math.max(target - 1, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((n) => n >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  if (lo < 0 && hi > 0 && !ticks.some((t) => t === 0)) {
    ticks.push(0);
    ticks.sort((a, b) => a - b);
  }
  return ticks;
}

function toBase(
  usdCents: number,
  baseCurrency: Currency,
  rates: FxRates,
): number {
  return convertMinor(usdCents, "USD", baseCurrency, rates);
}

type ChartPoint = {
  periodMonth: string;
  kind: "history" | "projection";
  baseMinor: number;
  optimisticMinor?: number;
  pessimisticMinor?: number;
};

type Props = {
  cashflow: CashflowSnapshot | null;
  baseCurrency: Currency;
  onImport: () => void;
};

/** Neto acumulado real + proyección con banda pesimista/optimista (divisa base). */
export function CashflowForecastChart({
  cashflow,
  baseCurrency,
  onImport,
}: Props) {
  const forecast = cashflow ? computeCashflowForecast(cashflow) : null;
  const rates: FxRates = cashflow?.rates ?? {};
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  /** Cuántos meses de historia visibles (desde el final). null = todos. */
  const [histVisible, setHistVisible] = useState<number | null>(null);
  /** Tras ver toda la historia, alejar ancla el eje Y en 0. */
  const [includeZero, setIncludeZero] = useState(false);

  const fullHistory = forecast?.history ?? [];
  const projectionRaw = forecast?.projection ?? [];
  const ready = Boolean(forecast?.ready);

  const minHist = Math.min(3, fullHistory.length || 3);
  const visibleCount = ready
    ? Math.min(
        fullHistory.length,
        Math.max(minHist, histVisible ?? fullHistory.length),
      )
    : 0;
  const historyUsd = ready
    ? fullHistory.slice(fullHistory.length - visibleCount)
    : [];
  const history = historyUsd.map((h) => ({
    periodMonth: h.periodMonth,
    cumMinor: toBase(h.cumUsdCents, baseCurrency, rates),
  }));
  const projection = projectionRaw.map((p) => ({
    periodMonth: p.periodMonth,
    baseMinor: toBase(p.baseUsdCents, baseCurrency, rates),
    optimisticMinor: toBase(p.optimisticUsdCents, baseCurrency, rates),
    pessimisticMinor: toBase(p.pessimisticUsdCents, baseCurrency, rates),
  }));
  const atFullHistory = visibleCount >= fullHistory.length;
  const canZoomIn = ready && (includeZero || visibleCount > minHist);
  const canZoomOut = ready && (!atFullHistory || !includeZero);

  const points: ChartPoint[] = ready
    ? [
        ...history.map((h) => ({
          periodMonth: h.periodMonth,
          kind: "history" as const,
          baseMinor: h.cumMinor,
        })),
        ...projection.map((p) => ({
          periodMonth: p.periodMonth,
          kind: "projection" as const,
          baseMinor: p.baseMinor,
          optimisticMinor: p.optimisticMinor,
          pessimisticMinor: p.pessimisticMinor,
        })),
      ]
    : [];

  const n = points.length;
  const plotW = W - PAD_L - PAD_R;

  const onMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const svg = svgRef.current;
      if (!svg || n < 2) return;
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * W;
      const t = (px - PAD_L) / plotW;
      const idx = Math.round(t * (n - 1));
      setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
    },
    [n, plotW],
  );

  const zoomIn = () => {
    if (includeZero) {
      setIncludeZero(false);
      return;
    }
    setHistVisible((prev) => {
      const cur = prev ?? fullHistory.length;
      return Math.max(minHist, cur - Math.max(2, Math.round(cur / 3)));
    });
  };

  const zoomOut = () => {
    if (atFullHistory) {
      setIncludeZero(true);
      return;
    }
    setHistVisible((prev) => {
      const cur = prev ?? fullHistory.length;
      const next = Math.min(
        fullHistory.length,
        cur + Math.max(2, Math.round(cur / 3)),
      );
      return next === fullHistory.length ? null : next;
    });
  };

  if (!ready) {
    return (
      <section aria-label="Tendencia del neto" className="flex flex-col">
        <p className="mb-3 text-sm font-medium text-foreground">
          Tendencia del neto
        </p>
        <div className="rounded-xl border border-dashed border-border px-4 py-5">
          <p className="text-sm text-muted-foreground">
            Con al menos 3 meses de extractos te muestro cómo viene tu neto y
            hacia dónde va — escenario pesimista y optimista.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 gap-1.5"
            onClick={onImport}
          >
            <Upload className="size-3.5" aria-hidden />
            Traer extracto
          </Button>
        </div>
      </section>
    );
  }

  const lastHistIdx = history.length - 1;
  const plotH = H - PAD_T - PAD_B;
  const x = (i: number) => PAD_L + (i / Math.max(n - 1, 1)) * plotW;

  const values = [
    ...history.map((h) => h.cumMinor),
    ...projection.flatMap((p) => [p.optimisticMinor, p.pessimisticMinor]),
  ];
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const pad = Math.max((dataMax - dataMin) * 0.08, 1);
  let yMin = dataMin - pad;
  let yMax = dataMax + pad;
  // Cerca del 0 (±25% del span) o zoom-out anclado: incluir 0.
  const span0 = yMax - yMin;
  if (includeZero || (yMin > 0 && yMin < span0 * 0.25)) yMin = Math.min(yMin, 0);
  if (includeZero || (yMax < 0 && yMax > -span0 * 0.25)) yMax = Math.max(yMax, 0);

  const ticks = niceTicks(yMin, yMax);
  yMin = Math.min(yMin, ticks[0] ?? yMin);
  yMax = Math.max(yMax, ticks[ticks.length - 1] ?? yMax);
  const span = Math.max(yMax - yMin, 1);
  const y = (v: number) => PAD_T + (1 - (v - yMin) / span) * plotH;

  const histPath = history
    .map((h, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(h.cumMinor)}`)
    .join(" ");

  const lastCum = history[lastHistIdx].cumMinor;
  const projIdx = (i: number) => lastHistIdx + 1 + i;

  const bandPath = [
    `M${x(lastHistIdx)},${y(lastCum)}`,
    ...projection.map(
      (p, i) => `L${x(projIdx(i))},${y(p.optimisticMinor)}`,
    ),
    ...projection
      .slice()
      .reverse()
      .map(
        (p, i) =>
          `L${x(projIdx(projection.length - 1 - i))},${y(p.pessimisticMinor)}`,
      ),
    "Z",
  ].join(" ");

  const basePath = [
    `M${x(lastHistIdx)},${y(lastCum)}`,
    ...projection.map((p, i) => `L${x(projIdx(i))},${y(p.baseMinor)}`),
  ].join(" ");

  const lastProj = projection[projection.length - 1];
  const hover = hoverIdx != null ? points[hoverIdx] : null;

  return (
    <section aria-label="Tendencia del neto" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-foreground">
            Tendencia del neto
          </p>
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={!canZoomOut}
              onClick={zoomOut}
              aria-label="Alejar"
              title="Alejar"
            >
              <Minus aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={!canZoomIn}
              onClick={zoomIn}
              aria-label="Acercar"
              title="Acercar"
            >
              <Plus aria-hidden />
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          acumulado · {baseCurrency} · banda pesimista–optimista
        </p>
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full cursor-crosshair"
          role="img"
          aria-label={`Neto acumulado: ${formatMoney(lastCum, baseCurrency)} hoy; en ${projection.length} meses entre ${formatMoney(lastProj.pessimisticMinor, baseCurrency)} y ${formatMoney(lastProj.optimisticMinor, baseCurrency)}`}
          onMouseMove={onMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {ticks.map((tick) => {
            const yy = y(tick);
            const isZero = tick === 0;
            return (
              <g key={tick}>
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={yy}
                  y2={yy}
                  stroke="var(--border)"
                  strokeOpacity={isZero ? 1 : 0.55}
                  strokeDasharray={isZero ? "3 4" : undefined}
                  strokeWidth={isZero ? 1.25 : 1}
                />
                <text
                  x={PAD_L - 6}
                  y={yy + 3}
                  textAnchor="end"
                  className="fill-muted-foreground"
                  style={{ fontSize: 9, fontVariantNumeric: "tabular-nums" }}
                  opacity={isZero ? 0.9 : 0.65}
                >
                  {formatAxis(tick, baseCurrency)}
                </text>
              </g>
            );
          })}

          <line
            x1={x(lastHistIdx)}
            x2={x(lastHistIdx)}
            y1={PAD_T - 4}
            y2={H - PAD_B + 4}
            stroke="var(--border)"
          />

          <path d={bandPath} fill="var(--primary)" opacity={0.12} />
          <path
            d={basePath}
            fill="none"
            stroke="var(--primary)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
          <path
            d={histPath}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
          />

          {history.map((h, i) => (
            <circle
              key={h.periodMonth}
              cx={x(i)}
              cy={y(h.cumMinor)}
              r={hoverIdx === i ? 3.5 : 2}
              fill="var(--foreground)"
              opacity={hoverIdx === i ? 1 : 0.35}
            />
          ))}

          <circle
            cx={x(lastHistIdx)}
            cy={y(lastCum)}
            r={3.5}
            fill="var(--primary)"
          />

          {projection.map((p, i) => {
            const idx = projIdx(i);
            return (
              <circle
                key={p.periodMonth}
                cx={x(idx)}
                cy={y(p.baseMinor)}
                r={hoverIdx === idx ? 3.5 : 2}
                fill="var(--primary)"
                opacity={hoverIdx === idx ? 1 : 0.45}
              />
            );
          })}

          {hoverIdx != null && hover && (
            <g pointerEvents="none">
              <line
                x1={x(hoverIdx)}
                x2={x(hoverIdx)}
                y1={PAD_T}
                y2={H - PAD_B}
                stroke="var(--foreground)"
                strokeOpacity={0.2}
              />
              <circle
                cx={x(hoverIdx)}
                cy={y(hover.baseMinor)}
                r={4.5}
                fill="var(--background)"
                stroke={
                  hover.kind === "history"
                    ? "var(--foreground)"
                    : "var(--primary)"
                }
                strokeWidth={1.75}
              />
            </g>
          )}

          <rect
            x={PAD_L}
            y={PAD_T}
            width={plotW}
            height={plotH}
            fill="transparent"
          />
        </svg>

        {hover && hoverIdx != null && (
          <div
            className="pointer-events-none absolute z-10 min-w-[8.5rem] rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-[0_4px_16px_rgba(28,27,25,0.1)]"
            style={{
              left: `clamp(0px, calc(${(x(hoverIdx) / W) * 100}% - 4.25rem), calc(100% - 9rem))`,
              top: 8,
            }}
          >
            <p className="text-muted-foreground capitalize">
              {monthLong(hover.periodMonth)}
              {hover.kind === "projection" ? " · proy." : ""}
            </p>
            <p className="tabular mt-0.5 font-medium text-foreground">
              {formatMoney(hover.baseMinor, baseCurrency)}
            </p>
            {hover.kind === "projection" &&
              hover.pessimisticMinor != null &&
              hover.optimisticMinor != null && (
                <p className="tabular mt-0.5 text-[11px] text-muted-foreground">
                  {formatMoney(hover.pessimisticMinor, baseCurrency)} –{" "}
                  {formatMoney(hover.optimisticMinor, baseCurrency)}
                </p>
              )}
          </div>
        )}
      </div>

      <div className="mt-1 flex justify-between pl-[2.6rem] text-[11px] text-muted-foreground">
        <span>{monthShort(history[0].periodMonth)}</span>
        <span className="font-medium text-foreground">
          hoy · {formatMoney(lastCum, baseCurrency)}
        </span>
        <span>
          {monthShort(lastProj.periodMonth)} ·{" "}
          {formatMoney(lastProj.pessimisticMinor, baseCurrency)} a{" "}
          {formatMoney(lastProj.optimisticMinor, baseCurrency)}
        </span>
      </div>
    </section>
  );
}
