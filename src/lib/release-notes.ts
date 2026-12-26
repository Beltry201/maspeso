/**
 * Notas de release locales (español, product-facing).
 * Actualizar en cada cut de versión — el updater de GitHub trae
 * instrucciones de instalación, no el changelog del producto.
 */

export type ReleaseNote = {
  /** Semver sin "v", ej. "0.2.3" */
  version: string;
  /** YYYY-MM-DD */
  date: string;
  /** Bullets cortos: qué se añade / corrige */
  highlights: string[];
};

/** Más reciente primero. */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "0.2.3",
    date: "2026-08-01",
    highlights: [
      "Vista Inversiones: cajitas y CDTs, próximo vencimiento y atajo ⌘8",
      "Plan de pagos: la cuota mínima $0 de una tarjeta ya no bloquea el plan",
      "Agente: el chip Aplicar aparece al confirmar cambios (sin tener que escribir «aplicar»)",
    ],
  },
  {
    version: "0.2.2",
    date: "2026-07-30",
    highlights: [
      "Pantalla de inicio tipo Landing con composer del chat",
      "Calendario y ciclo de obligaciones más claros",
      "Diagnóstico local exportable (errores + uso, sin montos ni chat)",
      "Parser Ontop y mejoras al bajar correos IMAP",
    ],
  },
  {
    version: "0.2.1",
    date: "2026-07-26",
    highlights: [
      "Ajustes menores de versión y empaquetado",
    ],
  },
  {
    version: "0.2.0",
    date: "2026-07-26",
    highlights: [
      "Actualizaciones automáticas desde Ajustes (o aviso al abrir)",
      "Base de la beta cerrada para amigos (macOS + Windows)",
    ],
  },
];

function normalizeVersion(v: string): string {
  return v.trim().replace(/^v/i, "");
}

export function notesForVersion(version: string): ReleaseNote | null {
  const key = normalizeVersion(version);
  return RELEASE_NOTES.find((n) => n.version === key) ?? null;
}

export function recentReleaseNotes(limit = 6): ReleaseNote[] {
  return RELEASE_NOTES.slice(0, limit);
}

/** Fecha corta es-CO: "1 ago 2026". */
export function formatReleaseDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}
