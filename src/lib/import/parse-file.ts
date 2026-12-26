import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import type * as Xlsx from "xlsx";

// xlsx y pdf.js pesan más que el resto de la app: se cargan al leer un archivo.
async function loadPdfjs() {
  // Build legacy: la webview de Tauri (WebKit) no soporta las APIs de
  // ReadableStream que usa el build moderno de pdf.js.
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export type ParsedSource =
  | {
      kind: "csv" | "xlsx";
      fileName: string;
      /** Filas serializadas (máx ~200) para el LLM. */
      tableText: string;
      rowCount: number;
    }
  | {
      kind: "image";
      fileName: string;
      mime: string;
      base64: string;
    }
  | {
      kind: "pdf";
      fileName: string;
      /** Texto embebido extraído con pdfjs (vacío si es escaneado). */
      textPreview: string;
      pageCount: number;
      /** Páginas renderizadas a imagen cuando no hay texto embebido. */
      pageImages: Array<{ mime: string; base64: string }>;
    }
  | {
      kind: "other";
      fileName: string;
      textPreview: string;
    };

const MAX_ROWS = 200;
const MAX_TEXT_CHARS = 40_000;
/** Si el texto embebido es menor a esto, tratamos el PDF como escaneado. */
const PDF_MIN_TEXT_CHARS = 200;
const PDF_MAX_PAGE_IMAGES = 8;

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function sheetToText(
  XLSX: typeof Xlsx,
  wb: Xlsx.WorkBook,
): { text: string; rowCount: number } {
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { text: "", rowCount: 0 };
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  }) as unknown as Array<Array<string | number>>;

  const limited = rows.slice(0, MAX_ROWS);
  const lines = limited.map((row) =>
    row
      .map((cell) => String(cell ?? "").replace(/\t/g, " ").trim())
      .join("\t"),
  );
  let text = lines.join("\n");
  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS);
  }
  return { text, rowCount: rows.length };
}

function readAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export async function parseImportFile(file: File): Promise<ParsedSource> {
  const ext = extOf(file.name);
  const mime = file.type || "application/octet-stream";

  if (
    ext === "csv" ||
    ext === "tsv" ||
    mime === "text/csv" ||
    mime === "text/tab-separated-values"
  ) {
    const text = await readAsText(file);
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const limited = lines.slice(0, MAX_ROWS).join("\n");
    return {
      kind: "csv",
      fileName: file.name,
      tableText: limited.slice(0, MAX_TEXT_CHARS),
      rowCount: lines.length,
    };
  }

  if (
    ext === "xlsx" ||
    ext === "xls" ||
    mime.includes("spreadsheet") ||
    mime.includes("excel")
  ) {
    const [XLSX, buf] = await Promise.all([
      import("xlsx"),
      readAsArrayBuffer(file),
    ]);
    const wb = XLSX.read(buf, { type: "array" });
    const { text, rowCount } = sheetToText(XLSX, wb);
    return {
      kind: "xlsx",
      fileName: file.name,
      tableText: text,
      rowCount,
    };
  }

  if (
    mime.startsWith("image/") ||
    ["png", "jpg", "jpeg", "webp", "heic", "gif"].includes(ext)
  ) {
    const dataUrl = await readAsDataUrl(file);
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error("No pude leer la imagen");
    return {
      kind: "image",
      fileName: file.name,
      mime: match[1] || mime,
      base64: match[2] ?? "",
    };
  }

  if (ext === "pdf" || mime === "application/pdf") {
    return parsePdf(file);
  }

  const text = await readAsText(file).catch(() => "");
  return {
    kind: "other",
    fileName: file.name,
    textPreview: text.slice(0, MAX_TEXT_CHARS),
  };
}

type PdfTextItem = { str: string; transform: number[] };

/**
 * getTextContent() de pdf.js v6 itera un ReadableStream con `for await`,
 * que el WebKit de Tauri no soporta. Bombeamos streamTextContent() a mano.
 */
async function getPageTextItems(
  page: PDFPageProxy,
): Promise<PdfTextItem[]> {
  const reader = page.streamTextContent().getReader();
  const items: PdfTextItem[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    items.push(...(value.items as PdfTextItem[]));
  }
  return items;
}

/**
 * Reconstruye líneas del PDF agrupando items por coordenada Y —
 * los extractos son tablas y el orden crudo de items las revuelve.
 */
function pageItemsToLines(items: PdfTextItem[]): string[] {
  const rows = new Map<number, Array<{ x: number; str: string }>>();
  for (const item of items) {
    const str = item.str.trim();
    if (!str) continue;
    const x = item.transform[4] ?? 0;
    const y = Math.round((item.transform[5] ?? 0) / 3) * 3;
    const row = rows.get(y) ?? [];
    row.push({ x, str });
    rows.set(y, row);
  }
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((c) => c.str)
        .join("  "),
    );
}

async function renderPageToImage(
  page: PDFPageProxy,
): Promise<{ mime: string; base64: string }> {
  const viewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 1400 / viewport.width);
  const scaled = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(scaled.width);
  canvas.height = Math.ceil(scaled.height);
  const ctx = canvas.getContext("2d")!;
  await page.render({ canvas, canvasContext: ctx, viewport: scaled }).promise;
  const dataUrl = canvas.toDataURL("image/png");
  return { mime: "image/png", base64: dataUrl.split(",")[1] ?? "" };
}

async function parsePdf(file: File): Promise<ParsedSource> {
  const [pdfjs, buf] = await Promise.all([
    loadPdfjs(),
    readAsArrayBuffer(file),
  ]);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;

  const lines: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    lines.push(...pageItemsToLines(await getPageTextItems(page)));
    if (lines.join("\n").length > MAX_TEXT_CHARS) break;
  }
  const text = lines.join("\n").slice(0, MAX_TEXT_CHARS);

  // Texto embebido suficiente: va como texto. Si no (escaneado), páginas a imagen.
  let pageImages: Array<{ mime: string; base64: string }> = [];
  if (text.length < PDF_MIN_TEXT_CHARS) {
    const pages = Math.min(doc.numPages, PDF_MAX_PAGE_IMAGES);
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      pageImages.push(await renderPageToImage(page));
    }
  }

  const pageCount = doc.numPages;
  await doc.cleanup();
  return {
    kind: "pdf",
    fileName: file.name,
    textPreview: text,
    pageCount,
    pageImages,
  };
}
