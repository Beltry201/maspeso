/** Sigue el modo del sistema (macOS / Windows / etc.). Sin override manual. */

function apply(isDark: boolean) {
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

/** Aplica el esquema actual y escucha cambios del SO. */
export function syncSystemTheme(): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  apply(mq.matches);

  const onChange = (e: MediaQueryListEvent) => apply(e.matches);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
