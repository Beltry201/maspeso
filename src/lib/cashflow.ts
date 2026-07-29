/**
 * Cashflow consolidado de extractos (ledger_entry).
 * Base de visualización: USD — todos los bancos/tarjetas/divisas van a un mismo eje.
 */
import { getDb } from "./db";
import { listExchangeRates } from "./ledger";
import { categoryLabel } from "./import/categories";
import {
  DEFAULT_FX_RATES,
  toCopMinor,
  toUsdCents,
  type FxRates,
} from "./money";
import type { Currency, EntryDirection } from "./types";

/** Equivalente USD centavos por moneda de origen (para apilar barras). */
export type CashflowByCurrency = Partial<Record<Currency, number>>;

export type CashflowMonth = {
  periodMonth: string;
  incomeUsdCents: number;
  expenseUsdCents: number;
  netUsdCents: number;
  entryCount: number;
  incomeByCurrency: CashflowByCurrency;
  expenseByCurrency: CashflowByCurrency;
};

export type CashflowCategory = {
  category: string;
  label: string;
  direction: EntryDirection;
  amountUsdCents: number;
  /** 0–1 sobre el total de esa dirección. */
  share: number;
};

export type CashflowSnapshot = {
  base: "USD";
  rates: Required<Pick<FxRates, "USDCOP" | "MXNCOP">> & {
    USDMXN?: number;
    asOf: string | null;
  };
  months: CashflowMonth[];
  /** Top egresos por categoría (across all months). */
  expenseCategories: CashflowCategory[];
  /** Top ingresos por categoría. */
  incomeCategories: CashflowCategory[];
  totals: {
    incomeUsdCents: number;
    expenseUsdCents: number;
    netUsdCents: number;
    entryCount: number;
    monthCount: number;
  };
  /** Divisas que aparecen en el historial (orden fijo COP → USD → MXN). */
  currenciesPresent: Currency[];
};

const CURRENCY_ORDER: Currency[] = ["COP", "USD", "MXN"];

/** Un movimiento individual para la tabla (moneda original, sin consolidar). */
export type LedgerMovement = {
  id: string;
  bookedAt: string;
  periodMonth: string;
  label: string;
  category: string;
  categoryLabel: string;
  direction: EntryDirection;
  amountMinor: number;
  currency: Currency;
  /** "Banco · Instrumento" o "Efectivo" si no tiene instrumento. */
  account: string;
};

type MovementRow = {
  id: string;
  booked_at: string;
  period_month: string;
  label: string;
  category: string;
  direction: EntryDirection;
  amount_minor: number;
  currency: Currency;
  instrument_label: string | null;
  institution: string | null;
};

/** Movimientos individuales, más recientes primero (para la tabla de Movimiento). */
export async function listRecentEntries(): Promise<LedgerMovement[]> {
  const db = await getDb();
  const rows = await db.select<MovementRow[]>(
    `SELECT e.id, e.booked_at, e.period_month, e.label, e.category,
            e.direction, e.amount_minor, e.currency,
            i.label AS instrument_label, b.institution
     FROM ledger_entry e
     LEFT JOIN instrument i ON i.id = e.instrument_id
     LEFT JOIN bank_account b ON b.id = i.bank_account_id
     WHERE e.excluded = 0
     ORDER BY e.booked_at DESC, e.id DESC`,
  );
  return rows.map((r) => ({
    id: r.id,
    bookedAt: r.booked_at,
    periodMonth: r.period_month,
    label: r.label,
    category: r.category,
    categoryLabel: categoryLabel(r.category),
    direction: r.direction,
    amountMinor: r.amount_minor,
    currency: r.currency,
    account: r.institution
      ? `${r.institution}${r.instrument_label ? ` · ${r.instrument_label}` : ""}`
      : "Efectivo",
  }));
}

/** Movimiento para el calendario: fecha YMD + monto en COP base (heat map / totales). */
export type CalendarMovement = {
  id: string;
  bookedYmd: string;
  direction: EntryDirection;
  amountMinor: number;
  currency: Currency;
  /** Monto en COP (pesos) para comparar días / instrumentos. */
  amountBaseMinor: number;
  category: string;
  categoryLabel: string;
  label: string;
  instrumentId: string | null;
  instrumentLabel: string | null;
  institution: string | null;
};

type CalendarMovementRow = {
  id: string;
  booked_at: string;
  direction: EntryDirection;
  amount_minor: number;
  currency: Currency;
  category: string;
  label: string;
  instrument_id: string | null;
  instrument_label: string | null;
  institution: string | null;
};

/** Movimientos del mes calendario (por booked_at), con FX a COP. */
export async function listMovementsForMonth(
  year: number,
  month: number,
): Promise<CalendarMovement[]> {
  const db = await getDb();
  const rates = await loadRates();
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const rows = await db.select<CalendarMovementRow[]>(
    `SELECT e.id, e.booked_at, e.direction, e.amount_minor, e.currency,
            e.category, e.label, e.instrument_id,
            i.label AS instrument_label, b.institution
     FROM ledger_entry e
     LEFT JOIN instrument i ON i.id = e.instrument_id
     LEFT JOIN bank_account b ON b.id = i.bank_account_id
     WHERE e.excluded = 0
       AND substr(e.booked_at, 1, 10) BETWEEN $1 AND $2
     ORDER BY e.booked_at ASC, e.id ASC`,
    [first, last],
  );

  return rows.map((r) => ({
    id: r.id,
    bookedYmd: r.booked_at.slice(0, 10),
    direction: r.direction,
    amountMinor: r.amount_minor,
    currency: r.currency,
    amountBaseMinor: toCopMinor(r.amount_minor, r.currency, rates),
    category: r.category,
    categoryLabel: categoryLabel(r.category),
    label: r.label,
    instrumentId: r.instrument_id,
    instrumentLabel: r.instrument_label,
    institution: r.institution,
  }));
}

function emptyByCurrency(): CashflowByCurrency {
  return {};
}

function addByCurrency(
  map: CashflowByCurrency,
  currency: Currency,
  usdCents: number,
): void {
  map[currency] = (map[currency] ?? 0) + usdCents;
}

type EntryRow = {
  period_month: string;
  direction: EntryDirection;
  amount_minor: number;
  currency: Currency;
  category: string;
};

async function loadRates(): Promise<CashflowSnapshot["rates"]> {
  const stored = await listExchangeRates();
  const rates: CashflowSnapshot["rates"] = {
    USDCOP: DEFAULT_FX_RATES.USDCOP,
    MXNCOP: DEFAULT_FX_RATES.MXNCOP,
    asOf: null,
  };
  for (const r of stored) {
    if (r.pair === "USDCOP") {
      rates.USDCOP = r.rate;
      rates.asOf = r.asOf;
    }
    if (r.pair === "MXNCOP") rates.MXNCOP = r.rate;
    if (r.pair === "USDMXN") rates.USDMXN = r.rate;
  }
  return rates;
}

function rankCategories(
  map: Map<string, number>,
  direction: EntryDirection,
  total: number,
): CashflowCategory[] {
  return [...map.entries()]
    .map(([category, amountUsdCents]) => ({
      category,
      label: categoryLabel(category),
      direction,
      amountUsdCents,
      share: total > 0 ? amountUsdCents / total : 0,
    }))
    .sort((a, b) => b.amountUsdCents - a.amountUsdCents);
}

/** Consolida todos los ledger_entry activos a USD (bancos + tarjetas + divisas). */
export async function loadCashflowSnapshot(): Promise<CashflowSnapshot> {
  const db = await getDb();
  const rates = await loadRates();
  const rows = await db.select<EntryRow[]>(
    `SELECT period_month, direction, amount_minor, currency, category
     FROM ledger_entry
     WHERE excluded = 0
     ORDER BY period_month ASC`,
  );

  const byMonth = new Map<
    string,
    {
      incomeUsdCents: number;
      expenseUsdCents: number;
      entryCount: number;
      incomeByCurrency: CashflowByCurrency;
      expenseByCurrency: CashflowByCurrency;
    }
  >();
  const outCats = new Map<string, number>();
  const inCats = new Map<string, number>();
  const currenciesSeen = new Set<Currency>();
  let incomeUsdCents = 0;
  let expenseUsdCents = 0;

  for (const row of rows) {
    const usd = toUsdCents(row.amount_minor, row.currency, rates);
    currenciesSeen.add(row.currency);
    const bucket = byMonth.get(row.period_month) ?? {
      incomeUsdCents: 0,
      expenseUsdCents: 0,
      entryCount: 0,
      incomeByCurrency: emptyByCurrency(),
      expenseByCurrency: emptyByCurrency(),
    };
    bucket.entryCount += 1;
    if (row.direction === "in") {
      bucket.incomeUsdCents += usd;
      addByCurrency(bucket.incomeByCurrency, row.currency, usd);
      incomeUsdCents += usd;
      inCats.set(row.category, (inCats.get(row.category) ?? 0) + usd);
    } else {
      bucket.expenseUsdCents += usd;
      addByCurrency(bucket.expenseByCurrency, row.currency, usd);
      expenseUsdCents += usd;
      outCats.set(row.category, (outCats.get(row.category) ?? 0) + usd);
    }
    byMonth.set(row.period_month, bucket);
  }

  const months: CashflowMonth[] = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodMonth, m]) => ({
      periodMonth,
      incomeUsdCents: m.incomeUsdCents,
      expenseUsdCents: m.expenseUsdCents,
      netUsdCents: m.incomeUsdCents - m.expenseUsdCents,
      entryCount: m.entryCount,
      incomeByCurrency: m.incomeByCurrency,
      expenseByCurrency: m.expenseByCurrency,
    }));

  return {
    base: "USD",
    rates,
    months,
    expenseCategories: rankCategories(outCats, "out", expenseUsdCents).slice(
      0,
      8,
    ),
    incomeCategories: rankCategories(inCats, "in", incomeUsdCents).slice(0, 5),
    totals: {
      incomeUsdCents,
      expenseUsdCents,
      netUsdCents: incomeUsdCents - expenseUsdCents,
      entryCount: rows.length,
      monthCount: months.length,
    },
    currenciesPresent: CURRENCY_ORDER.filter((c) => currenciesSeen.has(c)),
  };
}
