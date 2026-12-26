import { jsonCompletion } from "../agent/json-completion";
import { nowDescription } from "../agent/environment";
import { todayIso } from "../today";
import { listActiveSubscriptions } from "../ledger";
import { newId } from "../ids";
import type {
  Currency,
  EntryDirection,
  ImportBrief,
  ProposedEntry,
} from "../types";
import { ENTRY_CATEGORIES, isIncomeCategory } from "./categories";
import { catalogHintForPrompt, matchMerchant } from "./merchants";
import type { ParsedSource } from "./parse-file";

type LlmEntry = {
  bookedAt?: string;
  direction?: string;
  amountMinor?: number;
  currency?: string;
  category?: string;
  label?: string;
  rawDescription?: string;
  isSubscription?: boolean;
};

type LlmBrief = {
  periodMonth?: string;
  currency?: string;
  bankHint?: string | null;
  headline?: string;
  bullets?: string[];
  entries?: LlmEntry[];
  warnings?: string[];
};

function buildSystemPrompt(accountCurrency: Currency): string {
  const unitHint =
    accountCurrency === "COP"
      ? "amountMinor en pesos enteros (2500000 = $2.500.000 COP)."
      : `amountMinor en centavos de ${accountCurrency} (24900 = $249.00 ${accountCurrency}).`;
  return `Eres el extractor de extractos bancarios de Maspeso.
Hoy es ${nowDescription()}.
La cuenta bancaria de este extracto está en ${accountCurrency}. TODOS los movimientos y el brief usan currency="${accountCurrency}". No inventes otra divisa.
Devuelves SOLO JSON con esta forma:
{
  "periodMonth": "YYYY-MM",
  "currency": "${accountCurrency}",
  "bankHint": "Bancolombia|BBVA|Nequi|..."|null,
  "headline": "frase corta del mes (1 línea)",
  "bullets": ["insight 1", "insight 2", "insight 3"],
  "entries": [{
    "bookedAt": "YYYY-MM-DD",
    "direction": "in"|"out",
    "amountMinor": number,
    "currency": "${accountCurrency}",
    "category": una de [${ENTRY_CATEGORIES.join(", ")}],
    "label": "nombre limpio del comercio/concepto",
    "rawDescription": "texto original",
    "isSubscription": boolean
  }],
  "warnings": ["si algo es ambiguo"]
}
Reglas:
- ${unitHint}
- Formatos locales: COP usa punto de miles (2.500.000); MXN/USD suelen usar coma de miles y punto decimal (1,812.38 → 181238 centavos).
- Ignora saldos, encabezados, totales y filas sin monto.
- direction=in ingresos; out egresos. Signos negativos en extracto = out.
- Marca isSubscription=true en cobros recurrentes de streaming, apps, gym, telco.
- periodMonth = mes predominante del extracto; si no hay fechas, usa el mes actual.
- Máximo 120 movimientos; prioriza los más recientes si hay demasiados.
- Español claro en headline/bullets. Sin jerga.`;
}

function coerceCurrency(raw: unknown): Currency {
  if (raw === "USD" || raw === "MXN" || raw === "COP") return raw;
  return "COP";
}

function coerceDirection(
  raw: unknown,
  category: string,
): EntryDirection {
  if (raw === "in" || raw === "out") return raw;
  return isIncomeCategory(category as never) ? "in" : "out";
}

function coerceCategory(raw: unknown, direction: EntryDirection): string {
  if (
    typeof raw === "string" &&
    (ENTRY_CATEGORIES as readonly string[]).includes(raw)
  ) {
    return raw;
  }
  return direction === "in" ? "other_income" : "other";
}

function coerceAmount(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.abs(Math.round(raw));
  }
  if (typeof raw === "string") {
    const n = Number(raw.replace(/[^\d.-]/g, "").replace(",", "."));
    if (Number.isFinite(n)) return Math.abs(Math.round(n));
  }
  return null;
}

function coerceDate(raw: unknown, fallbackMonth: string): string {
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (typeof raw === "string") {
    // dd/mm/yyyy
    const m = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (m) {
      const d = m[1]!.padStart(2, "0");
      const mo = m[2]!.padStart(2, "0");
      return `${m[3]}-${mo}-${d}`;
    }
  }
  return `${fallbackMonth}-01`;
}

function currentMonth(): string {
  return todayIso().slice(0, 7);
}

export async function analyzeImportSource(
  source: ParsedSource,
  opts?: { accountCurrency?: Currency },
): Promise<ImportBrief> {
  // La divisa de la cuenta es la fuente de verdad del extracto (no la del LLM).
  const accountCurrency = opts?.accountCurrency
    ? coerceCurrency(opts.accountCurrency)
    : null;

  let userText = "";
  let images: Array<{ mime: string; base64: string }> | undefined;

  if (source.kind === "csv" || source.kind === "xlsx") {
    userText = `Archivo: ${source.fileName} (${source.rowCount} filas). Extrae movimientos de esta tabla (TSV):\n\n${source.tableText}`;
  } else if (source.kind === "image") {
    userText =
      `Imagen de extracto/pantallazo/factura: ${source.fileName}. Lee todos los movimientos visibles y estructura el JSON.`;
    images = [{ mime: source.mime, base64: source.base64 }];
  } else if (source.kind === "pdf") {
    if (source.pageImages.length > 0) {
      userText = `PDF escaneado de extracto: ${source.fileName} (${source.pageCount} páginas, van ${source.pageImages.length} como imagen). Lee todos los movimientos visibles y estructura el JSON.`;
      images = source.pageImages;
    } else {
      userText = `Extracto en PDF: ${source.fileName} (${source.pageCount} páginas). Texto extraído línea a línea:\n\n${source.textPreview}`;
    }
  } else if (source.kind === "other") {
    userText = `Archivo: ${source.fileName}. Contenido:\n\n${source.textPreview}`;
  }

  userText += `\n\nCatálogo de merchants conocidos (usa label limpio si coincide): ${catalogHintForPrompt()}`;
  if (accountCurrency) {
    userText += `\n\nIMPORTANTE: esta cuenta es ${accountCurrency}. currency de brief y de cada entry = "${accountCurrency}".`;
  }

  const raw = (await jsonCompletion({
    system: buildSystemPrompt(accountCurrency ?? "COP"),
    userText,
    images,
  })) as LlmBrief;

  const periodMonth =
    typeof raw.periodMonth === "string" && /^\d{4}-\d{2}$/.test(raw.periodMonth)
      ? raw.periodMonth
      : currentMonth();
  // Cuenta > LLM > COP. El usuario ya eligió la divisa al crear la cuenta.
  const currency = accountCurrency ?? coerceCurrency(raw.currency);

  const existingSubs = await listActiveSubscriptions();
  const existingLabels = new Set(
    existingSubs.map((s) => s.label.toLowerCase()),
  );

  const entries: ProposedEntry[] = [];
  for (const e of raw.entries ?? []) {
    const amountMinor = coerceAmount(e.amountMinor);
    if (amountMinor == null || amountMinor <= 0) continue;
    const rawDescription =
      (typeof e.rawDescription === "string" && e.rawDescription) ||
      (typeof e.label === "string" && e.label) ||
      "";
    const merchant = matchMerchant(rawDescription) ??
      (typeof e.label === "string" ? matchMerchant(e.label) : null);

    let direction = coerceDirection(e.direction, String(e.category ?? ""));
    let category = coerceCategory(e.category, direction);
    if (merchant) {
      category = merchant.category;
      if (merchant.kind === "subscription" || e.isSubscription) {
        direction = "out";
        category = "subscriptions";
      }
    }

    const label =
      merchant?.label ||
      (typeof e.label === "string" && e.label.trim()) ||
      rawDescription.slice(0, 60) ||
      "Movimiento";

    const isSubscription =
      Boolean(e.isSubscription) ||
      merchant?.kind === "subscription" ||
      category === "subscriptions";

    entries.push({
      localId: newId(),
      bookedAt: coerceDate(e.bookedAt, periodMonth),
      direction,
      amountMinor,
      // Misma divisa que la cuenta; no mezclar COP/MXN/USD en un extracto.
      currency,
      category,
      label,
      rawDescription,
      merchantKey: merchant?.key ?? null,
      isSubscription,
      excluded: false,
    });
  }

  // Dedup burdo: misma fecha + monto + label
  const seen = new Set<string>();
  const deduped = entries.filter((e) => {
    const key = `${e.bookedAt}|${e.direction}|${e.amountMinor}|${e.label.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const incomeTotalMinor = deduped
    .filter((e) => e.direction === "in")
    .reduce((s, e) => s + e.amountMinor, 0);
  const expenseTotalMinor = deduped
    .filter((e) => e.direction === "out")
    .reduce((s, e) => s + e.amountMinor, 0);

  const catMap = new Map<string, { amountMinor: number; direction: EntryDirection }>();
  for (const e of deduped) {
    const key = `${e.direction}:${e.category}`;
    const cur = catMap.get(key) ?? {
      amountMinor: 0,
      direction: e.direction,
    };
    cur.amountMinor += e.amountMinor;
    catMap.set(key, cur);
  }
  const byCategory = [...catMap.entries()]
    .map(([k, v]) => ({
      category: k.split(":")[1]!,
      amountMinor: v.amountMinor,
      direction: v.direction,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const subMap = new Map<
    string,
    { label: string; amountMinor: number; merchantKey: string | null }
  >();
  for (const e of deduped.filter((x) => x.isSubscription && x.direction === "out")) {
    const key = e.merchantKey ?? e.label.toLowerCase();
    const prev = subMap.get(key);
    if (!prev || e.amountMinor > prev.amountMinor) {
      subMap.set(key, {
        label: e.label,
        amountMinor: e.amountMinor,
        merchantKey: e.merchantKey,
      });
    }
  }

  const subscriptionsDetected = [...subMap.values()].map((s) => ({
    ...s,
    alreadyTracked: existingLabels.has(s.label.toLowerCase()),
  }));

  const bullets =
    Array.isArray(raw.bullets) && raw.bullets.length > 0
      ? raw.bullets.filter((b): b is string => typeof b === "string").slice(0, 5)
      : [
          `${deduped.filter((e) => e.direction === "in").length} ingresos · ${deduped.filter((e) => e.direction === "out").length} egresos`,
          subscriptionsDetected.length > 0
            ? `${subscriptionsDetected.length} posibles suscripciones detectadas`
            : "Sin suscripciones obvias en este extracto",
        ];

  const headline =
    typeof raw.headline === "string" && raw.headline.trim()
      ? raw.headline.trim()
      : `Extracto ${periodMonth}: entran vs salen`;

  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings.filter((w): w is string => typeof w === "string")
    : [];
  if (deduped.length === 0) {
    warnings.push(
      "No encontré movimientos claros. Prueba un Excel/CSV o una foto más nítida.",
    );
  }

  return {
    periodMonth,
    currency,
    bankHint: typeof raw.bankHint === "string" ? raw.bankHint : null,
    headline,
    bullets,
    incomeTotalMinor,
    expenseTotalMinor,
    byCategory,
    subscriptionsDetected,
    entries: deduped,
    warnings,
  };
}

export function recomputeBriefTotals(brief: ImportBrief): ImportBrief {
  const active = brief.entries.filter((e) => !e.excluded);
  const incomeTotalMinor = active
    .filter((e) => e.direction === "in")
    .reduce((s, e) => s + e.amountMinor, 0);
  const expenseTotalMinor = active
    .filter((e) => e.direction === "out")
    .reduce((s, e) => s + e.amountMinor, 0);

  const catMap = new Map<string, { amountMinor: number; direction: EntryDirection }>();
  for (const e of active) {
    const key = `${e.direction}:${e.category}`;
    const cur = catMap.get(key) ?? {
      amountMinor: 0,
      direction: e.direction,
    };
    cur.amountMinor += e.amountMinor;
    catMap.set(key, cur);
  }

  return {
    ...brief,
    incomeTotalMinor,
    expenseTotalMinor,
    byCategory: [...catMap.entries()]
      .map(([k, v]) => ({
        category: k.split(":")[1]!,
        amountMinor: v.amountMinor,
        direction: v.direction,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor),
  };
}
