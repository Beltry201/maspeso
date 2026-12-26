import type { Ref } from "react";
import { Button } from "@/components/ui/button";

/** Pie de una lista por tramos (ver useIncrementalList). */
export function ShowMoreButton({
  ref,
  remaining,
  onClick,
}: {
  ref?: Ref<HTMLButtonElement>;
  remaining: number;
  onClick: () => void;
}) {
  if (remaining === 0) return null;
  return (
    <Button
      ref={ref}
      type="button"
      variant="ghost"
      size="sm"
      className="w-full text-xs text-muted-foreground"
      onClick={onClick}
    >
      Ver más ({remaining})
    </Button>
  );
}
