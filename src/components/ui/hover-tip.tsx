import * as React from "react";
import { createPortal } from "react-dom";
import type { Placement } from "@floating-ui/dom";

import { fitFloating } from "@/lib/fit-floating";
import { cn } from "@/lib/utils";

type HoverTipProps = {
  content: React.ReactNode;
  children: React.ReactNode;
  /** Preferencia inicial; flip/shift la reubican si no cabe. */
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  /** Clases del wrapper ancla (p. ej. `min-w-0 flex-1` en charts). */
  className?: string;
  /** Clases del tip flotante. */
  tipClassName?: string;
  gap?: number;
  delayMs?: number;
};

function toPlacement(
  side: NonNullable<HoverTipProps["side"]>,
  align: NonNullable<HoverTipProps["align"]>,
): Placement {
  if (align === "center") return side;
  return `${side}-${align}`;
}

/**
 * Tip de hover que siempre queda dentro del viewport (portal + flip/shift).
 * Preferir esto a tips con `absolute bottom-full` / CSS group-hover.
 */
export function HoverTip({
  content,
  children,
  side = "top",
  align = "center",
  className,
  tipClassName,
  gap = 6,
  delayMs = 80,
}: HoverTipProps) {
  const triggerRef = React.useRef<HTMLDivElement | null>(null);
  const tipRef = React.useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const delayRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDelay = () => {
    if (delayRef.current != null) {
      clearTimeout(delayRef.current);
      delayRef.current = null;
    }
  };

  const show = () => {
    clearDelay();
    delayRef.current = setTimeout(() => setOpen(true), delayMs);
  };

  const hide = () => {
    clearDelay();
    setOpen(false);
    setReady(false);
  };

  React.useEffect(() => () => clearDelay(), []);

  React.useLayoutEffect(() => {
    if (!open) return;
    const reference = triggerRef.current;
    const floating = tipRef.current;
    if (!reference || !floating) return;

    const ac = new AbortController();
    const cleanup = fitFloating(reference, floating, {
      placement: toPlacement(side, align),
      gap,
      signal: ac.signal,
      onPositioned: () => setReady(true),
    });
    return () => {
      ac.abort();
      cleanup();
    };
  }, [open, side, align, gap, content]);

  return (
    <>
      <div
        ref={triggerRef}
        className={cn(className)}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {children}
      </div>
      {open &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            className={cn(
              "pointer-events-none z-50 w-max max-w-[min(18rem,calc(100vw-1rem))] rounded-xl border border-border bg-background px-3 py-2.5 text-xs text-foreground shadow-[0_8px_24px_rgba(28,27,25,0.12)]",
              tipClassName,
            )}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              opacity: ready ? 1 : 0,
            }}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
