import { useEffect } from "react";
import type { AppView } from "@/components/app-rail";
import { eventMatchesMod, isTypingTarget } from "@/lib/shortcuts";

type Handlers = {
  onToggleAgent: () => void;
  onNavigate: (view: AppView) => void;
  onImport: () => void;
  onManualEntry: () => void;
  onConnections: () => void;
  /** Si true, no dispara (p.ej. modal de app abierto). */
  blocked?: boolean;
};

/** Atajos globales: ⌘B agente, ⌘1–4 vistas, ⌘I extracto, ⌘N registrar, ⌘, conexiones. */
export function useAppShortcuts(handlers: Handlers) {
  const {
    onToggleAgent,
    onNavigate,
    onImport,
    onManualEntry,
    onConnections,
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
          onNavigate("obligaciones");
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
          onConnections();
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
    onConnections,
    blocked,
  ]);
}
