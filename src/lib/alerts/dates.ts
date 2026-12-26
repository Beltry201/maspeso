/**
 * Fechas de agenda en America/Bogotá — puro, testeable.
 * No importa ledger/db.
 */

const TIMEZONE = "America/Bogota";

// Crear un formateador es lo caro; se arma una vez y se reutiliza.
const DATE_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE });
const PARTS_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export type PaymentOffset = "t3" | "t1" | "t0";

const OFFSET_DAYS: Record<PaymentOffset, number> = {
  t3: 3,
  t1: 1,
  t0: 0,
};

/** YYYY-MM-DD en zona Bogotá para un Instant. */
export function bogotaDateIso(now: Date = new Date()): string {
  return DATE_FORMAT.format(now);
}

/** Componentes de fecha/hora en Bogotá. */
export function bogotaParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = Object.fromEntries(
    PARTS_FORMAT.formatToParts(now).map((p) => [p.type, p.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === "24" ? "0" : parts.hour),
    minute: Number(parts.minute),
  };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** dueDay 1–31 → YYYY-MM-DD clampado al mes. */
export function dueDateInMonth(
  year: number,
  month: number,
  dueDay: number,
): string {
  const dim = daysInMonth(year, month);
  const day = Math.min(Math.max(1, dueDay), dim);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseYmd(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { year: y, month: m, day: d };
}

export function addDaysYmd(iso: string, delta: number): string {
  const { year, month, day } = parseYmd(iso);
  const utc = Date.UTC(year, month - 1, day + delta);
  const dt = new Date(utc);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function compareYmd(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Próximas fechas de vencimiento en horizonte (mes actual + siguiente).
 * Si dueDay ya pasó este mes y no está satisfied, igual puede quedar el mes
 * actual solo si today <= due (si pasó, solo el siguiente).
 */
export function upcomingDueDates(opts: {
  dueDay: number;
  todayYmd: string;
  satisfiedMonth: string | null;
  horizonMonths?: number;
}): string[] {
  const horizon = opts.horizonMonths ?? 2;
  const { year, month } = parseYmd(opts.todayYmd);
  const out: string[] = [];
  for (let i = 0; i < horizon; i += 1) {
    let y = year;
    let m = month + i;
    while (m > 12) {
      m -= 12;
      y += 1;
    }
    const period = `${y}-${String(m).padStart(2, "0")}`;
    if (opts.satisfiedMonth === period) continue;
    const due = dueDateInMonth(y, m, opts.dueDay);
    if (compareYmd(due, opts.todayYmd) < 0) continue;
    out.push(due);
  }
  return out;
}

/** fires_at ISO local-ish: YYYY-MM-DDTHH:00:00-05:00 (Bogotá fijo UTC-5 sin DST). */
export function firesAtIso(
  dueYmd: string,
  offset: PaymentOffset,
  hour: number,
): string {
  const fireYmd = addDaysYmd(dueYmd, -OFFSET_DAYS[offset]);
  const h = String(Math.min(23, Math.max(0, hour))).padStart(2, "0");
  return `${fireYmd}T${h}:00:00-05:00`;
}

export function paymentDedupeKey(
  entityType: string,
  entityId: string,
  dueYmd: string,
  offset: PaymentOffset,
): string {
  const period = dueYmd.slice(0, 7);
  return `payment_due:${entityType}:${entityId}:${period}:${offset}`;
}

/** ¿Estamos en quiet hours? start/end "HH:MM", wrap overnight. */
export function isInQuietHours(
  now: Date,
  quietStart: string,
  quietEnd: string,
): boolean {
  const { hour, minute } = bogotaParts(now);
  const mins = hour * 60 + minute;
  const [sh, sm] = quietStart.split(":").map(Number);
  const [eh, em] = quietEnd.split(":").map(Number);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return false;
  if (start < end) return mins >= start && mins < end;
  // overnight: 21:00–08:00
  return mins >= start || mins < end;
}

/** Monday of the ISO week containing todayYmd, as YYYY-MM-DD. */
export function mondayOfWeek(todayYmd: string): string {
  const { year, month, day } = parseYmd(todayYmd);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dow = utc.getUTCDay(); // 0=Sun
  const delta = dow === 0 ? -6 : 1 - dow;
  return addDaysYmd(todayYmd, delta);
}

export function sundayOfWeek(todayYmd: string): string {
  return addDaysYmd(mondayOfWeek(todayYmd), 6);
}

/** ISO week key YYYY-Www for digest dedupe. */
export function isoWeekKey(todayYmd: string): string {
  const mon = mondayOfWeek(todayYmd);
  const { year, month, day } = parseYmd(mon);
  const jan4 = Date.UTC(year, 0, 4);
  const monUtc = Date.UTC(year, month - 1, day);
  const week = Math.round((monUtc - jan4) / 604800000) + 1;
  // Recalc year if week spills — good enough for digest keys
  const y = year;
  return `${y}-W${String(Math.max(1, week)).padStart(2, "0")}`;
}

export function minutesNowBogota(now: Date = new Date()): number {
  const { hour, minute } = bogotaParts(now);
  return hour * 60 + minute;
}

export const PAYMENT_OFFSETS: PaymentOffset[] = ["t3", "t1", "t0"];
