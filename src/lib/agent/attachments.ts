/**
 * Adjuntos del chat (extractos, fotos, Excel/CSV) — reusa el parser del import.
 * El texto extraído se persiste en el meta del mensaje; las imágenes base64
 * solo viven en el turno actual (no se guardan en SQLite).
 */
import type { ParsedSource } from "../import/parse-file";

export type AttachmentKind = "csv" | "xlsx" | "pdf" | "image" | "other";

export type AgentAttachment = {
  id: string;
  fileName: string;
  kind: AttachmentKind;
  /** Texto extraído (tabla TSV o texto del PDF). */
  text?: string;
  /** Foto o páginas de PDF escaneado, para modelos con visión. */
  images?: Array<{ mime: string; base64: string }>;
};

/** Versión liviana que va al meta del mensaje (sin base64). */
export type StoredAttachment = {
  fileName: string;
  kind: AttachmentKind;
  text?: string;
};

/** Cap por adjunto cuando entra como historial de turnos pasados. */
const HISTORY_TEXT_CHARS = 6_000;

export function attachmentFromParsed(source: ParsedSource): AgentAttachment {
  const base = { id: crypto.randomUUID(), fileName: source.fileName };

  if (source.kind === "other") {
    return { ...base, kind: "other", text: source.textPreview };
  }

  if (source.kind === "image") {
    return {
      ...base,
      kind: "image",
      images: [{ mime: source.mime, base64: source.base64 }],
    };
  }

  if (source.kind === "pdf") {
    if (source.pageImages.length > 0) {
      return {
        ...base,
        kind: "pdf",
        text: `PDF escaneado (${source.pageCount} páginas, ${source.pageImages.length} adjuntas como imagen).`,
        images: source.pageImages,
      };
    }
    return {
      ...base,
      kind: "pdf",
      text: `PDF (${source.pageCount} páginas), texto línea a línea:\n${source.textPreview}`,
    };
  }

  return {
    ...base,
    kind: source.kind,
    text: `Tabla (${source.rowCount} filas, TSV):\n${source.tableText}`,
  };
}

export function toStoredAttachment(a: AgentAttachment): StoredAttachment {
  return { fileName: a.fileName, kind: a.kind, text: a.text };
}

/** Bloque de texto que representa los adjuntos dentro del contenido del mensaje. */
export function attachmentsAsText(
  attachments: Array<Pick<AgentAttachment, "fileName" | "kind" | "text">>,
  opts?: { forHistory?: boolean },
): string {
  let out = "";
  for (const a of attachments) {
    if (a.text) {
      const text = opts?.forHistory
        ? a.text.slice(0, HISTORY_TEXT_CHARS)
        : a.text;
      out += `\n\n[Adjunto: ${a.fileName}]\n${text}`;
    } else if (a.kind === "image") {
      out += opts?.forHistory
        ? `\n\n[El usuario adjuntó una imagen: ${a.fileName} — ya no está disponible en este turno]`
        : `\n\n[Adjunto imagen: ${a.fileName}]\nCuadro o pantallazo — confirma filas leídas con el usuario ANTES de proposeChange. Si parece Excel de presupuesto: BASE/Disponible negativos suelen ser ingreso/holgura (lógica Excel), no déficit.`;
    }
  }
  return out;
}
