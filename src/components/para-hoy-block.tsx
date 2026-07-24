import { Bell, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  actOnAlert,
  dismissAlert,
  listDueActiveAlerts,
  type Alert,
} from "@/lib/alerts";
import { cn } from "@/lib/utils";

type Props = {
  /** Bump para refrescar (ledger/intercept epoch). */
  epoch: number;
  onOpen: (alert: Alert) => void;
};

/**
 * Cola durable "Para hoy" — distinta del briefing LLM.
 */
export function ParaHoyBlock({ epoch, onOpen }: Props) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [collapsed, setCollapsed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const due = await listDueActiveAlerts();
      setAlerts(due);
    } catch {
      setAlerts([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, epoch]);

  if (alerts.length === 0) return null;

  return (
    <div className="rounded-lg border border-border/80 bg-card/40">
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="size-3.5 shrink-0 text-warning" aria-hidden />
        <span className="text-sm font-medium text-foreground">
          Para hoy
        </span>
        <span className="tabular text-xs text-muted-foreground">
          {alerts.length}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          {collapsed ? "Mostrar" : "Ocultar"}
        </span>
      </button>

      {!collapsed && (
        <ul className="border-t border-border/60 divide-y divide-border/60">
          {alerts.map((a) => (
            <li
              key={a.id}
              className={cn(
                "flex items-start gap-2 px-3 py-2.5",
                a.priority === "high" && "bg-warning/5",
              )}
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                onClick={() => {
                  void actOnAlert(a.id).then(() => {
                    onOpen(a);
                    void refresh();
                  });
                }}
              >
                <p className="text-sm font-medium text-foreground leading-snug">
                  {a.title}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground leading-snug">
                  {a.body}
                </p>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 shrink-0 text-muted-foreground"
                aria-label="Descartar"
                onClick={() => {
                  void dismissAlert(a.id).then(refresh);
                }}
              >
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
