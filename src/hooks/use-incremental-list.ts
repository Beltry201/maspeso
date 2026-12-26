import { useEffect, useRef, useState } from "react";

/** Contenedor que hace scroll: `rootMargin` solo cuenta respecto a él. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * Dibuja una lista larga por tramos: arranca con `step` filas y agrega más
 * cuando `sentinelRef` se acerca a la pantalla.
 */
export function useIncrementalList<T>(items: readonly T[], step: number) {
  const [limit, setLimit] = useState(step);
  const sentinelRef = useRef<HTMLButtonElement>(null);
  const remaining = Math.max(0, items.length - limit);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || remaining === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + step);
      },
      { root: scrollParent(el), rootMargin: "600px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [remaining, step]);

  return {
    visible: items.slice(0, limit),
    remaining,
    showMore: () => setLimit((n) => n + step),
    sentinelRef,
  };
}
