/**
 * Percepción del entorno: tiempo presente, aritmética determinista,
 * internet bajo demanda y tasas de cambio oficiales.
 * El LLM nunca calcula por su cuenta: estas tools son la fuente.
 */
import { evaluate } from "mathjs";
import { listExchangeRates, upsertExchangeRate } from "../ledger";
import { getConnectionSecrets, isConnectionConfigured } from "./connections";
import { agentFetch } from "./http";

const TIMEZONE = "America/Bogota";

// --- Tiempo presente ---

export function todayIso(): string {
  // en-CA → YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(
    new Date(),
  );
}

export function nowDescription(): string {
  const now = new Date();
  const fecha = new Intl.DateTimeFormat("es-CO", {
    timeZone: TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  const hora = new Intl.DateTimeFormat("es-CO", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return `${fecha}, ${hora} (${TIMEZONE}) — ISO ${todayIso()}`;
}

// --- Cuentas de fechas ---

function parseIsoDate(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const [y, m, d] = raw.trim().split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function dateMath(args: {
  op: string;
  from?: string;
  to?: string;
  date?: string;
  amount?: number;
  unit?: string;
}): Record<string, unknown> {
  switch (args.op) {
    case "today": {
      return { today: todayIso(), description: nowDescription() };
    }
    case "diff": {
      const from = parseIsoDate(args.from ?? todayIso());
      const to = args.to ? parseIsoDate(args.to) : null;
      if (!from || !to) {
        throw new Error("diff necesita from/to en formato YYYY-MM-DD");
      }
      const days = Math.round(
        (to.getTime() - from.getTime()) / 86_400_000,
      );
      const calendarMonths =
        (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
        (to.getUTCMonth() - from.getUTCMonth());
      return {
        from: formatUtc(from),
        to: formatUtc(to),
        days,
        weeks: Math.round((days / 7) * 10) / 10,
        months: Math.round((days / 30.44) * 10) / 10,
        calendarMonths,
      };
    }
    case "add": {
      const base = parseIsoDate(args.date ?? todayIso());
      const amount = args.amount;
      if (!base || typeof amount !== "number") {
        throw new Error("add necesita date (YYYY-MM-DD) y amount numérico");
      }
      const result = new Date(base.getTime());
      switch (args.unit) {
        case "days":
          result.setUTCDate(result.getUTCDate() + amount);
          break;
        case "weeks":
          result.setUTCDate(result.getUTCDate() + amount * 7);
          break;
        case "months":
          result.setUTCMonth(result.getUTCMonth() + amount);
          break;
        case "years":
          result.setUTCFullYear(result.getUTCFullYear() + amount);
          break;
        default:
          throw new Error("unit debe ser days | weeks | months | years");
      }
      return { date: formatUtc(result) };
    }
    case "end_of_month": {
      const base = parseIsoDate(args.date ?? todayIso());
      if (!base) throw new Error("date inválida (YYYY-MM-DD)");
      const eom = new Date(
        Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0),
      );
      return { date: formatUtc(eom) };
    }
    default:
      throw new Error("op debe ser today | diff | add | end_of_month");
  }
}

// --- Aritmética determinista (mathjs) ---

export function calculate(expression: string): {
  expression: string;
  result: string;
} {
  const result: unknown = evaluate(expression);
  if (typeof result === "function" || result === undefined) {
    throw new Error("Expresión inválida");
  }
  return { expression, result: String(result) };
}

// --- Tasas de cambio oficiales ---

type TrmRow = {
  valor: string;
  vigenciadesde: string;
};

type ErApiResponse = {
  result: string;
  rates?: Record<string, number>;
  time_last_update_utc?: string;
};

const TRM_URL =
  "https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde%20DESC";
const ER_API_URL = "https://open.er-api.com/v6/latest/USD";
const TRM_SOURCE = "TRM Superfinanciera (datos.gov.co)";
const REF_SOURCE = "referencia open.er-api.com";

export type LiveRate = {
  pair: "USDCOP" | "MXNCOP" | "USDMXN";
  rate: number;
  asOf: string;
  source: string;
};

export async function fetchLiveRates(): Promise<LiveRate[]> {
  const [trmRes, erRes] = await Promise.allSettled([
    agentFetch(TRM_URL, { method: "GET" }),
    agentFetch(ER_API_URL, { method: "GET" }),
  ]);

  const rates: LiveRate[] = [];

  let trm: number | null = null;
  if (trmRes.status === "fulfilled" && trmRes.value.ok) {
    const rows = (await trmRes.value.json()) as TrmRow[];
    const row = rows[0];
    const valor = row ? Number(row.valor) : NaN;
    if (Number.isFinite(valor) && valor > 0) {
      trm = valor;
      rates.push({
        pair: "USDCOP",
        rate: valor,
        asOf: row.vigenciadesde.slice(0, 10),
        source: TRM_SOURCE,
      });
    }
  }

  if (erRes.status === "fulfilled" && erRes.value.ok) {
    const data = (await erRes.value.json()) as ErApiResponse;
    const usdMxn = data.rates?.MXN;
    const asOf = data.time_last_update_utc
      ? new Date(data.time_last_update_utc).toISOString().slice(0, 10)
      : todayIso();
    if (data.result === "success" && usdMxn && usdMxn > 0) {
      rates.push({
        pair: "USDMXN",
        rate: usdMxn,
        asOf,
        source: REF_SOURCE,
      });
      if (trm != null) {
        rates.push({
          pair: "MXNCOP",
          rate: Math.round((trm / usdMxn) * 100) / 100,
          asOf,
          source: `cruce TRM ÷ ${REF_SOURCE}`,
        });
      }
    }
  }

  if (rates.length === 0) {
    throw new Error(
      "No pude consultar tasas en vivo (datos.gov.co / er-api). Revisa la conexión a internet.",
    );
  }

  for (const r of rates) {
    await upsertExchangeRate(r);
  }
  return rates;
}

export async function getRatesWithCache(): Promise<{
  rates: LiveRate[];
  live: boolean;
}> {
  try {
    return { rates: await fetchLiveRates(), live: true };
  } catch (err) {
    const stored = await listExchangeRates();
    if (stored.length === 0) throw err;
    return {
      rates: stored.map((r) => ({
        pair: r.pair,
        rate: r.rate,
        asOf: r.asOf,
        source: `${r.source} (guardada, sin internet)`,
      })),
      live: false,
    };
  }
}

// --- Internet: búsqueda y lectura ---

type TavilyResponse = {
  answer?: string;
  results?: Array<{ title: string; url: string; content: string }>;
};

export async function webSearch(query: string): Promise<{
  answer: string | null;
  results: Array<{ title: string; url: string; snippet: string }>;
}> {
  if (!isConnectionConfigured("tavily")) {
    throw new Error(
      "Búsqueda web sin configurar. Pide al usuario conectar Tavily en Conexiones → Integraciones (key gratis en tavily.com).",
    );
  }
  const { apiKey } = getConnectionSecrets("tavily");
  const res = await agentFetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: 5,
      include_answer: true,
    }),
  });
  if (!res.ok) {
    throw new Error(`Búsqueda falló (HTTP ${res.status})`);
  }
  const data = (await res.json()) as TavilyResponse;
  return {
    answer: data.answer ?? null,
    results: (data.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content.slice(0, 300),
    })),
  };
}

const FETCH_MAX_CHARS = 6000;

export async function fetchUrl(url: string): Promise<{
  url: string;
  content: string;
  truncated: boolean;
}> {
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("URL inválida: debe empezar con http(s)://");
  }
  const res = await agentFetch(url, { method: "GET" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} al leer ${url}`);
  }
  const raw = await res.text();
  const text = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return {
    url,
    content: text.slice(0, FETCH_MAX_CHARS),
    truncated: text.length > FETCH_MAX_CHARS,
  };
}
