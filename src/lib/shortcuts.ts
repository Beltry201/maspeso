/** Atajos globales de Maspeso. ⌘ en Mac, Ctrl en otros. */

export type ShortcutMod = "meta" | "ctrl";

export type AppShortcut = {
  /** Letra o dígito en minúscula. */
  key: string;
  label: string;
  /** Solo con modificador (⌘/Ctrl). */
  withMod?: boolean;
};

export const APP_SHORTCUTS: AppShortcut[] = [
  { key: "b", label: "Ir al chat / volver", withMod: true },
  { key: "1", label: "Foto", withMod: true },
  { key: "2", label: "Movimiento", withMod: true },
  { key: "3", label: "Metas", withMod: true },
  { key: "4", label: "Plan", withMod: true },
  { key: "5", label: "Calendario", withMod: true },
  { key: "6", label: "Obligaciones", withMod: true },
  { key: "7", label: "Ingresos", withMod: true },
  { key: "8", label: "Inversiones", withMod: true },
  { key: "i", label: "Traer extracto", withMod: true },
  { key: "n", label: "Registrar movimiento", withMod: true },
  { key: ",", label: "Ajustes", withMod: true },
];

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return true;
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
}

export function modSymbol(): string {
  return isMacPlatform() ? "⌘" : "Ctrl";
}

export function formatShortcut(key: string, withMod = true): string {
  const k = key === "," ? "," : key.toUpperCase();
  return withMod ? `${modSymbol()}${k}` : k;
}

/** True si el foco está en un campo donde el atajo no debe disparar. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return !!target.closest('[contenteditable="true"], [role="textbox"]');
}

export function eventMatchesMod(e: KeyboardEvent): boolean {
  return isMacPlatform() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
