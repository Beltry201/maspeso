import { APP_SHORTCUTS, formatShortcut } from "@/lib/shortcuts";

/** Hint sutil de atajos — esquina inferior del main (foto). */
export function ShortcutsHint() {
  return (
    <aside
      aria-label="Atajos de teclado"
      className="pointer-events-none select-none text-[10px] leading-relaxed tracking-wide text-muted-foreground/55"
    >
      <ul className="flex flex-col gap-0.5">
        {APP_SHORTCUTS.map((s) => (
          <li key={s.key} className="flex items-baseline gap-2">
            <kbd className="tabular text-muted-foreground/70">
              {formatShortcut(s.key, s.withMod !== false)}
            </kbd>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
