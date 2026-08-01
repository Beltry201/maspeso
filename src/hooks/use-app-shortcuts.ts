import { useEffect } from "react";
import type { AppView } from "@/components/app-rail";
import { eventMatchesMod, isTypingTarget } from "@/lib/shortcuts";

type Handlers = {
  onToggleAgent: () => void;
  onNavigate: (view: AppView) => void;
  onImport: () => void;
  onManualEntry: () => void;
  onSettings: () => void;
  /** Si true, no dispara (p.ej. modal de app abierto). */
  blocked?: boolean;
};

/** Atajos globales: ⌘B agente, ⌘1–8 vistas, ⌘I extracto, ⌘N registrar, ⌘, ajustes. */
export function useAppShortcuts(handlers: Handlers) {
  const {
    onToggleAgent,
    onNavigate,
    onImport,
    onManualEntry,
    onSettings,
    blocked = false,
  } = handlers;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.shiftKey) return;
      if (!eventMatchesMod(e)) return;

      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

      // ⌘B siempre togglea el agente (aunque el foco esté en el input del chat).
      if (key === "b") {
        e.preventDefault();
        onToggleAgent();
        return;
      }

      if (isTypingTarget(e.target)) return;
      if (blocked) return;

      switch (key) {
        case "1":
          e.preventDefault();
          onNavigate("foto");
          break;
        case "2":
          e.preventDefault();
          onNavigate("movimiento");
          break;
        case "3":
          e.preventDefault();
          onNavigate("metas");
          break;
        case "4":
          e.preventDefault();
          onNavigate("plan");
          break;
        case "5":
          e.preventDefault();
          onNavigate("calendario");
          break;
        case "6":
          e.preventDefault();
          onNavigate("obligaciones");
          break;
        case "7":
          e.preventDefault();
          onNavigate("ingresos");
          break;
        case "8":
          e.preventDefault();
          onNavigate("inversiones");
          break;
        case "i":
          e.preventDefault();
          onImport();
          break;
        case "n":
          e.preventDefault();
          onManualEntry();
          break;
        case ",":
          e.preventDefault();
          onSettings();
          break;
        default:
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    onToggleAgent,
    onNavigate,
    onImport,
    onManualEntry,
    onSettings,
    blocked,
  ]);
}
