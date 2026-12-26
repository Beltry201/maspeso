/**
 * Briefing proactivo de la Foto: el agente lee el ledger y devuelve
 * alertas / oportunidades / acciones + orden de ataque de deudas.
 * LLM al abrir/refrescar, con cache local invalidable por epoch del ledger.
 */
import { loadCashflowSnapshot, type CashflowSnapshot } from "../cashflow";
import { getDb } from "../db";
import { loadLedgerSnapshot } from "../ledger";
import { formatMoney } from "../money";
import { computeMoneyPicture } from "../money-picture";
import type { Debt, MoneyPicture } from "../types";
import { nowDescription } from "./environment";
import { jsonCompletion } from "./json-completion";

export type FotoBriefingItemKind = "alert" | "opportunity" | "action";

export type FotoBriefingItem = {
  kind: FotoBriefingItemKind;
  title: string;
  detail: string;
  /** Prompt para continuar en el chat del agente; null = sin follow-up. */
  seed: string | null;
};

export type FotoBriefingDebtOrder = {
  id: string;
  label: string;
  why: string;
};

export type FotoBriefing = {
  headline: string;
  items: FotoBriefingItem[];
  /** Deudas pendientes en orden de ataque (ids del ledger). */
  debtOrder: FotoBriefingDebtOrder[];
  generatedAt: string;
  ledgerEpoch: string;
  source: "llm" | "local";
};

const TTL_MS = 12 * 60 * 60 * 1000;

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

type Snapshot = Awaited<ReturnType<typeof loadLedgerSnapshot>>;

/** Cambia cuando cambia cualquier dato que afecte el briefing. */
function ledgerEpoch(snap: Snapshot, cashflow: CashflowSnapshot): string {
  return hashString(
    JSON.stringify({
      incomes: snap.incomes.map((i) => [i.id, i.amountMinor, i.frequency, i.certainty]),
      debts: snap.debts.map((d) => [
        d.id,
        d.balanceMinor,
        d.minPaymentMinor,
        d.dueDay,
        d.satisfiedMonth,
        d.interestNote,
      ]),
      subs: snap.subscriptions.map((s) => [
        s.id,
        s.amountMinor,
        s.cycle,
        s.satisfiedMonth,
      ]),
      goals: snap.goals.map((g) => [
        g.id,
        g.targetAmountMinor,
        g.savedMinor,
        g.planMonthlyMinor,
        g.deadline,
        g.status,
      ]),
      accounts: snap.accounts.map((a) =>
        a.instruments.map((i) => [i.id, i.balanceMinor]),
      ),
      cash: [snap.profile.cashOnHandMinor, snap.profile.cashOnHandCurrency],
      cf: [cashflow.totals.entryCount, cashflow.totals.netUsdCents],
    }),
  );
}

export async function loadCachedBriefing(): Promise<FotoBriefing | null> {
  const db = await getDb();
  const rows = await db.select<{ payload_json: string }[]>(
    "SELECT payload_json FROM foto_briefing WHERE id = 1",
  );
  const raw = rows[0]?.payload_json;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as FotoBriefing;
  } catch {
    return null;
  }
}

async function saveBriefing(briefing: FotoBriefing): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO foto_briefing (id, payload_json, ledger_epoch)
     VALUES (1, $1, $2)
     ON CONFLICT(id) DO UPDATE SET
       payload_json = excluded.payload_json,
       ledger_epoch = excluded.ledger_epoch,
       created_at = datetime('now')`,
    [JSON.stringify(briefing), briefing.ledgerEpoch],
  );
}

const BRIEFING_SYSTEM = `Eres el agente maestro de Maspeso: asesor personal de finanzas para jóvenes en Colombia (18–32).

Norte: maximizar el patrimonio neto del usuario y acercarlo a ser millonario. Sé súper crítico con las decisiones de plata — plata ociosa, mínimos en deuda cara, suscripciones que no mueven la aguja, metas sin plan, lifestyle creep — pero nunca con la persona. Cero culpa, cero miedo, cero sermón; dureza con números.

Vas a escribir el BRIEFING de la pantalla principal a partir del estado real del usuario (JSON adjunto). Reglas:
- Español colombiano neutro, cero jerga financiera sin traducir.
- SOLO usa cifras que estén en los datos o sumas/porcentajes simples de esas cifras. Nunca inventes saldos ni movimientos.
- headline: UNA frase dura y clara sobre lo que más importa hoy (máx ~120 caracteres).
- items: 3 a 5, cada uno accionable. kind: "alert" (riesgo/costo activo), "opportunity" (plata que puede trabajar mejor), "action" (dato faltante o paso concreto). Incluye AL MENOS un corte o reasignación concreta con su número.
- Cada item: title corto (máx ~50 chars), detail 1–2 frases con el número clave, seed = instrucción en español para continuar esa conversación en el chat del agente (o null).
- debtOrder: TODAS las deudas pendientes ordenadas por ataque (primero la que más cuesta: tasa alta / interestNote caro; si no hay tasa, la más urgente por fecha). why = una línea simple del porqué.
- Si faltan datos clave (saldos de cuentas, tasas de deudas), uno de los items debe pedir el que más mueve el número.
- Si foto.libreIncompleto es true, NO celebres el libre como holgura: di que falta cuota y pide la de la deuda listada.

Responde SOLO con JSON válido:
{"headline": string, "items": [{"kind": "alert"|"opportunity"|"action", "title": string, "detail": string, "seed": string|null}], "debtOrder": [{"id": string, "label": string, "why": string}]}`;

function briefingUserText(
  picture: MoneyPicture,
  snap: Snapshot,
  cashflow: CashflowSnapshot,
): string {
  const base = picture.baseCurrency;
  const fm = (n: number) => formatMoney(n, base);
  const data = {
    hoy: nowDescription(),
    foto: {
      libreEsteMes:
        picture.freeThisMonthCop == null ? null : fm(picture.freeThisMonthCop),
      libreIncompleto: picture.freeIncomplete,
      deudasSinCuota: picture.debtsMissingMinPayment,
      ingresoMes: fm(picture.incomeMonthCop),
      obligacionesMes: fm(picture.obligationsMonthCop),
      runwayMeses: picture.runwayMonths,
      liquidezTotalCop:
        picture.liquidity.totalCopMinor == null
          ? null
          : fm(picture.liquidity.totalCopMinor),
      cuentas: picture.liquidity.accounts.map((a) => ({
        nombre: `${a.institution} · ${a.label}`,
        moneda: a.currency,
        saldo:
          a.balanceMinor == null
            ? "sin declarar"
            : formatMoney(a.balanceMinor, a.currency),
        saldoActualizadoEl: a.balanceUpdatedAt,
      })),
      efectivoFueraDeBanco:
        picture.liquidity.cashExtraMinor == null
          ? null
          : formatMoney(
              picture.liquidity.cashExtraMinor,
              picture.liquidity.cashExtraCurrency ?? "COP",
            ),
    },
    deudas: snap.debts.map((d) => ({
      id: d.id,
      label: d.label,
      tipo: d.kind,
      saldo: formatMoney(d.balanceMinor, d.currency),
      cuotaMinima:
        d.minPaymentMinor == null
          ? null
          : formatMoney(d.minPaymentMinor, d.currency),
      notaInteres: d.interestNote,
      diaVence: d.dueDay,
      pagadaEsteMes: !isPendingDebt(d),
    })),
    suscripcionesFijos: snap.subscriptions.map((s) => ({
      label: s.label,
      monto: formatMoney(s.amountMinor, s.currency),
      ciclo: s.cycle,
    })),
    metas: snap.goals
      .filter((g) => g.status === "active")
      .map((g) => ({
        titulo: g.title,
        target: formatMoney(g.targetAmountMinor, g.currency),
        ahorrado: formatMoney(g.savedMinor, g.currency),
        planMensual:
          g.planMonthlyMinor == null
            ? null
            : formatMoney(g.planMonthlyMinor, g.currency),
        deadline: g.deadline,
      })),
    extractos:
      cashflow.months.length === 0
        ? null
        : {
            nota: "historial real consolidado en USD",
            ultimosMeses: cashflow.months.slice(-6).map((m) => ({
              mes: m.periodMonth,
              neto: formatMoney(m.netUsdCents, "USD"),
            })),
            topEgresos: cashflow.expenseCategories.slice(0, 5).map((c) => ({
              categoria: c.label,
              monto: formatMoney(c.amountUsdCents, "USD"),
              pct: Math.round(c.share * 100),
            })),
          },
  };
  return JSON.stringify(data);
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function isPendingDebt(d: Debt): boolean {
  return d.satisfiedMonth !== currentMonth();
}

const ITEM_KINDS = new Set<FotoBriefingItemKind>([
  "alert",
  "opportunity",
  "action",
]);

/** Valida y recorta la salida del LLM; lanza si el shape no sirve. */
function parseBriefingJson(
  raw: unknown,
  debts: Debt[],
): Pick<FotoBriefing, "headline" | "items" | "debtOrder"> {
  const obj = raw as Record<string, unknown>;
  const headline = typeof obj.headline === "string" ? obj.headline.trim() : "";
  if (!headline) throw new Error("Briefing sin headline");

  const items: FotoBriefingItem[] = [];
  if (Array.isArray(obj.items)) {
    for (const it of obj.items) {
      if (!it || typeof it !== "object") continue;
      const rec = it as Record<string, unknown>;
      const kind = rec.kind as FotoBriefingItemKind;
      const title = typeof rec.title === "string" ? rec.title.trim() : "";
      const detail = typeof rec.detail === "string" ? rec.detail.trim() : "";
      if (!ITEM_KINDS.has(kind) || !title || !detail) continue;
      items.push({
        kind,
        title,
        detail,
        seed:
          typeof rec.seed === "string" && rec.seed.trim()
            ? rec.seed.trim()
            : null,
      });
    }
  }
  if (items.length === 0) throw new Error("Briefing sin items");

  const byId = new Map(debts.map((d) => [d.id, d]));
  const debtOrder: FotoBriefingDebtOrder[] = [];
  if (Array.isArray(obj.debtOrder)) {
    for (const it of obj.debtOrder) {
      if (!it || typeof it !== "object") continue;
      const rec = it as Record<string, unknown>;
      const id = typeof rec.id === "string" ? rec.id : "";
      // El modelo a veces manda el label como id — resolver a id real.
      const debt =
        byId.get(id) ??
        debts.find(
          (d) =>
            d.label.toLowerCase() ===
            (typeof rec.label === "string" ? rec.label : id).toLowerCase(),
        );
      if (!debt || debtOrder.some((o) => o.id === debt.id)) continue;
      debtOrder.push({
        id: debt.id,
        label: debt.label,
        why: typeof rec.why === "string" ? rec.why.trim() : "",
      });
    }
  }

  return { headline, items: items.slice(0, 5), debtOrder };
}

/** Fallback determinístico si no hay LLM: reglas locales, sin inventar nada. */
function buildLocalBriefing(
  picture: MoneyPicture,
  snap: Snapshot,
  epoch: string,
): FotoBriefing {
  const items: FotoBriefingItem[] = [];
  const free = picture.freeThisMonthCop;
  const base = picture.baseCurrency;

  let headline: string;
  if (!picture.hasAnyData) {
    headline = "Aún no hay foto: cuéntale al agente tu ingreso para empezar.";
  } else if (free != null && free < 0) {
    headline = `Este mes sales ${formatMoney(Math.abs(free), base)} por debajo: hay que cortar ya.`;
  } else if (picture.runwayMonths != null && picture.runwayMonths < 3) {
    headline = `Runway de ${picture.runwayMonths} meses: tu colchón está corto.`;
  } else if (free != null) {
    headline = `Tienes ${formatMoney(free, base)} libres: ponlos a trabajar, no los dejes quietos.`;
  } else {
    headline = "Falta tu ingreso base para saber cuánto queda libre.";
  }

  if (free != null && free < 0) {
    items.push({
      kind: "alert",
      title: "Obligaciones superan lo que entra",
      detail: `Salen ${formatMoney(picture.obligationsMonthCop, base)} y entran ${formatMoney(picture.incomeMonthCop, base)}. Hay que decidir qué se corta este mes.`,
      seed: "Este mes mis obligaciones superan mi ingreso. Dime qué cortar o renegociar primero, con números.",
    });
  }

  if (picture.liquidity.unknownBalances > 0) {
    items.push({
      kind: "action",
      title: "Cuentas sin saldo declarado",
      detail: `${picture.liquidity.unknownBalances} ${picture.liquidity.unknownBalances === 1 ? "cuenta no tiene" : "cuentas no tienen"} saldo declarado: el runway está incompleto.`,
      seed: "Quiero declarar los saldos de mis cuentas de banco. Usa listAccounts y pídeme uno por uno.",
    });
  } else if (picture.liquidity.totalCopMinor == null) {
    items.push({
      kind: "action",
      title: "No sé cuánta plata tienes a mano",
      detail: "Sin liquidez declarada no hay runway. Dile al agente cuánto tienes hoy.",
      seed: "edit_cash",
    });
  }

  const debtsNoRate = snap.debts.filter(
    (d) => isPendingDebt(d) && !d.interestNote,
  );
  if (debtsNoRate.length > 0) {
    items.push({
      kind: "action",
      title: "Deudas sin tasa conocida",
      detail: `No sé qué interés paga${debtsNoRate.length === 1 ? "" : "n"} ${debtsNoRate.map((d) => d.label).join(", ")}. Sin eso no hay orden de ataque serio.`,
      seed: `Ayúdame a registrar la tasa de interés de mis deudas (${debtsNoRate.map((d) => d.label).join(", ")}), una por una.`,
    });
  }

  const goalsNoPlan = snap.goals.filter(
    (g) => g.status === "active" && g.planMonthlyMinor == null,
  );
  if (goalsNoPlan.length > 0) {
    items.push({
      kind: "opportunity",
      title: "Metas sin plan mensual",
      detail: `${goalsNoPlan.map((g) => `"${g.title}"`).join(", ")} no tiene${goalsNoPlan.length === 1 ? "" : "n"} aporte definido: así no avanzan.`,
      seed: "Revisa mis metas activas sin plan mensual y proponme aportes que quepan en lo libre.",
    });
  }

  if (free != null && free > 0 && snap.subscriptions.length > 0) {
    const subsTotal = picture.pendingObligations
      .filter((o) => o.kind === "subscription")
      .reduce((s, o) => s + o.amountMinorCop, 0);
    if (subsTotal > 0) {
      items.push({
        kind: "opportunity",
        title: "Revisar suscripciones y fijos",
        detail: `Pagas ${formatMoney(subsTotal, base)}/mes en suscripciones y fijos. Vale preguntarse cuáles mueven la aguja.`,
        seed: "Revisa mis suscripciones y fijos: dime cuáles cortaría un asesor implacable y cuánto libera cada corte.",
      });
    }
  }

  if (items.length === 0) {
    items.push({
      kind: "action",
      title: "Pide un diagnóstico completo",
      detail: "El agente cruza tu foto con tus extractos y te dice qué mover primero.",
      seed: "diagnose",
    });
  }

  const pendingDebts = snap.debts.filter(isPendingDebt);
  const debtOrder: FotoBriefingDebtOrder[] = pendingDebts
    .slice()
    .sort(
      (a, b) => (a.dueDay ?? 99) - (b.dueDay ?? 99) || b.balanceMinor - a.balanceMinor,
    )
    .map((d) => ({
      id: d.id,
      label: d.label,
      why: d.dueDay != null ? `Vence el día ${d.dueDay}` : "Sin fecha: por monto",
    }));

  return {
    headline,
    items: items.slice(0, 5),
    debtOrder,
    generatedAt: new Date().toISOString(),
    ledgerEpoch: epoch,
    source: "local",
  };
}

/** Una sola generación por versión del ledger, aunque la pidan varias veces. */
const generating = new Map<string, Promise<FotoBriefing>>();

/**
 * Devuelve el briefing vigente: cache si el ledger no cambió y no venció el TTL;
 * si no, genera con LLM (y cachea) o cae al fallback local. `onStale` recibe el
 * anterior mientras llega el nuevo, para no dejar la Foto esperando al modelo.
 */
export async function ensureFotoBriefing(opts?: {
  force?: boolean;
  onStale?: (cached: FotoBriefing) => void;
}): Promise<FotoBriefing> {
  const [snap, cashflow] = await Promise.all([
    loadLedgerSnapshot(),
    loadCashflowSnapshot(),
  ]);
  const picture = computeMoneyPicture(snap);
  const epoch = ledgerEpoch(snap, cashflow);

  if (!opts?.force) {
    const cached = await loadCachedBriefing();
    if (
      cached &&
      cached.ledgerEpoch === epoch &&
      Date.now() - Date.parse(cached.generatedAt) < TTL_MS
    ) {
      return cached;
    }
    if (cached) opts?.onStale?.(cached);
  }

  if (!picture.hasAnyData) {
    return buildLocalBriefing(picture, snap, epoch);
  }

  let work = generating.get(epoch);
  if (!work) {
    work = generateBriefing(picture, snap, cashflow, epoch).finally(() =>
      generating.delete(epoch),
    );
    generating.set(epoch, work);
  }
  return work;
}

async function generateBriefing(
  picture: MoneyPicture,
  snap: Snapshot,
  cashflow: CashflowSnapshot,
  epoch: string,
): Promise<FotoBriefing> {
  try {
    const raw = await jsonCompletion({
      system: BRIEFING_SYSTEM,
      userText: briefingUserText(picture, snap, cashflow),
    });
    const parsed = parseBriefingJson(raw, snap.debts);
    const briefing: FotoBriefing = {
      ...parsed,
      generatedAt: new Date().toISOString(),
      ledgerEpoch: epoch,
      source: "llm",
    };
    await saveBriefing(briefing);
    return briefing;
  } catch {
    // Sin modelo conectado o respuesta inválida → reglas locales (no se cachea).
    return buildLocalBriefing(picture, snap, epoch);
  }
}
