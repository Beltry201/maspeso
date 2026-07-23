/**
 * Tendencia del neto acumulado de extractos + proyección determinística.
 * Banda pesimista/optimista = percentiles 25/75 del neto mensual histórico.
 * No predice mercado ni TRM: solo extrapola el comportamiento real del usuario.
 */
import type { CashflowSnapshot } from "./cashflow";

export type ForecastHistoryPoint = {
  periodMonth: string;
  /** Neto acumulado (USD centavos) desde el primer mes con datos. */
  cumUsdCents: number;
};

export type ForecastProjectionPoint = {
  periodMonth: string;
  baseUsdCents: number;
  optimisticUsdCents: number;
  pessimisticUsdCents: number;
};

export type CashflowForecast = {
  history: ForecastHistoryPoint[];
  projection: ForecastProjectionPoint[];
  /** false = menos de 3 meses de historial; no vale la pena proyectar. */
  ready: boolean;
};

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function addMonths(period: string, n: number): string {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function computeCashflowForecast(
  cf: CashflowSnapshot,
  horizon = 6,
): CashflowForecast {
  let cum = 0;
  const history: ForecastHistoryPoint[] = cf.months.map((m) => {
    cum += m.netUsdCents;
    return { periodMonth: m.periodMonth, cumUsdCents: cum };
  });

  const ready = history.length >= 3;
  if (!ready) return { history, projection: [], ready };

  // Últimos 12 netos mensuales: base = mediana, banda = p25–p75.
  const nets = cf.months
    .slice(-12)
    .map((m) => m.netUsdCents)
    .sort((a, b) => a - b);
  const base = percentile(nets, 0.5);
  const pessimistic = percentile(nets, 0.25);
  const optimistic = percentile(nets, 0.75);

  const last = history[history.length - 1];
  const projection: ForecastProjectionPoint[] = Array.from(
    { length: horizon },
    (_, i) => {
      const k = i + 1;
      return {
        periodMonth: addMonths(last.periodMonth, k),
        baseUsdCents: last.cumUsdCents + base * k,
        optimisticUsdCents: last.cumUsdCents + optimistic * k,
        pessimisticUsdCents: last.cumUsdCents + pessimistic * k,
      };
    },
  );

  return { history, projection, ready };
}
