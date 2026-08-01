import {
  CalendarClock,
  CalendarDays,
  ChartColumn,
  MessageCircle,
  Settings,
  Target,
  Upload,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { useChatSessions } from "@/lib/agent/chat-sessions";
import { formatShortcut } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

export type AppView =
  | "landing"
  | "foto"
  | "movimiento"
  | "metas"
  | "plan"
  | "calendario"
  | "obligaciones"
  | "ingresos"
  | "inversiones"
  | "chat";

const NAV_ITEMS: {
  view: AppView;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}[] = [
  { view: "foto", label: "Foto", icon: Wallet, shortcut: "1" },
  { view: "movimiento", label: "Movimiento", icon: ChartColumn, shortcut: "2" },
  { view: "metas", label: "Metas", icon: Target, shortcut: "3" },
  { view: "plan", label: "Plan", icon: CalendarClock, shortcut: "4" },
  { view: "calendario", label: "Calendario", icon: CalendarDays, shortcut: "5" },
];

type Props = {
  active: AppView;
  onNavigate: (view: AppView) => void;
  onImport: () => void;
  onOpenSettings: () => void;
};

export function AppRail({
  active,
  onNavigate,
  onImport,
  onOpenSettings,
}: Props) {
  const { sessions } = useChatSessions();
  const chatRunning = Object.values(sessions).some(
    (s) => s.run === "running",
  );
  const chatDone = Object.values(sessions).some((s) => s.run === "done");

  return (
    <nav
      aria-label="Navegación principal"
      className="relative z-10 flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border bg-background/60 py-4"
    >
      <div className="mb-3">
        <RailButton
          label="Inicio"
          active={active === "landing"}
          analyticsId="rail.landing"
          onClick={() => onNavigate("landing")}
        >
          <img
            src={`${import.meta.env.BASE_URL}logo.svg`}
            alt=""
            width={32}
            height={32}
            className="size-8"
            draggable={false}
          />
        </RailButton>
      </div>

      {NAV_ITEMS.map(({ view, label, icon: Icon, shortcut }) => (
        <RailButton
          key={view}
          label={`${label} (${formatShortcut(shortcut)})`}
          active={active === view}
          analyticsId={`rail.${view}`}
          onClick={() => onNavigate(view)}
        >
          <Icon className="size-4.5" aria-hidden />
        </RailButton>
      ))}

      <Separator className="my-2 w-8 bg-border" />

      <RailButton
        label={`Chat con el agente (${formatShortcut("b")})`}
        active={active === "chat"}
        analyticsId="rail.agent"
        onClick={() => onNavigate("chat")}
      >
        <span className="relative">
          <MessageCircle className="size-4.5" aria-hidden />
          {(chatRunning || chatDone) && (
            <span
              aria-hidden
              className={cn(
                "absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background",
                chatRunning && "animate-pulse",
              )}
            />
          )}
        </span>
      </RailButton>

      <div className="mt-auto flex flex-col items-center gap-1">
        <RailButton
          label={`Traer extracto (${formatShortcut("i")})`}
          analyticsId="rail.import"
          onClick={onImport}
        >
          <Upload className="size-4.5" aria-hidden />
        </RailButton>
        <RailButton
          label={`Ajustes (${formatShortcut(",")})`}
          analyticsId="rail.settings"
          onClick={onOpenSettings}
        >
          <Settings className="size-4.5" aria-hidden />
        </RailButton>
      </div>
    </nav>
  );
}

function RailButton({
  label,
  active = false,
  analyticsId,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  analyticsId?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      data-analytics={analyticsId}
      data-analytics-surface="rail"
      onClick={onClick}
      className={cn(
        "flex size-10 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-card hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
