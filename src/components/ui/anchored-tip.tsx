import * as React from "react";
import { createPortal } from "react-dom";
import {
  autoUpdate,
  computePosition,
  type Placement,
  type VirtualElement,
} from "@floating-ui/dom";

import { floatingMiddleware } from "@/lib/fit-floating";
import { cn } from "@/lib/utils";

/** Convierte un punto del viewBox SVG a coordenadas de viewport. */
export function svgPointScreenRect(
  svg: SVGSVGElement,
  svgX: number,
  svgY: number,
): { x: number; y: number; width: number; height: number } | null {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = new DOMPoint(svgX, svgY).matrixTransform(ctm);
  return { x: pt.x, y: pt.y, width: 0, height: 0 };
}

type AnchoredTipProps = {
  open: boolean;
  svgRef: React.RefObject<SVGSVGElement | null>;
  /** Coordenadas en el viewBox del SVG. */
  svgX: number;
  svgY: number;
  children: React.ReactNode;
  placement?: Placement;
  gap?: number;
  className?: string;
};

/**
 * Tip posicionado con portal + flip/shift respecto a un punto del SVG.
 * Se reubica si no cabe en el viewport.
 */
export function AnchoredTip({
  open,
  svgRef,
  svgX,
  svgY,
  children,
  placement = "top",
  gap = 8,
  className,
}: AnchoredTipProps) {
  const tipRef = React.useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = React.useState(false);

  React.useLayoutEffect(() => {
    if (!open) {
      setReady(false);
      return;
    }
    const floating = tipRef.current;
    const svg = svgRef.current;
    if (!floating || !svg) return;

    const reference: VirtualElement = {
      getBoundingClientRect() {
        const r = svgPointScreenRect(svg, svgX, svgY);
        if (!r) {
          return {
            x: 0,
            y: 0,
            top: 0,
            left: 0,
            bottom: 0,
            right: 0,
            width: 0,
            height: 0,
          } as DOMRect;
        }
        return {
          x: r.x,
          y: r.y,
          top: r.y,
          left: r.x,
          bottom: r.y + r.height,
          right: r.x + r.width,
          width: r.width,
          height: r.height,
        } as DOMRect;
      },
    };

    const middleware = floatingMiddleware(gap);
    const update = () => {
      void computePosition(reference, floating, {
        placement,
        middleware,
        strategy: "fixed",
      }).then(({ x, y }) => {
        Object.assign(floating.style, {
          position: "fixed",
          left: `${x}px`,
          top: `${y}px`,
          transform: "none",
        });
        setReady(true);
      });
    };

    return autoUpdate(reference, floating, update);
  }, [open, svgRef, svgX, svgY, placement, gap, children]);

  if (!open) return null;

  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      className={cn(
        "pointer-events-none z-50 w-max max-w-[min(18rem,calc(100vw-1rem))] rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground shadow-[0_4px_16px_rgba(28,27,25,0.1)]",
        className,
      )}
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        opacity: ready ? 1 : 0,
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
