import {
  ChartColumn,
  MessageCircle,
  Settings,
  Target,
  Upload,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { formatShortcut } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

export type AppView =
  | "foto"
  | "movimiento"
  | "metas"
  | "obligaciones"
  | "ingresos";

const NAV_ITEMS: {
  view: AppView;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}[] = [
  { view: "foto", label: "Foto", icon: Wallet, shortcut: "1" },
  { view: "movimiento", label: "Movimiento", icon: ChartColumn, shortcut: "2" },
  { view: "metas", label: "Metas", icon: Target, shortcut: "3" },
];

type Props = {
  active: AppView;
  onNavigate: (view: AppView) => void;
  agentOpen: boolean;
  onToggleAgent: () => void;
  onImport: () => void;
  onOpenSettings: () => void;
};

export function AppRail({
  active,
  onNavigate,
  agentOpen,
  onToggleAgent,
  onImport,
  onOpenSettings,
}: Props) {
  return (
    <nav
      aria-label="Navegación principal"
      className="relative z-10 flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border bg-background/60 py-4"
    >
      <div
        aria-hidden
        title="Maspeso"
        className="mb-3 flex size-8 items-center justify-center rounded-lg bg-primary font-display text-sm font-semibold text-primary-foreground"
      >
        M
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
        label={
          agentOpen
            ? `Cerrar agente (${formatShortcut("b")})`
            : `Hablar con el agente (${formatShortcut("b")})`
        }
        active={agentOpen}
        analyticsId="rail.agent"
        onClick={onToggleAgent}
      >
        <MessageCircle className="size-4.5" aria-hidden />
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
