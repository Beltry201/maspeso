import {
  getConnectionSecrets,
  isConnectionConfigured,
  type ConnectionId,
} from "./connections";

export type LlmProviderId = Extract<
  ConnectionId,
  "xai" | "anthropic" | "openai" | "custom_openai"
>;

export type ModelOption = {
  /** Clave estable en UI: provider:model */
  key: string;
  provider: LlmProviderId;
  modelId: string;
  label: string;
  /** Protocolo de wire */
  protocol: "openai_compatible" | "anthropic";
};

export type SelectedModel = {
  provider: LlmProviderId;
  modelId: string;
};

const PREFS_KEY = "maspeso.agent.model";

/** Catálogo curado (como Cursor: elegir de una lista, no escribir IDs a ciegas). */
export const MODEL_CATALOG: ModelOption[] = [
  // xAI — preferido
  {
    key: "xai:grok-4",
    provider: "xai",
    modelId: "grok-4",
    label: "Grok 4",
    protocol: "openai_compatible",
  },
  {
    key: "xai:grok-3-mini",
    provider: "xai",
    modelId: "grok-3-mini",
    label: "Grok 3 Mini",
    protocol: "openai_compatible",
  },
  // Anthropic
  {
    key: "anthropic:claude-sonnet-4-5",
    provider: "anthropic",
    modelId: "claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    protocol: "anthropic",
  },
  {
    key: "anthropic:claude-haiku-4-5",
    provider: "anthropic",
    modelId: "claude-haiku-4-5",
    label: "Claude Haiku 4.5",
    protocol: "anthropic",
  },
  {
    key: "anthropic:claude-opus-4",
    provider: "anthropic",
    modelId: "claude-opus-4",
    label: "Claude Opus 4",
    protocol: "anthropic",
  },
  // OpenAI
  {
    key: "openai:gpt-4o",
    provider: "openai",
    modelId: "gpt-4o",
    label: "GPT-4o",
    protocol: "openai_compatible",
  },
  {
    key: "openai:gpt-4o-mini",
    provider: "openai",
    modelId: "gpt-4o-mini",
    label: "GPT-4o Mini",
    protocol: "openai_compatible",
  },
  // Custom — un slot genérico; el modelId se guarda en prefs
  {
    key: "custom_openai:default",
    provider: "custom_openai",
    modelId: "default",
    label: "Custom (compatible)",
    protocol: "openai_compatible",
  },
];

const DEFAULT_BASE_URLS: Record<LlmProviderId, string> = {
  xai: "https://api.x.ai/v1",
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  custom_openai: "https://api.openai.com/v1",
};

export function modelKey(sel: SelectedModel): string {
  if (sel.provider === "custom_openai") return "custom_openai:default";
  return `${sel.provider}:${sel.modelId}`;
}

export function findModelOption(sel: SelectedModel): ModelOption | undefined {
  return MODEL_CATALOG.find((m) => m.key === modelKey(sel));
}

export function loadSelectedModel(): SelectedModel {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SelectedModel;
      if (parsed.provider && parsed.modelId) return parsed;
    }
  } catch {
    /* ignore */
  }
  return pickDefaultModel();
}

export function saveSelectedModel(sel: SelectedModel): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(sel));
}

/** Preferencia: xAI → Anthropic → OpenAI → custom. */
export function pickDefaultModel(): SelectedModel {
  if (isConnectionConfigured("xai")) {
    return { provider: "xai", modelId: "grok-4" };
  }
  if (isConnectionConfigured("anthropic")) {
    return { provider: "anthropic", modelId: "claude-sonnet-4-5" };
  }
  if (isConnectionConfigured("openai")) {
    return { provider: "openai", modelId: "gpt-4o-mini" };
  }
  if (isConnectionConfigured("custom_openai")) {
    return { provider: "custom_openai", modelId: "default" };
  }
  return { provider: "xai", modelId: "grok-4" };
}

export function modelsAvailableForKeys(): ModelOption[] {
  return MODEL_CATALOG.filter((m) => isConnectionConfigured(m.provider));
}

export type ResolvedLlm = {
  provider: LlmProviderId;
  modelId: string;
  protocol: "openai_compatible" | "anthropic";
  apiKey: string;
  baseUrl: string;
  label: string;
};

export function resolveActiveLlm(): ResolvedLlm | null {
  const sel = loadSelectedModel();
  const secrets = getConnectionSecrets(sel.provider);
  if (!secrets.apiKey) return null;

  const option = findModelOption(sel);
  const protocol =
    option?.protocol ??
    (sel.provider === "anthropic" ? "anthropic" : "openai_compatible");

  let modelId = sel.modelId;
  if (sel.provider === "custom_openai") {
    modelId =
      secrets.defaultModel?.trim() ||
      (sel.modelId !== "default" ? sel.modelId : "gpt-4o-mini");
  }

  const baseUrl =
    (sel.provider === "custom_openai" && secrets.baseUrl) ||
    DEFAULT_BASE_URLS[sel.provider];

  return {
    provider: sel.provider,
    modelId,
    protocol,
    apiKey: secrets.apiKey,
    baseUrl: baseUrl.replace(/\/$/, ""),
    label: option?.label ?? modelId,
  };
}

export function hasUsableLlm(): boolean {
  return resolveActiveLlm() != null;
}

/** Modelos listados en el picker: todos del catálogo, marcando si falta key. */
export function catalogForPicker(): Array<
  ModelOption & { ready: boolean }
> {
  return MODEL_CATALOG.map((m) => ({
    ...m,
    ready: isConnectionConfigured(m.provider),
  }));
}
