/**
 * Banco de empresas/servicios frecuentes en extractos CO.
 * Matching por alias (normalizado, sin acentos).
 */

export type MerchantKind = "subscription" | "utility" | "bank" | "retail" | "transfer" | "other";

export type MerchantDef = {
  key: string;
  label: string;
  kind: MerchantKind;
  /** Categoría sugerida al detectar. */
  category: string;
  aliases: string[];
};

export const MERCHANT_CATALOG: MerchantDef[] = [
  // Streaming / digital
  {
    key: "netflix",
    label: "Netflix",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["netflix", "nflx"],
  },
  {
    key: "spotify",
    label: "Spotify",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["spotify", "spotify ab"],
  },
  {
    key: "disney_plus",
    label: "Disney+",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["disney+", "disney plus", "disneyplus"],
  },
  {
    key: "amazon_prime",
    label: "Amazon Prime",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["amazon prime", "prime video", "amznprime"],
  },
  {
    key: "youtube_premium",
    label: "YouTube Premium",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["youtube premium", "google *youtube", "ytpremium"],
  },
  {
    key: "apple",
    label: "Apple",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["apple.com/bill", "apple itunes", "icloud"],
  },
  {
    key: "microsoft_365",
    label: "Microsoft 365",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["microsoft", "xbox", "office 365", "msft"],
  },
  {
    key: "hbo_max",
    label: "Max",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["hbo", "hbo max", "max.com", "wbd"],
  },
  {
    key: "paramount",
    label: "Paramount+",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["paramount"],
  },
  {
    key: "chatgpt",
    label: "ChatGPT / OpenAI",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["openai", "chatgpt", "openai *chatgpt"],
  },
  {
    key: "cursor",
    label: "Cursor",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["cursor", "cursor.sh", "anysphere"],
  },
  {
    key: "github",
    label: "GitHub",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["github"],
  },
  {
    key: "adobe",
    label: "Adobe",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["adobe", "creative cloud"],
  },
  {
    key: "canva",
    label: "Canva",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["canva"],
  },
  {
    key: "notion",
    label: "Notion",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["notion"],
  },
  {
    key: "rappi_pro",
    label: "Rappi Pro",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["rappi pro", "rappipro"],
  },
  {
    key: "uber_one",
    label: "Uber One",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["uber one", "uberone"],
  },
  {
    key: "gym",
    label: "Gimnasio",
    kind: "subscription",
    category: "subscriptions",
    aliases: ["smart fit", "smartfit", "bodytech", "gym", "gimnasio"],
  },
  // Telco / utilities CO
  {
    key: "claro",
    label: "Claro",
    kind: "utility",
    category: "utilities",
    aliases: ["claro", "comcel"],
  },
  {
    key: "movistar",
    label: "Movistar",
    kind: "utility",
    category: "utilities",
    aliases: ["movistar", "telefonica"],
  },
  {
    key: "tigo",
    label: "Tigo",
    kind: "utility",
    category: "utilities",
    aliases: ["tigo", "une epm telecomunicaciones"],
  },
  {
    key: "wom",
    label: "WOM",
    kind: "utility",
    category: "utilities",
    aliases: ["wom"],
  },
  {
    key: "epm",
    label: "EPM",
    kind: "utility",
    category: "utilities",
    aliases: ["epm", "empresas publicas"],
  },
  {
    key: "enel",
    label: "Enel",
    kind: "utility",
    category: "utilities",
    aliases: ["enel", "codensa"],
  },
  {
    key: "gas_natural",
    label: "Gas Natural",
    kind: "utility",
    category: "utilities",
    aliases: ["gas natural", "vanti", "gasoriente"],
  },
  {
    key: "acueducto",
    label: "Acueducto",
    kind: "utility",
    category: "utilities",
    aliases: ["acueducto", "eaab", "triple a"],
  },
  // Mobility / food
  {
    key: "uber",
    label: "Uber",
    kind: "retail",
    category: "transport",
    aliases: ["uber trip", "uber *trip", "uber eats"],
  },
  {
    key: "didi",
    label: "DiDi",
    kind: "retail",
    category: "transport",
    aliases: ["didi", "di di"],
  },
  {
    key: "rappi",
    label: "Rappi",
    kind: "retail",
    category: "food",
    aliases: ["rappi"],
  },
  {
    key: "ifood",
    label: "iFood",
    kind: "retail",
    category: "food",
    aliases: ["ifood"],
  },
  // Retail CO
  {
    key: "exito",
    label: "Éxito",
    kind: "retail",
    category: "shopping",
    aliases: ["exito", "grupo exito"],
  },
  {
    key: "d1",
    label: "D1",
    kind: "retail",
    category: "food",
    aliases: ["d1 ", " tiendas d1", "tiendas d1"],
  },
  {
    key: "ara",
    label: "Ara",
    kind: "retail",
    category: "food",
    aliases: ["ara ", "tiendas ara"],
  },
  {
    key: "olimpica",
    label: "Olímpica",
    kind: "retail",
    category: "food",
    aliases: ["olimpica"],
  },
  {
    key: "falabella",
    label: "Falabella",
    kind: "retail",
    category: "shopping",
    aliases: ["falabella"],
  },
  // Banks / transfers
  {
    key: "nequi",
    label: "Nequi",
    kind: "transfer",
    category: "transfer_out",
    aliases: ["nequi"],
  },
  {
    key: "daviplata",
    label: "Daviplata",
    kind: "transfer",
    category: "transfer_out",
    aliases: ["daviplata"],
  },
  {
    key: "bancolombia",
    label: "Bancolombia",
    kind: "bank",
    category: "fees",
    aliases: ["bancolombia", "comision bancolombia"],
  },
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9+*. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchMerchant(
  description: string,
): MerchantDef | null {
  const hay = normalize(description);
  if (!hay) return null;

  let best: { def: MerchantDef; score: number } | null = null;
  for (const def of MERCHANT_CATALOG) {
    for (const alias of def.aliases) {
      const needle = normalize(alias);
      if (!needle) continue;
      if (hay.includes(needle)) {
        const score = needle.length;
        if (!best || score > best.score) best = { def, score };
      }
    }
  }
  return best?.def ?? null;
}

/** Lista compacta para el prompt del LLM. */
export function catalogHintForPrompt(): string {
  return MERCHANT_CATALOG.map(
    (m) => `${m.key}=${m.label}(${m.kind}/${m.category})`,
  ).join("; ");
}
