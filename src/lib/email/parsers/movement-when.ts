/**
 * Fecha/hora del movimiento desde el cuerpo de la alerta o el Date del correo.
 * Bancolombia: "el 25/07/26 a las 10:52" → 2026-07-25T10:52:00
 * Sin hora en cuerpo: usa la hora de receivedAt si existe.
 */
export function extractMovementWhen(
  text: string,
  receivedAt: string,
): string {
  const dateInBody = text.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  let datePart: string | null = null;

  if (dateInBody) {
    const day = Number(dateInBody[1]);
    const month = Number(dateInBody[2]);
    let year = Number(dateInBody[3]);
    if (year < 100) year += 2000;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      datePart = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  if (!datePart) {
    datePart = receivedAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      datePart = new Date().toISOString().slice(0, 10);
    }
  }

  const timeInBody =
    text.match(/a\s+las\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/i) ??
    // Ontop: "25/07/26 10:52" o "Transaction date 25/07/26 10:52"
    text.match(
      /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/,
    );
  if (timeInBody) {
    const hh = String(Number(timeInBody[1])).padStart(2, "0");
    const mm = String(Number(timeInBody[2])).padStart(2, "0");
    const ss = String(Number(timeInBody[3] ?? "0")).padStart(2, "0");
    return `${datePart}T${hh}:${mm}:${ss}`;
  }

  const fromReceived = receivedAt.match(
    /T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/,
  );
  if (fromReceived) {
    return `${datePart}T${fromReceived[1]}:${fromReceived[2]}:${fromReceived[3] ?? "00"}`;
  }

  // ISO con espacio (SQLite-style) o solo hora embebida
  const spaceTime = receivedAt.match(
    /^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})(?::(\d{2}))?/,
  );
  if (spaceTime) {
    return `${datePart}T${spaceTime[1]}:${spaceTime[2]}:${spaceTime[3] ?? "00"}`;
  }

  return datePart;
}

const SHORT_DATE = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
});

/** Formato corto es-CO: "25 de jul. · 10:52" (hora solo si viene en el ISO). */
export function formatMovementWhen(iso: string): string {
  const datePart = iso.slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return iso;

  const dateLabel = SHORT_DATE.format(new Date(y, m - 1, d));

  const timeMatch = iso.match(/[T ](\d{2}):(\d{2})/);
  if (timeMatch) {
    return `${dateLabel} · ${timeMatch[1]}:${timeMatch[2]}`;
  }

  // Cuerpo crudo guardado en raw_description (propuestas viejas sin hora en booked_at)
  return dateLabel;
}

/** Intenta sacar "a las HH:MM" de un texto libre (raw_description). */
export function formatWhenFromRaw(
  bookedAt: string,
  rawDescription: string | null | undefined,
): string {
  const base = formatMovementWhen(bookedAt);
  if (/ · \d{2}:\d{2}$/.test(base)) return base;

  const timeInBody = rawDescription?.match(
    /a\s+las\s+(\d{1,2}):(\d{2})/i,
  );
  if (timeInBody) {
    const hh = String(Number(timeInBody[1])).padStart(2, "0");
    const mm = String(Number(timeInBody[2])).padStart(2, "0");
    const datePart = bookedAt.slice(0, 10);
    return formatMovementWhen(`${datePart}T${hh}:${mm}:00`);
  }

  return base;
}
