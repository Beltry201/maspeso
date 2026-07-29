import { getDb } from "../db";
import type { InstrumentKind } from "../types";

export type LinkedInstrument = {
  instrumentId: string;
  institution: string;
  kind: InstrumentKind;
  label: string;
};

function normalizeInst(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim();
}

export async function listLinkedInstruments(
  mailboxId: string,
): Promise<LinkedInstrument[]> {
  const db = await getDb();
  const rows = await db.select<
    {
      instrument_id: string;
      institution: string;
      kind: InstrumentKind;
      label: string;
    }[]
  >(
    `SELECT i.id AS instrument_id, ba.institution, i.kind, i.label
     FROM email_mailbox_instrument emi
     JOIN instrument i ON i.id = emi.instrument_id
     JOIN bank_account ba ON ba.id = i.bank_account_id
     WHERE emi.mailbox_id = $1 AND i.archived_at IS NULL
     ORDER BY ba.institution, i.kind`,
    [mailboxId],
  );
  return rows.map((r) => ({
    instrumentId: r.instrument_id,
    institution: r.institution,
    kind: r.kind,
    label: r.label,
  }));
}

function pickOne(
  matches: LinkedInstrument[],
  kindPreference?: InstrumentKind,
): string | null {
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0]!.instrumentId;
  if (kindPreference) {
    const pref = matches.find((m) => m.kind === kindPreference);
    if (pref) return pref.instrumentId;
  }
  return matches[0]!.instrumentId;
}

/** Elige instrumento entre los vinculados según banco detectado en el correo. */
export async function resolveInstrumentForAlert(
  mailboxId: string,
  ctx: {
    from: string;
    subject: string;
    bodyText: string;
    parserKey?: string | null;
  },
): Promise<string | null> {
  const linked = await listLinkedInstruments(mailboxId);
  if (linked.length === 0) return null;
  if (linked.length === 1) return linked[0]!.instrumentId;

  const hay = normalizeInst(
    `${ctx.from} ${ctx.subject} ${ctx.bodyText} ${ctx.parserKey ?? ""}`,
  );
  const parser = ctx.parserKey?.toLowerCase() ?? "";

  if (parser.startsWith("nequi") || hay.includes("nequi")) {
    return pickOne(
      linked.filter((l) => normalizeInst(l.institution).includes("nequi")),
      "wallet",
    );
  }

  if (parser.startsWith("bancolombia") || hay.includes("bancolombia")) {
    const matches = linked.filter((l) =>
      normalizeInst(l.institution).includes("bancolombia"),
    );
    if (parser.includes("purchase") || hay.includes("compra")) {
      return pickOne(matches, "credit");
    }
    return pickOne(matches, "debit");
  }

  if (
    parser.startsWith("ontop") ||
    hay.includes("getontop") ||
    hay.includes("ontop")
  ) {
    return pickOne(
      linked.filter((l) => {
        const inst = normalizeInst(l.institution);
        return inst.includes("ontop") || inst.includes("on top");
      }),
      "debit",
    );
  }

  if (parser.includes("daviplata") || hay.includes("daviplata")) {
    return pickOne(
      linked.filter((l) => normalizeInst(l.institution).includes("daviplata")),
      "wallet",
    );
  }

  if (hay.includes("davivienda")) {
    return pickOne(
      linked.filter((l) => normalizeInst(l.institution).includes("davivienda")),
    );
  }

  for (const li of linked) {
    const inst = normalizeInst(li.institution);
    if (inst.length >= 4 && hay.includes(inst)) {
      return li.instrumentId;
    }
  }

  return null;
}
