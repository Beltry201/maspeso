import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  CreditCard,
  FileUp,
  Landmark,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Repeat,
  Search,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ChatBlocks } from "@/components/chat-blocks";
import { ModelPicker } from "@/components/model-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { track } from "@/lib/analytics";
import {
  applyMutation,
  hasUsableLlm,
  loadSelectedModel,
  mutationFromPayload,
  previewMutation,
  setRecommendationStatus,
  type ChangePreview,
  type PendingChange,
  type SelectedModel,
} from "@/lib/agent";
import {
  attachmentFromParsed,
  type AgentAttachment,
} from "@/lib/agent/attachments";
import {
  appendToSession,
  clearDraft,
  getDraft,
  loadSession,
  markSeen,
  saveDraft,
  sendTurn,
  setActiveConversation,
  truncateSessionFrom,
  updateSessionMessageMeta,
  useChatSessions,
} from "@/lib/agent/chat-sessions";
import {
  CONTEXT_LIMIT_TOKENS,
  estimateConversationTokens,
  formatTokens,
} from "@/lib/agent/context-usage";
import { getRecommendationsByIds } from "@/lib/agent/recommendations";
import {
  createConversation,
  ensureMainConversation,
  listConversations,
  setConversationArchived,
  type ConversationSummary,
} from "@/lib/conversation";
import { listBankAccounts, parseImportFile } from "@/lib/import";
import { listActiveDebts, listActiveSubscriptions } from "@/lib/ledger";
import {
  advanceOnboarding,
  initialOnboarding,
  llmConnectedResult,
  loadFlowState,
  MENU_CHIP_VALUES,
  menuState,
  ONBOARDING_ACTS,
  onboardingActIndex,
  saveFlowState,
  type ChatMessage,
  type OnboardingState,
} from "@/lib/onboarding";
import { cn } from "@/lib/utils";
import type { Recommendation } from "@/lib/types";

const ACTIVE_CHAT_KEY = "maspeso.activeChatId";

/** Fillers de menú históricos; no aportan y ensucian el hilo. */
const MENU_FILLER_BODIES = new Set([
  "Aquí estoy. ¿Ajustamos algo o revisamos tu foto?",
  "Ya tienes foto. Pregúntame o ajusta lo que falte.",
  "Pregúntame algo (¿me alcanza este mes?) o ajusta tu foto con las opciones.",
]);

function withoutMenuFillers(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter(
    (m) => !(m.role === "assistant" && MENU_FILLER_BODIES.has(m.body)),
  );
}

/** Confirmación por prosa — no aplica mutaciones; hay que tocar Aplicar. */
function isAffirmativeConfirm(text: string): boolean {
  return /^(sí|si|ok|okay|dale|confirmo|listo|yes|de acuerdo)$/i.test(
    text.trim(),
  );
}

function countOpenPendings(messages: ChatMessage[]): number {
  let n = 0;
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    for (const c of m.meta?.pendingChanges ?? []) {
      if (c.status === "pending") n += 1;
    }
  }
  return n;
}

/** Espera antes del stream: el logo respirando, luego el texto. */
function ThinkingMark() {
  return (
    <div
      role="status"
      aria-label="El agente está pensando"
      className="flex items-center px-0.5 py-1"
    >
      <img
        src={`${import.meta.env.BASE_URL}logo.svg`}
        alt=""
        width={24}
        height={24}
        draggable={false}
        className="size-6 origin-center animate-[thinking_1.4s_ease-in-out_infinite]"
      />
    </div>
  );
}

const PREVIEW_ICON: Record<ChangePreview["kind"], typeof Landmark> = {
  account: Landmark,
  debt: CreditCard,
  income: Banknote,
  subscription: Repeat,
  goal: Target,
  cash: Wallet,
  movement: ArrowLeftRight,
};

const DELTA_TONE = {
  positive: "bg-primary/10 text-primary",
  negative: "bg-destructive/10 text-destructive",
  neutral: "bg-muted text-muted-foreground",
} as const;

/**
 * Tarjeta de confirmación con antes → después. Si la mutación no se puede
 * previsualizar (entidad no resuelta), cae al summary de texto.
 */
function PendingChangeCard({
  change,
  disabled,
  enterHint,
  order,
  onApply,
  onDismiss,
}: {
  change: PendingChange;
  disabled: boolean;
  /** Enter aplica este cambio → mostrar ⏎ en el botón. */
  enterHint: boolean;
  /** 1-based when several pendings are shown together. */
  order?: number;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const [preview, setPreview] = useState<ChangePreview | null>(null);

  useEffect(() => {
    let alive = true;
    previewMutation(change.action, change.summary)
      .then((p) => {
        if (alive) setPreview(p);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [change.id]);

  const Icon = preview ? PREVIEW_ICON[preview.kind] : Pencil;

  return (
    <div className="w-full max-w-[90%] overflow-hidden rounded-xl border border-border bg-background">
      {order != null && (
        <p className="border-b border-border/60 px-3 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Cambio {order}
        </p>
      )}
      {preview ? (
        <>
          <div className="flex items-center gap-2.5 border-b border-border/60 px-3 py-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {preview.entity}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {preview.title}
              </p>
            </div>
            {preview.badge && (
              <span
                className={cn(
                  "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase",
                  preview.badge === "nuevo"
                    ? "bg-primary/10 text-primary"
                    : "bg-destructive/10 text-destructive",
                )}
              >
                {preview.badge === "nuevo" ? "Nuevo" : "Quitar"}
              </span>
            )}
          </div>
          <div className="px-3 py-1">
            {preview.fields.map((f) => (
              <div
                key={f.label}
                className="flex items-center gap-2 py-1 text-sm"
              >
                <span className="w-20 shrink-0 text-[11px] tracking-wide text-muted-foreground uppercase">
                  {f.label}
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 text-right tabular-nums">
                  {f.before != null && (
                    <>
                      <span className="text-muted-foreground">{f.before}</span>
                      <ArrowRight
                        className="size-3 shrink-0 text-muted-foreground/60"
                        aria-hidden
                      />
                    </>
                  )}
                  <span className="font-semibold text-foreground">
                    {f.after}
                  </span>
                </span>
                {f.delta && (
                  <span
                    className={cn(
                      "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                      DELTA_TONE[f.delta.tone],
                    )}
                  >
                    {f.delta.text}
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="px-3 pt-2 text-sm font-medium text-foreground">
          {change.summary}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 px-3 pt-1 pb-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={onDismiss}
        >
          No
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          onClick={onApply}
          className="gap-1.5"
        >
          Aplicar
          {enterHint && (
            <kbd className="flex items-center rounded bg-primary-foreground/20 px-1 py-0.5">
              <CornerDownLeft className="size-3" aria-hidden />
            </kbd>
          )}
        </Button>
      </div>
    </div>
  );
}

/** Chips del menú que van al LLM con un prompt sembrado. */
const SEEDED_PROMPTS: Record<string, { prompt: string; display: string }> = {
  diagnose: {
    prompt:
      "Revisa mi foto del dinero: ¿cómo estoy? Dame orden de ataque de deudas si hay, y si ves fugas en suscripciones o fijos. Sé concreto.",
    display: "Diagnóstico",
  },
  new_goal: {
    prompt:
      "Quiero crear una meta de ahorro NUEVA (además de las que ya tenga). Usa listGoals primero. Pregúntame lo mínimo que falte (qué quiero, cuánto, para cuándo) y propón create_goal — nunca update_goal sobre otra meta. El plan debe caber en lo libre junto con los planes de mis otras metas activas.",
    display: "Nueva meta",
  },
  explain_cashflow: {
    prompt:
      "Mira mi entra y sale de los extractos (usa getCashflow): ¿qué está pasando con mi flujo? Explícame en simple qué meses fueron apretados y por qué, y si ves algo que deba ajustar.",
    display: "Explícame mi entra y sale",
  },
  review_goal_plan: {
    prompt:
      "Revisa el plan de mi meta activa: ¿sigue cabiendo en lo libre este mes? Si hay que ajustar el aporte mensual, el target o la fecha, propónmelo.",
    display: "Ajustar plan de mi meta",
  },
  adjust_income: {
    prompt:
      "Quiero revisar o sumar ingresos (salario, proyectos, rentas). Usa listIncome y propón create_income o update_income.",
    display: "Ajustar ingresos",
  },
  new_investment: {
    prompt:
      "Quiero registrar una inversión que ya tengo (cajita remunerada o CDT). Usa listInvestments primero. Pregúntame lo mínimo (dónde está, cuánto hay; tasa y vencimiento si los sé) y propón create_investment.",
    display: "Registrar inversión",
  },
  investment_advice: {
    prompt:
      "Tengo plata que podría poner a rendir. Revisa mi situación completa (getMoneyPicture, listDebts, listInvestments, listGoals): ¿me conviene invertir ya o hay algo que va primero? Si aplica, busca tasas vigentes de cajitas y CDTs con webSearch y recomiéndame opciones concretas con el rendimiento en MIS pesos.",
    display: "¿Dónde pongo mi plata?",
  },
};

/** Comandos del composer (con "/") — reemplazan a las pills del menú. */
type SlashCommand = {
  id: string;
  label: string;
  hint: string;
  value: string;
  keywords: string;
  needsHeroGoal?: boolean;
};

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: "diagnose",
    label: "Diagnóstico",
    hint: "Cómo estás y qué atacar primero",
    value: "diagnose",
    keywords: "diagnostico revisar foto",
  },
  {
    id: "cash",
    label: "Actualizar liquidez",
    hint: "Cuánto tienes disponible hoy",
    value: "edit_cash",
    keywords: "liquidez efectivo plata caja",
  },
  {
    id: "goal",
    label: "Nueva meta",
    hint: "Crear una meta de ahorro",
    value: "new_goal",
    keywords: "meta ahorro objetivo",
  },
  {
    id: "debt",
    label: "Deudas",
    hint: "Registrar o revisar deudas",
    value: "manage_debt",
    keywords: "deuda tarjeta credito prestamo",
  },
  {
    id: "subs",
    label: "Suscripciones",
    hint: "Agregar o quitar suscripciones",
    value: "manage_sub",
    keywords: "suscripcion servicio streaming",
  },
  {
    id: "cashflow",
    label: "Entra y sale",
    hint: "Explica el flujo de tus extractos",
    value: "explain_cashflow",
    keywords: "flujo gastos movimiento extracto",
  },
  {
    id: "income",
    label: "Ajustar ingresos",
    hint: "Salario, proyectos, rentas",
    value: "adjust_income",
    keywords: "ingreso salario sueldo renta",
  },
  {
    id: "plan",
    label: "Ajustar plan de meta",
    hint: "Revisa el plan de tu meta activa",
    value: "review_goal_plan",
    keywords: "plan meta aporte",
    needsHeroGoal: true,
  },
  {
    id: "investment",
    label: "Inversiones",
    hint: "Registrar cajita o CDT, o pedir asesoría",
    value: "investment_advice",
    keywords: "inversion cdt cajita rendimiento bolsillo invertir",
  },
];

/** Entidad referenciable con "@": cuenta, deuda o suscripción. */
type MentionItem = { id: string; label: string; kind: string };

type ComposerMenu = {
  kind: "slash" | "mention";
  query: string;
  /** Índice del "/" o "@" en el texto. */
  start: number;
};

/**
 * Segmentos del texto para highlight: "/comando" inicial y "@Label" que
 * coincida con una entidad conocida. Solo color/fondo — nada que cambie
 * métricas (el backdrop del composer debe calcar al textarea).
 */
function buildHighlightSegments(
  value: string,
  labels: string[],
): Array<{ text: string; hl: boolean }> {
  const segs: Array<{ text: string; hl: boolean }> = [];
  let plain = "";
  let i = 0;

  const slash = value.match(/^\/\S+/);
  if (slash) {
    segs.push({ text: slash[0], hl: true });
    i = slash[0].length;
  }

  while (i < value.length) {
    const ch = value[i]!;
    if (ch === "@" && (i === 0 || value[i - 1] === " " || value[i - 1] === "\n")) {
      const rest = value.slice(i + 1).toLowerCase();
      const match = labels.find((l) => rest.startsWith(l.toLowerCase()));
      if (match) {
        if (plain) {
          segs.push({ text: plain, hl: false });
          plain = "";
        }
        segs.push({ text: value.slice(i, i + 1 + match.length), hl: true });
        i += 1 + match.length;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  if (plain) segs.push({ text: plain, hl: false });
  return segs;
}

/** Misma tinta que el composer: primary suave sobre el token. */
function HighlightedText({
  value,
  labels,
}: {
  value: string;
  labels: string[];
}) {
  const segs = buildHighlightSegments(value, labels);
  return (
    <>
      {segs.map((seg, i) =>
        seg.hl ? (
          <span
            key={i}
            className="rounded-[3px] bg-primary/15 text-primary"
          >
            {seg.text}
          </span>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

/** Detecta si el caret está dentro de un token "/comando" o "@referencia". */
function detectComposerMenu(
  value: string,
  caret: number,
): ComposerMenu | null {
  if (value.startsWith("/")) {
    const query = value.slice(1, caret);
    if (
      caret >= 1 &&
      query.length <= 24 &&
      !query.includes("\n") &&
      !query.includes(" ")
    ) {
      return { kind: "slash", query: query.toLowerCase(), start: 0 };
    }
  }

  const upto = value.slice(0, caret);
  const at = upto.lastIndexOf("@");
  if (at >= 0) {
    const prev = at > 0 ? upto[at - 1]! : " ";
    const query = upto.slice(at + 1);
    if (
      (at === 0 || prev === " " || prev === "\n") &&
      query.length <= 40 &&
      !query.includes("\n")
    ) {
      return { kind: "mention", query: query.toLowerCase(), start: at };
    }
  }
  return null;
}

function ContextRing({
  tokens,
  messageCount,
  attachmentCount,
}: {
  tokens: number;
  messageCount: number;
  attachmentCount: number;
}) {
  const pct = Math.min(1, tokens / CONTEXT_LIMIT_TOKENS);
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Contexto usado: ${Math.round(pct * 100)}%`}
          className="flex size-9 shrink-0 cursor-default items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <svg
            viewBox="0 0 20 20"
            className={cn(
              "size-5 -rotate-90",
              pct >= 0.9
                ? "text-destructive"
                : pct >= 0.7
                  ? "text-amber-600 dark:text-amber-500"
                  : "text-muted-foreground",
            )}
          >
            <circle
              cx="10"
              cy="10"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.25"
              strokeWidth="2.5"
            />
            <circle
              cx="10"
              cy="10"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={`${c * pct} ${c}`}
            />
          </svg>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="end">
        <p className="font-medium text-foreground">
          Contexto del chat · {Math.round(pct * 100)}%
        </p>
        <p className="mt-0.5 text-muted-foreground">
          ~{formatTokens(tokens)} de {formatTokens(CONTEXT_LIMIT_TOKENS)}{" "}
          tokens
        </p>
        <p className="text-muted-foreground">
          {messageCount} {messageCount === 1 ? "mensaje" : "mensajes"}
          {attachmentCount > 0 &&
            ` · ${attachmentCount} ${attachmentCount === 1 ? "adjunto" : "adjuntos"}`}
        </p>
        {pct >= 0.7 && (
          <p className="mt-1 text-amber-600 dark:text-amber-500">
            Los chats largos degradan al agente — mejor abre uno nuevo.
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/** "HH:MM" hoy, "ayer", o "12 mar" — para la lista de chats. */
function formatWhen(sqlUtc: string | null): string {
  if (!sqlUtc) return "";
  const date = new Date(sqlUtc.replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round(
    (startOfDay(now) - startOfDay(date)) / 86_400_000,
  );
  if (dayDiff <= 0) {
    return date.toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  if (dayDiff === 1) return "ayer";
  return date.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}

type Props = {
  hasHeroGoal: boolean;
  onLedgerChanged: () => void;
  hasData: boolean;
  onOpenSettings: () => void;
  /** Deep links del onboarding: Ajustes en una sección / importador. */
  onOpenSettingsSection: (section: "connections" | "integrations") => void;
  onOpenImport: () => void;
  connectionsEpoch: number;
  /** Seed desde la UI (chips scripted o prompt LLM). Se consume una vez. */
  seed: string | null;
  onSeedConsumed: () => void;
};

export function ChatScreen({
  hasHeroGoal,
  onLedgerChanged,
  hasData,
  onOpenSettings,
  onOpenSettingsSection,
  onOpenImport,
  connectionsEpoch,
  seed,
  onSeedConsumed,
}: Props) {
  const snapshot = useChatSessions();
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    [],
  );
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [hoveredConvId, setHoveredConvId] = useState<string | null>(null);

  const [state, setState] = useState<OnboardingState | null>(null);
  const [text, setText] = useState("");
  /** Acciones locales rápidas (aplicar/descartar, flujo scripted). */
  const [busyAction, setBusyAction] = useState(false);
  const [booting, setBooting] = useState(true);
  const [model, setModel] = useState<SelectedModel>(() => loadSelectedModel());
  const [recsById, setRecsById] = useState<Record<string, Recommendation>>({});
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  /** Hover por JS: el :hover de CSS queda pegado en WKWebView tras re-render. */
  const [hoveredMsgId, setHoveredMsgId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** dragenter/dragleave burbujean desde los hijos — contador de profundidad. */
  const dragDepth = useRef(0);
  /** Menú del composer: "/" comandos, "@" referencias. */
  const [composerMenu, setComposerMenu] = useState<ComposerMenu | null>(null);
  const [composerIndex, setComposerIndex] = useState(0);
  const [mentionItems, setMentionItems] = useState<MentionItem[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [threadReady, setThreadReady] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const mainConvIdRef = useRef<string | null>(null);
  const hasDataRef = useRef(hasData);
  hasDataRef.current = hasData;

  const session = activeConvId ? snapshot.sessions[activeConvId] : undefined;
  const messages = useMemo(
    () => withoutMenuFillers(session?.messages ?? []),
    [session?.messages],
  );
  const running = session?.run === "running";
  const busy = running || busyAction;
  const streamStatus = session?.streamStatus ?? null;
  const streamingId = session?.streamingId ?? null;

  /** Cambio pendiente más reciente — Enter lo aplica desde el composer. */
  const latestPending = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.role !== "assistant") continue;
      const change = m.meta?.pendingChanges?.find(
        (c) =>
          c.status === "pending" &&
          (!c.recommendationId ||
            !m.meta?.recommendationIds?.includes(c.recommendationId)),
      );
      if (change) return { messageId: m.id, change };
    }
    return null;
  }, [messages]);

  // Enter aplica el cambio pendiente aunque el foco no esté en el composer.
  // El textarea maneja su propio Enter; aquí solo entra el resto de la vista.
  useEffect(() => {
    if (!latestPending || busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey)
        return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "TEXTAREA" ||
          t.tagName === "INPUT" ||
          t.tagName === "BUTTON" ||
          t.isContentEditable)
      )
        return;
      e.preventDefault();
      void resolvePendingChange(
        latestPending.messageId,
        latestPending.change,
        "apply",
      );
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestPending, busy]);

  const contextTokens = useMemo(
    () => estimateConversationTokens(session?.messages ?? []),
    [session?.messages],
  );
  const contextFull = contextTokens >= CONTEXT_LIMIT_TOKENS;
  const attachmentCount = useMemo(
    () =>
      (session?.messages ?? []).reduce(
        (n, m) => n + (m.meta?.attachments?.length ?? 0),
        0,
      ),
    [session?.messages],
  );

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;
  const activeChats = conversations.filter((c) => !c.archivedAt);
  const archivedChats = conversations.filter((c) => c.archivedAt);

  // ---------- Lista de chats ----------

  const reloadConversations = useCallback(async () => {
    const list = await listConversations({ query });
    setConversations(list);
  }, [query]);

  useEffect(() => {
    void reloadConversations().catch(() => undefined);
  }, [reloadConversations, snapshot.listEpoch]);

  // Boot: asegurar chat principal y restaurar el último activo.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const mainId = await ensureMainConversation();
      if (cancelled) return;
      mainConvIdRef.current = mainId;
      const saved = localStorage.getItem(ACTIVE_CHAT_KEY);
      const list = await listConversations({});
      if (cancelled) return;
      setConversations(list);
      const target =
        (saved && list.find((c) => c.id === saved)?.id) ||
        list.find((c) => !c.archivedAt)?.id ||
        mainId;
      setActiveConvId(target);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    localStorage.setItem(ACTIVE_CHAT_KEY, activeConvId);
    setActiveConversation(activeConvId);
    return () => setActiveConversation(null);
  }, [activeConvId]);

  async function newChat() {
    const id = await createConversation();
    void track("overlay.open", { overlay: "chat_new" });
    await reloadConversations();
    setActiveConvId(id);
  }

  async function toggleArchived(conv: ConversationSummary) {
    await setConversationArchived(conv.id, !conv.archivedAt);
    await reloadConversations();
    if (conv.id === activeConvId && !conv.archivedAt) {
      // Archivó el chat activo → saltar al primero visible.
      const next = conversations.find(
        (c) => !c.archivedAt && c.id !== conv.id,
      );
      if (next) setActiveConvId(next.id);
    }
  }

  // ---------- Boot por conversación ----------

  useEffect(() => {
    if (!activeConvId) return;
    let cancelled = false;
    // Restaurar el borrador del chat — navegar no pierde el prompt.
    const draft = getDraft(activeConvId);
    setText(draft?.text ?? "");
    setAttachments(draft?.attachments ?? []);
    setComposerMenu(null);
    setEditingId(null);
    setThreadReady(false);
    setBooting(true);
    nearBottomRef.current = true;
    setAwayFromBottom(false);

    void (async () => {
      try {
        const loaded = await loadSession(activeConvId);
        if (cancelled) return;

        const isMain = activeConvId === mainConvIdRef.current;
        const savedFlow = isMain ? loadFlowState() : null;
        const inProgress =
          !!savedFlow && savedFlow.step !== "menu" && savedFlow.step !== "done";
        const visible = withoutMenuFillers(loaded.messages);

        if (inProgress && savedFlow && visible.length > 0) {
          setState(savedFlow);
          return;
        }

        if (hasDataRef.current || !isMain) {
          const menu = menuState();
          setState(menu.state);
          if (isMain) saveFlowState(menu.state);
          return;
        }

        if (visible.length > 0 && savedFlow) {
          setState(savedFlow);
          return;
        }

        // Primer arranque sin datos: onboarding scripted en el chat principal.
        const boot = initialOnboarding();
        setState(boot.state);
        saveFlowState(boot.state);
        void track("onboarding.started", { act: "persona" });
        void track("onboarding.act_started", { act: "persona" });
        await appendToSession(activeConvId, boot.messages);
      } catch {
        const menu = menuState();
        setState(menu.state);
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeConvId]);

  useEffect(() => {
    setModel(loadSelectedModel());
  }, [connectionsEpoch]);

  // Acto 2: al guardar Conexiones, el chat reacciona solo — el usuario no
  // tiene que contarle lo que acaba de hacer.
  useEffect(() => {
    if (booting || busy || !state || !activeConvId) return;
    if (state.step !== "llm_ask" && state.step !== "llm_wait") return;
    if (!hasUsableLlm()) return;
    void (async () => {
      setBusyAction(true);
      try {
        void track("onboarding.act_completed", { act: "agent" });
        void track("onboarding.act_started", { act: "foto" });
        const next = llmConnectedResult();
        setState(next.state);
        persistFlow(next.state);
        await appendToSession(activeConvId, next.messages);
      } finally {
        setBusyAction(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionsEpoch, booting, busy, state?.step, activeConvId]);

  // Entidades referenciables con "@": cuentas, deudas y suscripciones.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [accounts, debts, subs] = await Promise.all([
        listBankAccounts(),
        listActiveDebts(),
        listActiveSubscriptions(),
      ]);
      if (cancelled) return;
      const items: MentionItem[] = [];
      for (const a of accounts) {
        const base = a.label ? `${a.institution} ${a.label}` : a.institution;
        items.push({ id: a.id, label: base, kind: "cuenta" });
        for (const inst of a.instruments) {
          items.push({
            id: inst.id,
            label: `${a.institution} · ${inst.label}`,
            kind: inst.kind === "credit" ? "tarjeta" : "cuenta",
          });
        }
      }
      for (const d of debts) items.push({ id: d.id, label: d.label, kind: "deuda" });
      for (const s of subs) {
        items.push({ id: s.id, label: s.label, kind: "suscripción" });
      }
      // Etiquetas duplicadas (ej. deuda sincronizada con la tarjeta) — una vez.
      const seen = new Set<string>();
      setMentionItems(
        items.filter((it) => {
          const key = it.label.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
      );
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeConvId]);

  // Recomendaciones citadas por mensajes — cargar las que falten.
  const recIdsKey = useMemo(
    () =>
      (session?.messages ?? [])
        .flatMap((m) => m.meta?.recommendationIds ?? [])
        .join(","),
    [session?.messages],
  );
  useEffect(() => {
    const ids = recIdsKey ? recIdsKey.split(",") : [];
    const missing = ids.filter((id) => id && !recsById[id]);
    if (missing.length === 0) return;
    void getRecommendationsByIds(missing)
      .then((recs) => {
        setRecsById((prev) => ({
          ...prev,
          ...Object.fromEntries(recs.map((r) => [r.id, r])),
        }));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recIdsKey]);

  // Turno terminado en el chat visible → marcar visto.
  useEffect(() => {
    if (activeConvId && session?.run === "done") markSeen(activeConvId);
  }, [activeConvId, session?.run]);

  // ---------- Scroll ----------

  function getScrollViewport(): HTMLElement | null {
    return (
      scrollRootRef.current?.querySelector(
        '[data-slot="scroll-area-viewport"]',
      ) ?? null
    );
  }

  const pinToBottom = useCallback(() => {
    const el = getScrollViewport();
    if (el) el.scrollTop = el.scrollHeight;
    nearBottomRef.current = true;
    setAwayFromBottom(false);
  }, []);

  const updateAwayFromBottom = useCallback(() => {
    const el = getScrollViewport();
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = gap < 80;
    nearBottomRef.current = near;
    setAwayFromBottom(!near);
  }, []);

  function goToBottom() {
    const el = getScrollViewport();
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    nearBottomRef.current = true;
    setAwayFromBottom(false);
  }

  useEffect(() => {
    if (!threadReady) return;
    const el = getScrollViewport();
    if (!el) return;
    el.addEventListener("scroll", updateAwayFromBottom, { passive: true });
    return () => el.removeEventListener("scroll", updateAwayFromBottom);
  }, [threadReady, updateAwayFromBottom]);

  useLayoutEffect(() => {
    if (booting) return;
    pinToBottom();
    setThreadReady(true);
  }, [booting, activeConvId, messages.length, pinToBottom]);

  useLayoutEffect(() => {
    if (booting || !threadReady) return;
    if (!nearBottomRef.current) return;
    pinToBottom();
  }, [messages, busy, state, booting, threadReady, pinToBottom]);

  // ---------- Seed desde la UI ----------

  useEffect(() => {
    if (booting || busy || !seed || !state || !activeConvId) return;
    onSeedConsumed();
    if (MENU_CHIP_VALUES.has(seed)) {
      void submit(seed);
    } else {
      void runLlm(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booting, seed, state, activeConvId]);

  // ---------- Acciones ----------

  function persistFlow(next: OnboardingState) {
    if (activeConvId === mainConvIdRef.current) saveFlowState(next);
  }

  async function resolvePendingChange(
    messageId: string,
    change: PendingChange,
    decision: "apply" | "dismiss",
  ) {
    if (change.status !== "pending" || busy || !activeConvId) return;
    setBusyAction(true);
    try {
      let confirmBody: string;
      let nextStatus: PendingChange["status"] =
        decision === "apply" ? "applied" : "dismissed";

      if (decision === "apply") {
        const result = await applyMutation(change.action, change.summary);
        if (!result.ok) {
          confirmBody = `No pude aplicar el cambio: ${result.error}`;
          nextStatus = "pending";
        } else {
          void track("agent.confirm", { op: change.action.op });
          confirmBody = result.message;
          onLedgerChanged();
          if (change.recommendationId) {
            await setRecommendationStatus(change.recommendationId, "accepted");
            setRecsById((prev) => {
              const cur = prev[change.recommendationId!];
              if (!cur) return prev;
              return {
                ...prev,
                [change.recommendationId!]: { ...cur, status: "accepted" },
              };
            });
          }
        }
      } else {
        void track("agent.dismiss", { op: change.action.op });
        confirmBody = "Ok, no apliqué ese cambio.";
        if (change.recommendationId) {
          await setRecommendationStatus(change.recommendationId, "dismissed");
          setRecsById((prev) => {
            const cur = prev[change.recommendationId!];
            if (!cur) return prev;
            return {
              ...prev,
              [change.recommendationId!]: { ...cur, status: "dismissed" },
            };
          });
        }
      }

      if (nextStatus !== "pending") {
        const msg = session?.messages.find((m) => m.id === messageId);
        if (msg?.meta?.pendingChanges) {
          const nextMeta = {
            ...msg.meta,
            pendingChanges: msg.meta.pendingChanges.map((c) =>
              c.id === change.id ? { ...c, status: nextStatus } : c,
            ),
          };
          await updateSessionMessageMeta(activeConvId, messageId, nextMeta);
        }
      }

      await appendToSession(activeConvId, [
        { id: crypto.randomUUID(), role: "assistant", body: confirmBody },
      ]);
    } finally {
      setBusyAction(false);
    }
  }

  async function resolveRecommendationAction(
    recId: string,
    decision: "apply" | "dismiss",
    messageId?: string,
  ) {
    const rec = recsById[recId];
    if (!rec || rec.status !== "open" || busy || !activeConvId) return;

    if (messageId) {
      const msg = session?.messages.find((m) => m.id === messageId);
      const existing = msg?.meta?.pendingChanges?.find(
        (c) => c.recommendationId === recId && c.status === "pending",
      );
      if (existing) {
        await resolvePendingChange(messageId, existing, decision);
        return;
      }
    }

    const mutation = mutationFromPayload(rec.payload);
    setBusyAction(true);
    try {
      if (decision === "dismiss") {
        void track("agent.dismiss", { source: "recommendation" });
        await setRecommendationStatus(recId, "dismissed");
        setRecsById((prev) => ({
          ...prev,
          [recId]: { ...rec, status: "dismissed" },
        }));
        await appendToSession(activeConvId, [
          {
            id: crypto.randomUUID(),
            role: "assistant",
            body: "Ok, descarté esa recomendación.",
          },
        ]);
        return;
      }

      if (mutation) {
        const result = await applyMutation(mutation, rec.summary);
        if (!result.ok) {
          await appendToSession(activeConvId, [
            {
              id: crypto.randomUUID(),
              role: "assistant",
              body: `No pude aplicar: ${result.error}`,
            },
          ]);
          return;
        }
        void track("agent.confirm", {
          op: mutation.op,
          source: "recommendation",
        });
        await setRecommendationStatus(recId, "accepted");
        setRecsById((prev) => ({
          ...prev,
          [recId]: { ...rec, status: "accepted" },
        }));
        onLedgerChanged();
        await appendToSession(activeConvId, [
          { id: crypto.randomUUID(), role: "assistant", body: result.message },
        ]);
        return;
      }

      await setRecommendationStatus(recId, "accepted");
      setRecsById((prev) => ({
        ...prev,
        [recId]: { ...rec, status: "accepted" },
      }));
    } finally {
      setBusyAction(false);
    }
  }

  /** Parsea archivos (PDF/Excel/CSV/foto) y los deja listos para el envío. */
  async function handleFiles(files: FileList | File[]) {
    const list = [...files];
    if (list.length === 0) return;
    setAttaching(true);
    try {
      for (const file of list) {
        const parsed = await parseImportFile(file);
        setAttachments((prev) => {
          const next = [...prev, attachmentFromParsed(parsed)];
          if (activeConvId) saveDraft(activeConvId, { attachments: next });
          return next;
        });
      }
    } catch (err) {
      if (activeConvId) {
        await appendToSession(activeConvId, [
          {
            id: crypto.randomUUID(),
            role: "assistant",
            body:
              err instanceof Error
                ? `No pude leer el archivo: ${err.message}`
                : "No pude leer el archivo.",
          },
        ]);
      }
    } finally {
      setAttaching(false);
    }
  }

  async function runLlm(
    userText: string,
    opts?: {
      history?: ChatMessage[];
      source?: string;
      attachments?: AgentAttachment[];
    },
  ) {
    if (!activeConvId) return;
    const seeded = SEEDED_PROMPTS[userText];
    const prompt = seeded?.prompt ?? userText;
    const displayUser = seeded?.display ?? userText;

    void track("agent.send", {
      source: opts?.source ?? (seeded ? "seed" : "text"),
      seed: seeded ? userText.slice(0, 40) : null,
      files: opts?.attachments?.length ?? 0,
    });

    setText("");
    clearDraft(activeConvId);
    await sendTurn(activeConvId, {
      prompt,
      displayUser,
      attachments: opts?.attachments,
      history: opts?.history,
    });

    if (state?.step === "menu") {
      const stay = menuState();
      setState(stay.state);
      persistFlow(stay.state);
    }
  }

  async function submit(value: string) {
    if (!state || state.inputMode === "none" || busy || booting) return;
    if (!activeConvId) return;
    const trimmed = value.trim();

    const isMenuFreeText =
      state.step === "menu" &&
      (!MENU_CHIP_VALUES.has(trimmed) || trimmed === "diagnose");

    // Con adjuntos siempre va al LLM (solo en modo libre se pueden adjuntar).
    const pending = state.step === "menu" ? attachments : [];
    if (pending.length > 0 && (isMenuFreeText || !trimmed)) {
      if (attaching) return;
      setAttachments([]);
      await runLlm(trimmed || "Te adjunto un documento. Revísalo.", {
        attachments: pending,
      });
      return;
    }

    if (!trimmed) return;

    if (isMenuFreeText) {
      // "sí/ok" no aplica mutaciones: evita el loop de confirmación por prosa.
      if (isAffirmativeConfirm(trimmed) && countOpenPendings(messages) > 0) {
        await appendToSession(activeConvId, [
          { id: crypto.randomUUID(), role: "user", body: trimmed },
          {
            id: crypto.randomUUID(),
            role: "assistant",
            body:
              "Para guardar el cambio toca Aplicar en la tarjeta de arriba (o Enter con el composer vacío). Un 'sí' en el chat no alcanza.",
          },
        ]);
        setText("");
        clearDraft(activeConvId);
        return;
      }
      await runLlm(trimmed);
      return;
    }

    if (MENU_CHIP_VALUES.has(trimmed)) {
      void track("agent.chip", { chip: trimmed });
    }

    setBusyAction(true);
    setText("");
    clearDraft(activeConvId);
    let runDiagnose = false;
    try {
      const result = await advanceOnboarding(state, trimmed);

      // Funnel del onboarding: transición de acto → evento.
      const prevAct = onboardingActIndex(state);
      const nextAct = onboardingActIndex(result.state);
      if (prevAct !== null && nextAct !== prevAct) {
        void track("onboarding.act_completed", {
          act: ONBOARDING_ACTS[prevAct]!.id,
        });
      }
      if (nextAct !== null && nextAct !== prevAct) {
        void track("onboarding.act_started", {
          act: ONBOARDING_ACTS[nextAct]!.id,
        });
      }
      if (prevAct !== null && nextAct === null && result.state.step === "menu") {
        void track("onboarding.completed", { withLlm: hasUsableLlm() });
      }

      setState(result.state);
      persistFlow(result.state);
      await appendToSession(activeConvId, result.replies);
      if (result.refreshed) onLedgerChanged();
      // Deep links del onboarding: el Sheet abre encima; el hilo no se pierde.
      if (result.openSettings) onOpenSettingsSection(result.openSettings);
      if (result.openImport) onOpenImport();
      if (result.graduate) runDiagnose = true;
    } catch (err) {
      const fail: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        body:
          err instanceof Error
            ? `Algo falló al guardar: ${err.message}`
            : "Algo falló al guardar.",
      };
      const menu = menuState("Hubo un error, pero puedes seguir ajustando.");
      setState(menu.state);
      persistFlow(menu.state);
      await appendToSession(activeConvId, [fail, ...menu.messages]);
    } finally {
      setBusyAction(false);
    }
    // Graduación con LLM: el primer diagnóstico corre solo (peak-end).
    if (runDiagnose) {
      void runLlm("diagnose", { source: "onboarding" });
    }
  }

  function startEdit(m: ChatMessage) {
    if (busy || booting) return;
    setEditingId(m.id);
    setEditText(m.body);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditText("");
  }

  /** Edita un mensaje pasado: trunca el hilo desde ahí y relanza el turno. */
  async function submitEdit(messageId: string) {
    const trimmed = editText.trim();
    if (!trimmed || busy || booting || !activeConvId) return;
    const old = session?.messages.find((m) => m.id === messageId);
    const oldAttachments = old?.meta?.attachments?.map(
      (a): AgentAttachment => ({
        id: crypto.randomUUID(),
        fileName: a.fileName,
        kind: a.kind,
        text: a.text,
      }),
    );
    setEditingId(null);
    setEditText("");
    const prior = await truncateSessionFrom(activeConvId, messageId);
    if (prior === null) return;
    await runLlm(trimmed, {
      history: prior,
      source: "edit",
      attachments: oldAttachments,
    });
  }

  /** Editar solo tiene sentido en modo libre, no a mitad de un flujo scripted. */
  const canEditMessages = !busy && !booting && state?.step === "menu";

  /** Adjuntar (clip o drop) solo en modo libre y con contexto disponible. */
  const canAttachFiles =
    !!state &&
    state.inputMode === "text" &&
    state.step === "menu" &&
    !contextFull &&
    !busy &&
    !attaching &&
    !booting;

  // ---------- Menú del composer ("/" comandos, "@" referencias) ----------

  const composerItems = useMemo(() => {
    if (!composerMenu) return [];
    const q = composerMenu.query;
    if (composerMenu.kind === "slash") {
      return SLASH_COMMANDS.filter(
        (c) =>
          (!c.needsHeroGoal || hasHeroGoal) &&
          (q === "" ||
            c.label.toLowerCase().includes(q) ||
            c.keywords.includes(q) ||
            c.id.startsWith(q)),
      );
    }
    return mentionItems
      .filter((it) => q === "" || it.label.toLowerCase().includes(q))
      .slice(0, 8);
  }, [composerMenu, mentionItems, hasHeroGoal]);

  // Labels ordenados por longitud desc. para que "@Nu Crédito" gane sobre "@Nu".
  const mentionLabels = useMemo(
    () => mentionItems.map((it) => it.label).sort((a, b) => b.length - a.length),
    [mentionItems],
  );

  useEffect(
    () => setComposerIndex(0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [composerMenu?.kind, composerMenu?.query],
  );

  function refreshComposerMenu(el: HTMLTextAreaElement) {
    if (state?.step !== "menu") {
      setComposerMenu(null);
      return;
    }
    setComposerMenu(
      detectComposerMenu(el.value, el.selectionStart ?? el.value.length),
    );
  }

  function applyMention(item: MentionItem) {
    const el = textareaRef.current;
    if (!el || !composerMenu) return;
    const caret = el.selectionStart ?? text.length;
    const inserted = `@${item.label} `;
    const next =
      text.slice(0, composerMenu.start) + inserted + text.slice(caret);
    setText(next);
    if (activeConvId) saveDraft(activeConvId, { text: next });
    setComposerMenu(null);
    const pos = composerMenu.start + inserted.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  function applyCommand(cmd: SlashCommand) {
    setComposerMenu(null);
    setText("");
    if (activeConvId) clearDraft(activeConvId);
    void submit(cmd.value);
  }

  function selectComposerItem(index: number) {
    if (!composerMenu) return;
    if (composerMenu.kind === "slash") {
      const cmd = composerItems[index] as SlashCommand | undefined;
      if (cmd) applyCommand(cmd);
    } else {
      const item = composerItems[index] as MentionItem | undefined;
      if (item) applyMention(item);
    }
  }

  const streamingBody = streamingId
    ? (messages.find((m) => m.id === streamingId)?.body ?? "")
    : "";
  const thinking =
    running && streamStatus != null && streamingBody.length === 0;

  /** Acto del onboarding en curso — dots de progreso en el header. */
  const onboardingAct = state ? onboardingActIndex(state) : null;

  // En modo libre no hay pills: los comandos viven en "/" dentro del composer.
  const displayChips = state?.step === "menu" ? [] : (state?.chips ?? []);

  const showChips =
    !!state && displayChips.length > 0 && state.inputMode !== "none";

  const canCancelAdjust =
    hasData &&
    !!state &&
    state.step !== "menu" &&
    state.step !== "done" &&
    state.inputMode !== "none" &&
    !state.chips.some((c) => c.value === "cancel" || c.value === "back");

  function cancelAdjust() {
    if (!activeConvId) return;
    const menu = menuState("Ok, cancelado. ¿Qué quieres hacer?");
    setState(menu.state);
    persistFlow(menu.state);
    void appendToSession(activeConvId, menu.messages);
  }

  // ---------- Render ----------

  const sidebar = (
    <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-background/60">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
        <p className="font-display text-lg font-semibold text-foreground">
          Chats
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          disabled={booting}
          onClick={() => void newChat()}
        >
          <Plus className="size-3.5" aria-hidden />
          Nuevo
        </Button>
      </div>
      <div className="px-4 pb-2">
        <div className="relative">
          <Search
            className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar en chats…"
            className="h-8 bg-card pl-8 text-sm"
          />
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1 px-2">
        <div className="flex flex-col gap-0.5 pb-2">
          {activeChats.length === 0 && (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              {query ? "Nada por acá con esa búsqueda." : "Sin chats aún."}
            </p>
          )}
          {activeChats.map((conv) => (
            <ChatListItem
              key={conv.id}
              conv={conv}
              active={conv.id === activeConvId}
              run={snapshot.sessions[conv.id]?.run ?? "idle"}
              hovered={hoveredConvId === conv.id}
              onHover={setHoveredConvId}
              onSelect={() => setActiveConvId(conv.id)}
              onToggleArchived={() => void toggleArchived(conv)}
            />
          ))}

          {archivedChats.length > 0 && (
            <>
              <button
                type="button"
                className="mt-2 flex cursor-pointer items-center gap-1 px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                onClick={() => setShowArchived((v) => !v)}
              >
                {showArchived ? (
                  <ChevronDown className="size-3.5" aria-hidden />
                ) : (
                  <ChevronRight className="size-3.5" aria-hidden />
                )}
                Archivados ({archivedChats.length})
              </button>
              {showArchived &&
                archivedChats.map((conv) => (
                  <ChatListItem
                    key={conv.id}
                    conv={conv}
                    active={conv.id === activeConvId}
                    run={snapshot.sessions[conv.id]?.run ?? "idle"}
                    hovered={hoveredConvId === conv.id}
                    onHover={setHoveredConvId}
                    onSelect={() => setActiveConvId(conv.id)}
                    onToggleArchived={() => void toggleArchived(conv)}
                  />
                ))}
            </>
          )}
        </div>
      </ScrollArea>
    </aside>
  );

  const thread = (
    <div ref={scrollRootRef} className="relative min-h-0 flex-1">
      {booting && (
        <p className="absolute inset-x-6 top-4 z-10 text-xs text-muted-foreground">
          Cargando…
        </p>
      )}
      <ScrollArea className="h-full">
        <div
          className={cn(
            "mx-auto flex w-full max-w-2xl flex-col gap-3 px-6 py-5",
            (!threadReady || booting) && "invisible",
          )}
        >
          {messages.length === 0 && !booting && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Pregúntame por tu foto del dinero, tus deudas o si te alcanza
              este mes.
            </p>
          )}
          {messages.map((m) => {
            const isStreaming =
              running && m.role === "assistant" && m.id === streamingId;
            if (m.role === "assistant" && m.body.length === 0) return null;
            return (
              <div key={m.id} className="flex flex-col gap-1.5">
                {m.role === "assistant" ? (
                  <>
                    <div className="px-0.5 py-1 text-sm leading-relaxed text-foreground">
                      <ChatMarkdown>{m.body}</ChatMarkdown>
                      {isStreaming && streamStatus === "writing" && (
                        <span
                          aria-hidden
                          className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-foreground/70"
                        />
                      )}
                    </div>
                    {(m.meta?.blocks?.length ?? 0) > 0 && (
                      <ChatBlocks blocks={m.meta!.blocks!} />
                    )}
                  </>
                ) : editingId === m.id ? (
                  <div className="ml-auto w-full max-w-[85%] rounded-2xl border border-border bg-card p-2">
                    <Textarea
                      autoFocus
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          cancelEdit();
                        } else if (
                          e.key === "Enter" &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          void submitEdit(m.id);
                        }
                      }}
                      className="max-h-48 min-h-9 resize-none border-none bg-transparent px-1.5 py-1 shadow-none focus-visible:ring-0"
                    />
                    <div className="mt-1.5 flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={cancelEdit}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || !editText.trim()}
                        onClick={() => void submitEdit(m.id)}
                      >
                        Enviar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="ml-auto flex max-w-[85%] items-center gap-1.5"
                    onMouseEnter={() => setHoveredMsgId(m.id)}
                    onMouseLeave={() =>
                      setHoveredMsgId((cur) => (cur === m.id ? null : cur))
                    }
                  >
                    {canEditMessages && (
                      <button
                        type="button"
                        aria-label="Editar mensaje"
                        className={cn(
                          "cursor-pointer rounded-md p-1 text-muted-foreground transition-opacity hover:bg-card hover:text-foreground focus-visible:opacity-100",
                          hoveredMsgId === m.id
                            ? "opacity-100"
                            : "pointer-events-none opacity-0",
                        )}
                        onClick={() => startEdit(m)}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </button>
                    )}
                    <div className="rounded-2xl bg-card px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      <HighlightedText value={m.body} labels={mentionLabels} />
                      {(m.meta?.attachments?.length ?? 0) > 0 && (
                        <div
                          className={cn(
                            "flex flex-wrap gap-1.5",
                            m.body && "mt-2",
                          )}
                        >
                          {m.meta?.attachments?.map((a, i) => (
                            <span
                              key={`${a.fileName}-${i}`}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-xs text-muted-foreground"
                            >
                              <Paperclip className="size-3" aria-hidden />
                              <span className="max-w-44 truncate">
                                {a.fileName}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {m.role === "assistant" &&
                  (() => {
                    const visiblePendings =
                      m.meta?.pendingChanges
                        ?.filter((c) => c.status === "pending")
                        .filter(
                          (c) =>
                            !c.recommendationId ||
                            !m.meta?.recommendationIds?.includes(
                              c.recommendationId,
                            ),
                        ) ?? [];
                    return visiblePendings.map((change, idx) => (
                      <PendingChangeCard
                        key={change.id}
                        change={change}
                        disabled={busy}
                        order={
                          visiblePendings.length > 1 ? idx + 1 : undefined
                        }
                        enterHint={latestPending?.change.id === change.id}
                        onApply={() =>
                          void resolvePendingChange(m.id, change, "apply")
                        }
                        onDismiss={() =>
                          void resolvePendingChange(m.id, change, "dismiss")
                        }
                      />
                    ));
                  })()}

                {m.role === "assistant" &&
                  m.meta?.recommendationIds?.map((rid) => {
                    const rec = recsById[rid];
                    if (!rec) return null;
                    const openWhy = !!expandedWhy[rid];
                    const actionable = !!mutationFromPayload(rec.payload);
                    const pendingTwin = m.meta?.pendingChanges?.find(
                      (c) =>
                        c.recommendationId === rid && c.status === "pending",
                    );
                    const showActions =
                      rec.status === "open" && (actionable || pendingTwin);
                    return (
                      <div
                        key={rid}
                        className="max-w-[90%] rounded-xl border border-border bg-background px-3 py-2"
                      >
                        <p className="text-sm font-medium text-foreground">
                          {rec.summary}
                        </p>
                        {rec.status !== "open" && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {rec.status === "accepted"
                              ? "Aplicada"
                              : "Descartada"}
                          </p>
                        )}
                        <button
                          type="button"
                          className="mt-1 cursor-pointer text-xs text-muted-foreground underline-offset-2 hover:underline"
                          onClick={() =>
                            setExpandedWhy((prev) => ({
                              ...prev,
                              [rid]: !prev[rid],
                            }))
                          }
                        >
                          {openWhy ? "Ocultar porqué" : "¿Por qué?"}
                        </button>
                        {openWhy && (
                          <div className="mt-1.5 text-xs leading-relaxed text-muted-foreground [&_.chat-md]:text-xs">
                            <ChatMarkdown>{rec.rationale}</ChatMarkdown>
                          </div>
                        )}
                        {showActions && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void resolveRecommendationAction(
                                  rid,
                                  "apply",
                                  m.id,
                                )
                              }
                            >
                              Aplicar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void resolveRecommendationAction(
                                  rid,
                                  "dismiss",
                                  m.id,
                                )
                              }
                            >
                              Descartar
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            );
          })}
          {thinking && <ThinkingMark />}
          {busyAction && state?.step !== "menu" && (
            <p className="text-xs text-muted-foreground">Guardando…</p>
          )}
        </div>
      </ScrollArea>
      {threadReady && awayFromBottom && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 gap-1.5 border border-border bg-background/95 shadow-[0_4px_16px_rgba(28,27,25,0.12)] backdrop-blur-sm"
          onClick={goToBottom}
        >
          <ArrowDown className="size-3.5" aria-hidden />
          Ir al final
        </Button>
      )}
    </div>
  );

  const footer = (
    <div className="shrink-0 border-t border-border bg-background">
      <div className="mx-auto w-full max-w-2xl px-6 py-4">
        {showChips && (
          <div className="mb-3 flex flex-wrap gap-2">
            {displayChips.map((chip) => (
              <Button
                key={chip.id}
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || booting}
                onClick={() => void submit(chip.value)}
              >
                {chip.label}
              </Button>
            ))}
          </div>
        )}

        {state?.inputMode === "text" && contextFull && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">
              Este chat ya usó su contexto (~
              {formatTokens(contextTokens)} tokens). Sigue en uno nuevo.
            </p>
            <Button
              type="button"
              size="sm"
              className="shrink-0 gap-1"
              onClick={() => void newChat()}
            >
              <Plus className="size-3.5" aria-hidden />
              Nuevo chat
            </Button>
          </div>
        )}

        {state?.inputMode === "text" &&
          (attachments.length > 0 || attaching) && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((a) => (
                <span
                  key={a.id}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground"
                >
                  <Paperclip
                    className="size-3 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="max-w-44 truncate">{a.fileName}</span>
                  <button
                    type="button"
                    aria-label={`Quitar ${a.fileName}`}
                    className="cursor-pointer text-muted-foreground hover:text-foreground"
                    onClick={() =>
                      setAttachments((prev) => {
                        const next = prev.filter((x) => x.id !== a.id);
                        if (activeConvId) {
                          saveDraft(activeConvId, { attachments: next });
                        }
                        return next;
                      })
                    }
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ))}
              {attaching && (
                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                  Leyendo…
                </span>
              )}
            </div>
          )}

        {state?.inputMode === "text" && (
          <form
            className="relative flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(text);
            }}
          >
            {composerMenu && composerItems.length > 0 && (
              <div className="absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-xl border border-border bg-background shadow-[0_8px_24px_rgba(28,27,25,0.14)]">
                <p className="border-b border-border px-3 py-1.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                  {composerMenu.kind === "slash"
                    ? "Comandos"
                    : "Cuentas, deudas y suscripciones"}
                </p>
                <div className="max-h-56 overflow-y-auto py-1">
                  {composerItems.map((item, i) => (
                    <button
                      key={
                        composerMenu.kind === "slash"
                          ? (item as SlashCommand).id
                          : (item as MentionItem).id
                      }
                      type="button"
                      className={cn(
                        "flex w-full cursor-pointer items-baseline justify-between gap-3 px-3 py-1.5 text-left",
                        i === composerIndex && "bg-card",
                      )}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setComposerIndex(i)}
                      onClick={() => selectComposerItem(i)}
                    >
                      {composerMenu.kind === "slash" ? (
                        <>
                          <span className="text-sm text-foreground">
                            {(item as SlashCommand).label}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {(item as SlashCommand).hint}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="truncate text-sm text-foreground">
                            {(item as MentionItem).label}
                          </span>
                          <span className="shrink-0 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {(item as MentionItem).kind}
                          </span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {state.step === "menu" && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.csv,.tsv,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.heic,.gif"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void handleFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="size-9 shrink-0 p-0 text-muted-foreground"
                  aria-label="Adjuntar documento (PDF, Excel, CSV o foto)"
                  disabled={busy || booting || attaching || contextFull}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="size-4" aria-hidden />
                </Button>
              </>
            )}
            {/*
              Highlight tipo Cursor: backdrop con el mismo texto (y métricas
              idénticas al textarea) detrás; el textarea encima escribe en
              transparente pero conserva el caret y la selección.
            */}
            <div className="relative min-w-0 flex-1">
              <div
                ref={highlightRef}
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-md border border-transparent bg-card px-3 py-2 text-base break-words whitespace-pre-wrap text-foreground md:text-sm"
              >
                <HighlightedText value={text} labels={mentionLabels} />
                {"\u200b"}
              </div>
              <Textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (activeConvId) {
                    saveDraft(activeConvId, { text: e.target.value });
                  }
                  refreshComposerMenu(e.currentTarget);
                }}
                onSelect={(e) => refreshComposerMenu(e.currentTarget)}
                onScroll={(e) => {
                  const el = highlightRef.current;
                  if (el) el.scrollTop = e.currentTarget.scrollTop;
                }}
                onBlur={() => setComposerMenu(null)}
                onKeyDown={(e) => {
                  // Navegación del menú "/" y "@" — antes del Enter que envía.
                  if (composerMenu && composerItems.length > 0) {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setComposerIndex((i) => (i + 1) % composerItems.length);
                      return;
                    }
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setComposerIndex(
                        (i) =>
                          (i - 1 + composerItems.length) % composerItems.length,
                      );
                      return;
                    }
                    if (e.key === "Enter" || e.key === "Tab") {
                      e.preventDefault();
                      selectComposerItem(composerIndex);
                      return;
                    }
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setComposerMenu(null);
                      return;
                    }
                  }
                  // Enter envía; con composer vacío aplica el cambio
                  // pendiente; Shift+Enter hace salto de línea.
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    if (
                      !text.trim() &&
                      attachments.length === 0 &&
                      latestPending
                    ) {
                      void resolvePendingChange(
                        latestPending.messageId,
                        latestPending.change,
                        "apply",
                      );
                      return;
                    }
                    void submit(text);
                  }
                }}
                placeholder={
                  contextFull
                    ? "Contexto lleno — crea un chat nuevo"
                    : state.placeholder
                }
                disabled={busy || booting || contextFull}
                autoFocus
                rows={1}
                className="relative max-h-40 min-h-9 resize-none bg-transparent py-2 text-transparent caret-foreground selection:bg-primary/25 selection:text-transparent dark:bg-transparent"
              />
            </div>
            {state.step === "menu" && (
              <ContextRing
                tokens={contextTokens}
                messageCount={messages.length}
                attachmentCount={attachmentCount}
              />
            )}
            <Button
              type="submit"
              disabled={
                busy ||
                booting ||
                attaching ||
                contextFull ||
                (!text.trim() && attachments.length === 0)
              }
            >
              Enviar
            </Button>
          </form>
        )}

        {state?.inputMode === "text" && state.step === "menu" && (
          <p className="mt-1.5 text-[10px] text-muted-foreground/70">
            Arrastra un PDF, Excel, CSV o foto ·{" "}
            <kbd className="text-muted-foreground">/</kbd> comandos ·{" "}
            <kbd className="text-muted-foreground">@</kbd> cuentas, deudas y
            suscripciones · Shift+Enter salto de línea
          </p>
        )}

        {canCancelAdjust && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 w-full text-muted-foreground"
            disabled={busy || booting}
            onClick={cancelAdjust}
          >
            Cancelar
          </Button>
        )}

        {state?.inputMode === "chips" && showChips && (
          <p className="text-xs text-muted-foreground">
            Elige una opción arriba.
          </p>
        )}

        {state &&
          state.inputMode !== "none" &&
          !showChips &&
          state.inputMode !== "text" && (
            <Button
              className="w-full"
              variant="secondary"
              onClick={() => {
                if (!activeConvId) return;
                const menu = menuState("Volvamos al menú.");
                setState(menu.state);
                persistFlow(menu.state);
                void appendToSession(activeConvId, menu.messages);
              }}
            >
              Volver al menú
            </Button>
          )}
      </div>
    </div>
  );

  return (
    <div className="relative z-10 flex h-full min-h-0 flex-1">
      {sidebar}
      <section
        aria-label="Agente"
        className="relative flex min-w-0 flex-1 flex-col bg-background"
        onDragEnter={(e) => {
          if (!canAttachFiles) return;
          if (!Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => {
          if (!canAttachFiles) return;
          if (!Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepth.current = 0;
          setDragging(false);
          if (!canAttachFiles) return;
          if (e.dataTransfer.files.length > 0) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
      >
        {dragging && (
          <div
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-background/80 backdrop-blur-sm"
            aria-hidden
          >
            <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/50 bg-background px-12 py-9 shadow-[0_8px_32px_rgba(28,27,25,0.12)]">
              <FileUp className="size-6 text-primary" aria-hidden />
              <p className="text-sm font-medium text-foreground">
                Suelta para adjuntar
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, Excel, CSV o foto
              </p>
            </div>
          </div>
        )}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-6 py-3">
          <div className="min-w-0">
            <p className="truncate font-display text-base font-semibold text-foreground">
              {activeConv?.title ?? "Agente"}
            </p>
            {onboardingAct != null && !running ? (
              <div
                className="mt-1 flex items-center gap-2"
                role="progressbar"
                aria-valuemin={1}
                aria-valuemax={ONBOARDING_ACTS.length}
                aria-valuenow={onboardingAct + 1}
                aria-label={`Configuración inicial — ${ONBOARDING_ACTS[onboardingAct]!.label}`}
              >
                <div className="flex items-center gap-1" aria-hidden>
                  {ONBOARDING_ACTS.map((act, i) => (
                    <span
                      key={act.id}
                      className={cn(
                        "h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none",
                        i === onboardingAct
                          ? "w-4 bg-primary"
                          : i < onboardingAct
                            ? "w-1.5 bg-primary/40"
                            : "w-1.5 bg-border",
                      )}
                    />
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">
                  {ONBOARDING_ACTS[onboardingAct]!.label}
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {running
                  ? streamStatus === "tools"
                    ? "Consultando tu foto…"
                    : "Escribiendo…"
                  : "Diagnóstico y captura mínima — una pregunta a la vez."}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ModelPicker
              key={connectionsEpoch}
              locked={busy || booting}
              value={model}
              onChange={setModel}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={onOpenSettings}
            >
              {hasUsableLlm() ? "Ajustes" : "Conectar API"}
            </Button>
          </div>
        </div>
        {thread}
        {footer}
      </section>
    </div>
  );
}

function ChatListItem({
  conv,
  active,
  run,
  hovered,
  onHover,
  onSelect,
  onToggleArchived,
}: {
  conv: ConversationSummary;
  active: boolean;
  run: "idle" | "running" | "done";
  hovered: boolean;
  onHover: (id: string | null) => void;
  onSelect: () => void;
  onToggleArchived: () => void;
}) {
  const archived = !!conv.archivedAt;
  return (
    <div
      className={cn(
        "flex items-center gap-1 rounded-lg pr-1",
        active ? "bg-primary/10" : hovered && "bg-card",
      )}
      onMouseEnter={() => onHover(conv.id)}
      onMouseLeave={() => onHover(null)}
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onSelect}
      >
        <span className="flex items-center gap-1.5">
          {run === "running" && (
            <Loader2
              className="size-3 shrink-0 animate-spin text-primary"
              aria-label="Respondiendo"
            />
          )}
          {run === "done" && (
            <span
              className="size-1.5 shrink-0 rounded-full bg-primary"
              aria-label="Respuesta lista"
            />
          )}
          <span
            className={cn(
              "truncate text-sm",
              active ? "font-medium text-foreground" : "text-foreground/90",
              archived && "text-muted-foreground",
            )}
          >
            {conv.title}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="shrink-0">{formatWhen(conv.lastAt)}</span>
          {conv.lastBody && (
            <span className="truncate">· {conv.lastBody}</span>
          )}
        </span>
      </button>
      <button
        type="button"
        aria-label={archived ? "Desarchivar chat" : "Archivar chat"}
        title={archived ? "Desarchivar" : "Archivar"}
        className={cn(
          "cursor-pointer rounded-md p-1.5 text-muted-foreground transition-opacity hover:bg-background hover:text-foreground",
          hovered ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={onToggleArchived}
      >
        {archived ? (
          <ArchiveRestore className="size-3.5" aria-hidden />
        ) : (
          <Archive className="size-3.5" aria-hidden />
        )}
      </button>
    </div>
  );
}
