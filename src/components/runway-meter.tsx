import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SEGMENTS = 12;

type Props = {
  months: number | null;
  incomplete: boolean;
  onRegister: () => void;
};

/** Runway visual: 12 segmentos de mes. Verde hasta donde alcanza el colchón. */
export function RunwayMeter({ months, incomplete, onRegister }: Props) {
  if (incomplete || months == null) {
    return (
      <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground">
        <span>Runway: aún no sé.</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={onRegister}
        >
          Registrar liquidez
        </Button>
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(months, SEGMENTS));
  const full = Math.floor(clamped);
  const partial = clamped - full;
  const short = months < 3;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Runway ≈{" "}
          <span className="tabular font-medium text-foreground">
            {months >= SEGMENTS ? `${SEGMENTS}+` : months}
          </span>{" "}
          {months === 1 ? "mes" : "meses"}
        </p>
        {short && (
          <p className="text-xs text-warning">colchón corto</p>
        )}
      </div>
      <div
        className="mt-2 flex gap-1"
        role="img"
        aria-label={`Runway de ${months} meses sobre ${SEGMENTS}`}
      >
        {Array.from({ length: SEGMENTS }, (_, i) => {
          const filled = i < full;
          const isPartial = i === full && partial > 0;
          return (
            <span
              key={i}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                filled
                  ? short
                    ? "bg-warning"
                    : "bg-primary"
                  : "bg-border",
              )}
              style={
                isPartial
                  ? {
                      background: `linear-gradient(to right, var(${short ? "--warning" : "--primary"}) ${Math.round(partial * 100)}%, var(--border) ${Math.round(partial * 100)}%)`,
                    }
                  : undefined
              }
            />
          );
        })}
      </div>
    </div>
  );
}
