import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ensureFotoBriefing,
  type FotoBriefing,
  type FotoBriefingItemKind,
} from "@/lib/agent/foto-briefing";
import { cn } from "@/lib/utils";
import type { MoneyPicture } from "@/lib/types";

const COLLAPSED_KEY = "maspeso.foto-briefing.collapsed";

const KIND_META: Record<
  FotoBriefingItemKind,
  { icon: typeof CircleAlert; className: string; label: string }
> = {
  alert: { icon: CircleAlert, className: "text-warning", label: "Alerta" },
  opportunity: {
    icon: TrendingUp,
    className: "text-primary",
    label: "Oportunidad",
  },
  action: {
    icon: Sparkles,
    className: "text-muted-foreground",
    label: "Acción",
  },
};

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function saveCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function timeLabel(iso: string): string {
  const then = Date.parse(iso);
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (mins < 1) return "ahora";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
  }).format(then);
}

/** Carga/revalida el briefing; `picture` cambia de identidad en cada refresh del ledger. */
export function useFotoBriefing(picture: MoneyPicture) {
  const [briefing, setBriefing] = useState<FotoBriefing | null>(null);
  const [loading, setLoading] = useState(true);

  /** Solo cuenta la última carga: una respuesta vieja no pisa a la nueva. */
  const latest = useRef(0);

  const load = useCallback(async (force: boolean) => {
    const id = ++latest.current;
    const isLatest = () => id === latest.current;
    setLoading(true);
    let next: FotoBriefing | null = null;
    try {
      next = await ensureFotoBriefing({
        force,
        onStale: (cached) => {
          if (isLatest()) setBriefing(cached);
        },
      });
    } catch {
      /* sin briefing */
    }
    if (!isLatest()) return;
    setBriefing(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load, picture]);

  const refresh = useCallback(() => {
    void load(true);
  }, [load]);

  return { briefing, loading, refresh };
}

type Props = {
  briefing: FotoBriefing | null;
  loading: boolean;
  onRefresh: () => void;
  onSeed: (seed: string) => void;
};

/**
 * Firma de la Foto: el asesor lee tus números y te dice qué mover.
 * Colapsable — ocultar el detalle; el headline sigue visible.
 */
export function FotoBriefingBlock({
  briefing,
  loading,
  onRefresh,
  onSeed,
}: Props) {
  const [collapsed, setCollapsed] = useState(loadCollapsed);

  const toggle = () => {
    setCollapsed((c) => {
      const next = !c;
      saveCollapsed(next);
      return next;
    });
  };

  return (
    <section
      aria-label="Briefing del agente"
      className="rounded-2xl border border-primary/20 bg-card/60 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          className="group min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-primary">
            El agente dice
            <ChevronDown
              className={cn(
                "size-3.5 text-primary/70 transition-transform duration-200",
                collapsed && "-rotate-90",
              )}
              aria-hidden
            />
          </p>
          {collapsed && briefing && !loading && (
            <p className="mt-1.5 line-clamp-2 font-display text-base font-semibold leading-snug text-foreground">
              {briefing.headline}
            </p>
          )}
          {collapsed && loading && !briefing && (
            <Skeleton className="mt-2 h-5 w-4/5" />
          )}
        </button>

        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          {briefing && !loading && !collapsed && (
            <span className="text-[11px] text-muted-foreground">
              {briefing.source === "local"
                ? "sin modelo · lectura local"
                : timeLabel(briefing.generatedAt)}
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="size-7 p-0 text-muted-foreground"
            aria-label="Actualizar briefing"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw
              className={cn("size-3.5", loading && "animate-spin")}
              aria-hidden
            />
          </Button>
        </div>
      </div>

      {!collapsed && (
        <>
          {loading && !briefing ? (
            <div className="mt-3 flex flex-col gap-2.5">
              <Skeleton className="h-6 w-4/5" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : !briefing ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No pude armar el briefing. Reintenta o abre el agente.
            </p>
          ) : (
            <>
              <p className="mt-2 font-display text-lg font-semibold leading-snug text-foreground">
                {briefing.headline}
              </p>
              <ul className="mt-4 flex flex-col">
                {briefing.items.map((item, i) => {
                  const meta = KIND_META[item.kind];
                  const Icon = meta.icon;
                  const content = (
                    <>
                      <Icon
                        className={cn(
                          "mt-0.5 size-4 shrink-0",
                          meta.className,
                        )}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">
                          {item.detail}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={`${item.kind}-${i}`}>
                      {item.seed ? (
                        <button
                          type="button"
                          onClick={() => onSeed(item.seed!)}
                          className="group flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-background/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {content}
                          <ChevronRight
                            className="mt-1 size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                            aria-hidden
                          />
                        </button>
                      ) : (
                        <div className="flex w-full items-start gap-3 px-2 py-2">
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
