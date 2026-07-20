import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatMoney } from "@/lib/money";
import type { MoneyPicture } from "@/lib/types";

type Props = {
  picture: MoneyPicture;
  onTalk: () => void;
};

export function MoneyPictureView({ picture, onTalk }: Props) {
  const empty = !picture.hasAnyData;
  const free = picture.freeThisMonthCop;

  return (
    <section className="flex flex-1 flex-col justify-center gap-10">
      <div>
        <p className="text-sm text-muted-foreground">Libre este mes</p>
        {empty || free == null ? (
          <p
            className="tabular mt-2 text-5xl font-semibold tracking-tight text-muted-foreground/50"
            aria-label="Aún sin calcular"
          >
            $ ···
          </p>
        ) : (
          <p
            className={`tabular mt-2 text-5xl font-semibold tracking-tight ${
              free < 0 ? "text-destructive" : "text-foreground"
            }`}
          >
            {formatMoney(free, "COP")}
          </p>
        )}
        <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
          {empty
            ? "Aún no hay foto. El agente te pregunta lo mínimo para armarla."
            : free == null
              ? "Falta un ingreso base para calcular lo libre."
              : free < 0
                ? "Este mes vas apretado: las obligaciones superan lo que entra."
                : `Entra ~${formatMoney(picture.incomeMonthCop, "COP")} · sale ~${formatMoney(picture.obligationsMonthCop, "COP")} en obligaciones.`}
        </p>

        {!empty && (
          <p className="mt-2 text-sm text-muted-foreground">
            {picture.runwayIncomplete
              ? "Runway: aún no sé — dime cuánto tienes a mano."
              : picture.runwayMonths != null
                ? `Runway ≈ ${picture.runwayMonths} ${picture.runwayMonths === 1 ? "mes" : "meses"}`
                : null}
          </p>
        )}
      </div>

      {!empty && picture.upcoming.length > 0 && (
        <div>
          <p className="mb-3 text-sm font-medium text-foreground">
            Próximas obligaciones
          </p>
          <ul className="flex flex-col gap-2">
            {picture.upcoming.map((o) => (
              <li
                key={o.id}
                className="flex items-baseline justify-between gap-4 text-sm"
              >
                <span className="text-muted-foreground">
                  {o.label}
                  <span className="ml-2 text-xs opacity-70">{o.dueLabel}</span>
                </span>
                <span className="tabular text-foreground">
                  {formatMoney(o.amountMinorCop, "COP")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Separator className="bg-border" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-muted-foreground">
          Base {picture.baseCurrency}
          {picture.hasAnyData ? " · datos locales listos" : ""}
        </div>
        <Button size="lg" className="gap-2" onClick={onTalk}>
          <MessageCircle className="size-4" />
          Hablar con el agente
        </Button>
      </div>
    </section>
  );
}
