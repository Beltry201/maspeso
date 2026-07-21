/** Credenciales locales para LLMs e integraciones futuras (Gmail, etc.). */

export type ConnectionId =
  | "xai"
  | "anthropic"
  | "openai"
  | "custom_openai"
  | "tavily"
  | "gmail";

export type ConnectionKind = "llm" | "integration";

export type ConnectionDef = {
  id: ConnectionId;
  kind: ConnectionKind;
  label: string;
  description: string;
  /** Placeholder / docs hint */
  keyHint: string;
  /** Solo LLM OpenAI-compatible custom */
  hasBaseUrl?: boolean;
  /** Integración aún no cableada */
  comingSoon?: boolean;
};

export type ConnectionSecrets = {
  apiKey: string;
  baseUrl?: string;
  /** Modelo por defecto (custom OpenAI-compatible). */
  defaultModel?: string;
};

export const CONNECTION_DEFS: ConnectionDef[] = [
  {
    id: "xai",
    kind: "llm",
    label: "xAI (Grok)",
    description: "Modelos Grok vía api.x.ai (OpenAI-compatible).",
    keyHint: "xai-…",
  },
  {
    id: "anthropic",
    kind: "llm",
    label: "Anthropic (Claude)",
    description: "Claude vía Messages API.",
    keyHint: "sk-ant-…",
  },
  {
    id: "openai",
    kind: "llm",
    label: "OpenAI",
    description: "GPT vía Chat Completions.",
    keyHint: "sk-…",
  },
  {
    id: "custom_openai",
    kind: "llm",
    label: "OpenAI-compatible",
    description: "OpenRouter, Groq u otro proxy con la misma API.",
    keyHint: "API key del proxy",
    hasBaseUrl: true,
  },
  {
    id: "tavily",
    kind: "integration",
    label: "Búsqueda web (Tavily)",
    description:
      "Deja que el agente busque en internet bajo demanda. Key gratis en tavily.com.",
    keyHint: "tvly-…",
  },
  {
    id: "gmail",
    kind: "integration",
    label: "Gmail",
    description: "Lectura de recibos y avisos (futuro).",
    keyHint: "OAuth — aún no disponible",
    comingSoon: true,
  },
];

const SECRETS_KEY = "maspeso.connections.secrets";
const LEGACY_LLM_KEY = "maspeso.agent.llm";

type SecretsMap = Partial<Record<ConnectionId, ConnectionSecrets>>;

function readSecrets(): SecretsMap {
  try {
    const raw = localStorage.getItem(SECRETS_KEY);
    if (raw) return JSON.parse(raw) as SecretsMap;
  } catch {
    /* ignore */
  }
  return migrateLegacyIfNeeded();
}

function migrateLegacyIfNeeded(): SecretsMap {
  try {
    const raw = localStorage.getItem(LEGACY_LLM_KEY);
    if (!raw) return {};
    const legacy = JSON.parse(raw) as {
      apiKey?: string;
      baseUrl?: string;
    };
    if (!legacy.apiKey) return {};
    const map: SecretsMap = {
      openai: {
        apiKey: legacy.apiKey,
        baseUrl: legacy.baseUrl,
      },
    };
    localStorage.setItem(SECRETS_KEY, JSON.stringify(map));
    return map;
  } catch {
    return {};
  }
}

function writeSecrets(map: SecretsMap): void {
  localStorage.setItem(SECRETS_KEY, JSON.stringify(map));
}

export function getConnectionSecrets(
  id: ConnectionId,
): ConnectionSecrets {
  const map = readSecrets();
  return {
    apiKey: map[id]?.apiKey ?? "",
    baseUrl: map[id]?.baseUrl,
    defaultModel: map[id]?.defaultModel,
  };
}

export function saveConnectionSecrets(
  id: ConnectionId,
  secrets: ConnectionSecrets,
): void {
  const map = readSecrets();
  const next: ConnectionSecrets = {
    apiKey: secrets.apiKey.trim(),
  };
  if (secrets.baseUrl?.trim()) {
    next.baseUrl = secrets.baseUrl.trim().replace(/\/$/, "");
  }
  if (secrets.defaultModel?.trim()) {
    next.defaultModel = secrets.defaultModel.trim();
  }
  if (!next.apiKey) {
    delete map[id];
  } else {
    map[id] = next;
  }
  writeSecrets(map);
}

export function isConnectionConfigured(id: ConnectionId): boolean {
  return getConnectionSecrets(id).apiKey.length > 0;
}

export function listConfiguredLlmConnections(): ConnectionId[] {
  return CONNECTION_DEFS.filter(
    (d) => d.kind === "llm" && isConnectionConfigured(d.id),
  ).map((d) => d.id);
}
