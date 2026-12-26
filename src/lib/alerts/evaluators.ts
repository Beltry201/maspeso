import { formatMoney } from "../money";
import type { Currency, Debt, Instrument, Subscription } from "../types";
import {
  bogotaDateIso,
  firesAtIso,
  isoWeekKey,
  mondayOfWeek,
  parseYmd,
  sundayOfWeek,
} from "./dates";
import { dueDayFromNextCharge } from "./materialize";
import { upsertActiveAlert } from "./store";
import type { UpsertAlertInput } from "./sync-plan";
import type { Alert, NotificationPrefs } from "./types";

const STALE_DAYS = 30;

function daysBetween(fromYmd: string, toYmd: string): number {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  const ms =
    Date.UTC(b.year, b.month - 1, b.day) -
    Date.UTC(a.year, a.month - 1, a.day);
  return Math.floor(ms / 86400000);
}

export async function upsertInterceptPendingAlert(input: {
  proposalId: string;
  label: string;
  amountMinor: number;
  currency: Currency;
  bankHint?: string;
}): Promise<Alert> {
  const money = formatMoney(input.amountMinor, input.currency);
  const who = input.bankHint ?? "Banco";
  const { alert } = await upsertActiveAlert({
    kind: "intercept_pending",
    priority: "high",
    title: `${who}: ${money}`,
    body: `${input.label} — ¿lo registro?`,
    dedupeKey: `intercept_pending:${input.proposalId}`,
    firesAt: new Date().toISOString(),
    payload: {
      route: "movimiento",
      proposalId: input.proposalId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      label: input.label,
      seed: null,
    },
  });
  return alert;
}

/** Saldos sin tocar hace más de un mes: una alerta por cuenta y semana. */
export function buildBalanceStaleAlerts(opts: {
  instruments: Instrument[];
  todayYmd?: string;
}): UpsertAlertInput[] {
  const today = opts.todayYmd ?? bogotaDateIso();
  const week = isoWeekKey(today);
  const firesAt = new Date().toISOString();
  const alerts: UpsertAlertInput[] = [];
  for (const inst of opts.instruments) {
    if (inst.kind === "credit") continue;
    const updated = inst.balanceUpdatedAt?.slice(0, 10) ?? null;
    const stale =
      updated == null || daysBetween(updated, today) > STALE_DAYS;
    if (!stale) continue;
    if (inst.balanceMinor == null && updated == null) {
      // sin saldo nunca declarado: la Foto ya lo pide; no spamear OS
      continue;
    }
    alerts.push({
      kind: "balance_stale",
      priority: "low",
      title: `Saldo de ${inst.label}`,
      body:
        updated == null
          ? "Hace tiempo que no lo actualizas"
          : `Última vez hace más de un mes`,
      dedupeKey: `balance_stale:${inst.id}:${week}`,
      firesAt,
      keepFiresAt: true,
      payload: {
        route: "liquidez",
        instrumentId: inst.id,
        label: inst.label,
        seed: `Actualiza el saldo de ${inst.label}`,
      },
    });
  }
  return alerts;
}

export async function evaluateBalanceConfirm(opts: {
  instrumentId: string;
  label: string;
  previousBalanceMinor: number | null;
  deltaMinor: number;
  currency: Currency;
  todayYmd?: string;
}): Promise<void> {
  if (opts.previousBalanceMinor == null) return;
  const today = opts.todayYmd ?? bogotaDateIso();
  const hypothesized = opts.previousBalanceMinor + opts.deltaMinor;
  const money = formatMoney(hypothesized, opts.currency);
  await upsertActiveAlert({
    kind: "balance_confirm",
    priority: "normal",
    title: `¿Saldo de ${opts.label}?`,
    body: `Con esos movimientos quedaría en ~${money}`,
    dedupeKey: `balance_confirm:${opts.instrumentId}:${today}`,
    firesAt: new Date().toISOString(),
    payload: {
      route: "liquidez",
      instrumentId: opts.instrumentId,
      label: opts.label,
      hypothesizedBalanceMinor: hypothesized,
      currency: opts.currency,
      seed: `Confirma si el saldo de ${opts.label} es ${money}`,
    },
  });
}

export function buildObligationDigest(opts: {
  debts: Debt[];
  subscriptions: Subscription[];
  prefs: NotificationPrefs;
  todayYmd?: string;
  /** Convert amounts to COP for total display — optional precomputed. */
  formatTotal: (debts: Debt[], subs: Subscription[], from: string, to: string) => {
    count: number;
    totalLabel: string;
  };
}): UpsertAlertInput[] {
  if (!opts.prefs.digestWeekly) return [];
  const today = opts.todayYmd ?? bogotaDateIso();
  const week = isoWeekKey(today);
  const mon = mondayOfWeek(today);
  const sun = sundayOfWeek(today);
  const { count, totalLabel } = opts.formatTotal(
    opts.debts,
    opts.subscriptions,
    mon,
    sun,
  );
  if (count === 0) return [];

  // Fires Monday 09:00; if we're past Monday this week, fire now (catch-up in-app)
  const firesAt = firesAtIso(mon, "t0", opts.prefs.paymentHour);
  return [
    {
      kind: "obligation_digest",
      priority: "normal",
      title: `Esta semana: ${count} pago${count === 1 ? "" : "s"}`,
      body: totalLabel,
      dedupeKey: `obligation_digest:${week}`,
      firesAt,
      expiresAt: `${sun}T23:59:59-05:00`,
      payload: {
        route: "obligaciones",
        seed: "Muéstrame los pagos de esta semana",
      },
    },
  ];
}

export function subscriptionDueDay(sub: Subscription): number | null {
  const fromNext = dueDayFromNextCharge(sub.nextCharge);
  if (fromNext != null) return fromNext;
  // Sin nextCharge: no inventamos día — skip agenda
  return null;
}
