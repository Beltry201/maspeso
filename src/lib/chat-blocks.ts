/**
 * Bloques visuales del chat (onboarding y guías de setup).
 * Viven en ChatMessage.meta.blocks — no en markdown.
 */
import { computeMoneyPicture } from "./money-picture";
import { loadLedgerSnapshot } from "./ledger";
import { monthlyFromCycle } from "./money";
import type { Currency } from "./types";

export type FotoBuildRow = {
  label: string;
  amountMinor: number;
  kind: "income" | "debt" | "subscription";
};

export type FotoBuildBlock = {
  type: "foto_build";
  /** Qué pieza acaba de entrar (ej. "Ingreso", "Arriendo"). */
  highlight?: string;
  incomeMinor: number;
  freeMinor: number | null;
  freeIncomplete: boolean;
  debtsMissingMin: string[];
  currency: Currency;
  rows: FotoBuildRow[];
};

export type SetupGuideId = "llm_key" | "email_app_password";

export type SetupGuideBlock = {
  type: "setup_guide";
  guide: SetupGuideId;
  /** Para email: enfoca un proveedor; auto = mostrar los tres. */
  mailProvider?: MailAppPasswordProvider | "auto";
};

export type ChatBlock = FotoBuildBlock | SetupGuideBlock;

export type MailAppPasswordProvider = "gmail" | "outlook" | "icloud";

export type AppPasswordGuide = {
  id: MailAppPasswordProvider;
  title: string;
  steps: string[];
  url: string;
  urlLabel: string;
};

export const APP_PASSWORD_GUIDES: Record<
  MailAppPasswordProvider,
  AppPasswordGuide
> = {
  gmail: {
    id: "gmail",
    title: "Gmail",
    steps: [
      "Activa la verificación en 2 pasos en tu cuenta Google (si aún no).",
      "Abre Contraseñas de aplicaciones.",
      "Elige Correo → Otro (Maspeso) → Generar.",
      "Copia las 16 letras y pégalas aquí (no uses la contraseña normal).",
    ],
    url: "https://myaccount.google.com/apppasswords",
    urlLabel: "Abrir Contraseñas de aplicaciones",
  },
  outlook: {
    id: "outlook",
    title: "Outlook / Hotmail",
    steps: [
      "Entra a Seguridad de tu cuenta Microsoft (con 2 pasos activo).",
      "Busca Contraseñas de aplicación → Crear una.",
      "Nómbrala Maspeso y genera.",
      "Pega esa contraseña aquí, no la de iniciar sesión.",
    ],
    url: "https://account.microsoft.com/security",
    urlLabel: "Abrir Seguridad de Microsoft",
  },
  icloud: {
    id: "icloud",
    title: "iCloud",
    steps: [
      "Entra a tu Apple ID en la web.",
      "Inicio de sesión y seguridad → Contraseñas de apps.",
      "Genera una para Maspeso.",
      "Pégala aquí (no la de iCloud en el Mac).",
    ],
    url: "https://appleid.apple.com/account/manage",
    urlLabel: "Abrir Apple ID",
  },
};

export function detectMailAppPasswordProvider(
  email: string,
): MailAppPasswordProvider | "other" {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (domain === "gmail.com" || domain === "googlemail.com") return "gmail";
  if (
    domain === "outlook.com" ||
    domain === "hotmail.com" ||
    domain === "live.com"
  ) {
    return "outlook";
  }
  if (
    domain === "icloud.com" ||
    domain === "me.com" ||
    domain === "mac.com"
  ) {
    return "icloud";
  }
  return "other";
}

/** Links oficiales para crear API keys de modelos. */
export const LLM_KEY_LINKS: Array<{
  id: string;
  label: string;
  url: string;
}> = [
  { id: "xai", label: "xAI (Grok)", url: "https://console.x.ai/" },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    url: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "openai",
    label: "OpenAI",
    url: "https://platform.openai.com/api-keys",
  },
];

/** Snapshot visual de la foto a partir del ledger actual. */
export async function buildFotoChatBlock(
  highlight?: string,
): Promise<FotoBuildBlock> {
  const snap = await loadLedgerSnapshot();
  const picture = computeMoneyPicture(snap);
  const rows: FotoBuildRow[] = [];

  for (const line of picture.incomeLines) {
    if (!line.countsForFree) continue;
    rows.push({
      label: line.label,
      amountMinor: line.amountMinorCop,
      kind: "income",
    });
  }
  for (const d of snap.debts) {
    rows.push({
      label: d.label,
      amountMinor: d.minPaymentMinor ?? 0,
      kind: "debt",
    });
  }
  for (const s of snap.subscriptions) {
    rows.push({
      label: s.label,
      amountMinor: monthlyFromCycle(s.amountMinor, s.cycle),
      kind: "subscription",
    });
  }

  return {
    type: "foto_build",
    highlight,
    incomeMinor: picture.incomeMonthCop,
    freeMinor: picture.freeThisMonthCop,
    freeIncomplete: picture.freeIncomplete,
    debtsMissingMin: picture.debtsMissingMinPayment,
    currency: picture.baseCurrency,
    rows,
  };
}
