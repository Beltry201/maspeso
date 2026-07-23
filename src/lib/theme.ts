/** Preferencia de tema: override manual o seguir el SO. */

export type ThemePreference = "system" | "light" | "dark";

const THEME_KEY = "maspeso.theme";

function apply(isDark: boolean) {
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

export function loadThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    /* ignore */
  }
  return "system";
}

export function saveThemePreference(pref: ThemePreference): void {
  localStorage.setItem(THEME_KEY, pref);
  applyThemePreference(pref);
}

function resolveDark(pref: ThemePreference): boolean {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyThemePreference(pref: ThemePreference = loadThemePreference()): void {
  apply(resolveDark(pref));
}

/** Aplica la preferencia guardada y escucha cambios del SO si es "system". */
export function syncSystemTheme(): () => void {
  applyThemePreference();

  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (loadThemePreference() === "system") apply(mq.matches);
  };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
