import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  type Placement,
} from "@floating-ui/dom";

const VIEWPORT_PADDING = 8;

/** Middleware estándar: offset → flip → shift para no salir del viewport. */
export function floatingMiddleware(gap = 6) {
  return [
    offset(gap),
    flip({ padding: VIEWPORT_PADDING, fallbackStrategy: "bestFit" }),
    shift({ padding: VIEWPORT_PADDING }),
  ];
}

export type FitFloatingOpts = {
  placement?: Placement;
  gap?: number;
  /** signal opcional para cancelar el autoUpdate al desmontar */
  signal?: AbortSignal;
  onPositioned?: () => void;
};

/**
 * Ancla `floating` a `reference` y lo mantiene dentro del viewport
 * mientras ambos existan. Devuelve cleanup.
 */
export function fitFloating(
  reference: Element,
  floating: HTMLElement,
  opts: FitFloatingOpts = {},
): () => void {
  const { placement = "top", gap = 6, signal, onPositioned } = opts;
  const middleware = floatingMiddleware(gap);

  const update = () => {
    void computePosition(reference, floating, {
      placement,
      middleware,
      strategy: "fixed",
    }).then(({ x, y, placement: placed }) => {
      if (signal?.aborted) return;
      Object.assign(floating.style, {
        position: "fixed",
        left: `${x}px`,
        top: `${y}px`,
        transform: "none",
      });
      floating.dataset.side = placed.split("-")[0] ?? placed;
      onPositioned?.();
    });
  };

  const cleanup = autoUpdate(reference, floating, update);
  if (signal) {
    signal.addEventListener("abort", cleanup, { once: true });
  }
  return cleanup;
}
