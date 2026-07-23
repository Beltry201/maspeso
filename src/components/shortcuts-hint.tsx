import { useEffect, useState } from "react";
import {
  APP_SHORTCUTS,
  formatShortcut,
  isMacPlatform,
  modSymbol,
} from "@/lib/shortcuts";

/**
 * Lista de atajos: visible al mantener ⌘ (Mac) o Ctrl.
 * No queda fija sobre la Foto — evita chocar con el contenido.
 */
export function ShortcutsHint() {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const isMod = (e: KeyboardEvent) =>
      isMacPlatform() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isMod(e)) setHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!isMod(e)) setHeld(false);
    };
    const onBlur = () => setHeld(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return (
    <>
      {/* Pista permanente, mínima */}
      <p
        className="pointer-events-none fixed bottom-4 left-[4.25rem] z-10 text-[10px] tracking-wide text-muted-foreground/50"
        aria-hidden={!held}
      >
        {held ? null : `Mantén ${modSymbol()} para atajos`}
      </p>

      {held && (
        <aside
          aria-label="Atajos de teclado"
          className="pointer-events-none fixed bottom-4 left-[4.25rem] z-30 max-w-[12rem] rounded-lg border border-border bg-background/95 px-3 py-2.5 text-[11px] leading-relaxed shadow-[0_4px_16px_rgba(28,27,25,0.1)] backdrop-blur-sm"
        >
          <ul className="flex flex-col gap-1">
            {APP_SHORTCUTS.map((s) => (
              <li key={s.key} className="flex items-baseline gap-2">
                <kbd className="tabular shrink-0 text-muted-foreground">
                  {formatShortcut(s.key, s.withMod !== false)}
                </kbd>
                <span className="text-foreground/80">{s.label}</span>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </>
  );
}
