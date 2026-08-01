import { CalendarClock, Landmark, PiggyBank, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bogotaDateIso } from "@/lib/alerts/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Investment, InvestmentsSummary } from "@/lib/types";

type Props = {
  investments: InvestmentsSummary;
  onSeed: (seed: string) => void;
};

function daysUntil(isoDate: string): number {
  const today = bogotaDateIso();
  const [y, m, d] = isoDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return Math.round(
    (Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000,
  );
}

function formatDay(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  const sameYear =
    date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

function reviewSeed(inv: Investment): string {
  return `Revisa mi inversión "${inv.label}" (usa listInvestments): ¿sigue siendo buena opción? Verifica la tasa vigente con webSearch y dime si conviene mantener, mover o hay algo mejor.`;
}

/**
 * Lente + lanzador de inversiones (docs/domains/investments.md).
 * Sin formularios: alta, edición y asesoría viven en el chat.
 */
export function InversionesView({ investments, onSeed }: Props) {
  const items = investments.items.filter((i) => i.kind !== "equity");
  const pockets = items.filter((i) => i.kind === "savings_pocket");
  const cdts = [...items.filter((i) => i.kind === "cdt")].sort((a, b) =>
    (a.maturesAt ?? "9999").localeCompare(b.maturesAt ?? "9999"),
  );

  if (items.length === 0) {
    return (
      <section className="flex flex-col gap-4 py-2">
        <p className="text-sm font-medium text-foreground">
          Aún no hay inversiones
        </p>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          Cajitas remuneradas y CDTs. Se registran conversando: el agente
          pregunta lo mínimo, la plata líquida cuenta en tu runway y los
          vencimientos se planean antes de que lleguen.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="lg"
            className="gap-2"
            onClick={() => onSeed("new_investment")}
          >
            <PiggyBank className="size-4" aria-hidden />
            Registrar con el agente
          </Button>
          <Button
            size="lg"
            variant="ghost"
            onClick={() => onSeed("investment_advice")}
          >
            ¿Dónde pongo mi plata?
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-10 py-2">
      {/* Los dos números que importan: qué rinde líquido vs qué está con candado. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <SummaryTile
          label="Rinde y es líquida"
          amountMinor={investments.pocketsCopMinor}
          detail={`${investments.pocketsCount} ${
            investments.pocketsCount === 1 ? "cajita" : "cajitas"
          } · cuenta en tu runway`}
        />
        <SummaryTile
          label="Con candado"
          amountMinor={investments.lockedCopMinor}
          detail={`${investments.cdtCount} ${
            investments.cdtCount === 1 ? "CDT" : "CDTs"
          } · libre al vencer`}
        />
      </div>

      {investments.nextMaturity && (
        <NextMaturityBlock
          maturity={investments.nextMaturity}
          onSeed={onSeed}
        />
      )}

      {pockets.length > 0 && (
        <InvestmentGroup
          title="Cajitas"
          subtitle="La tasa la mueve el banco — el agente la verifica antes de citarla"
          items={pockets}
          onSeed={onSeed}
        />
      )}

      {cdts.length > 0 && (
        <InvestmentGroup
          title="CDTs"
          subtitle="Tasa pactada, plata con candado hasta vencer"
          items={cdts}
          onSeed={onSeed}
        />
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() => onSeed("new_investment")}
        >
          <Plus className="size-3.5" aria-hidden />
          Registrar otra
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onSeed("investment_advice")}
        >
          ¿Dónde pongo la plata que sobra?
        </Button>
      </div>
    </section>
  );
}

function SummaryTile({
  label,
  amountMinor,
  detail,
}: {
  label: string;
  amountMinor: number;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card/40 px-4 py-3.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="tabular mt-1 text-xl font-semibold text-foreground">
        {formatMoney(amountMinor, "COP")}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

/** El vencimiento de un CDT es un evento de asignación: se decide antes, no lo decide la renovación automática. */
function NextMaturityBlock({
  maturity,
  onSeed,
}: {
  maturity: NonNullable<InvestmentsSummary["nextMaturity"]>;
  onSeed: (seed: string) => void;
}) {
  const days = daysUntil(maturity.maturesAt);
  const soon = days <= 30;
  const when =
    days < 0
      ? `venció hace ${-days} ${-days === 1 ? "día" : "días"}`
      : days === 0
        ? "vence hoy"
        : `vence el ${formatDay(maturity.maturesAt)} — en ${days} ${
            days === 1 ? "día" : "días"
          }`;

  return (
    <div className="rounded-xl border border-border bg-card/60 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <CalendarClock
            className={cn(
              "mt-0.5 size-4 shrink-0",
              soon ? "text-amber-600 dark:text-amber-500" : "text-primary",
            )}
            aria-hidden
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              Próximo vencimiento:{" "}
              <span className="font-semibold">{maturity.label}</span>
            </p>
            <p
              className={cn(
                "mt-0.5 text-xs",
                soon
                  ? "text-amber-600 dark:text-amber-500"
                  : "text-muted-foreground",
              )}
            >
              {formatMoney(maturity.principalMinor, maturity.currency)} · {when}
              {maturity.autoRenew &&
                " · renueva sola al mismo plazo (normalmente a peor tasa)"}
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant={soon ? "default" : "outline"}
          onClick={() =>
            onSeed(
              `Mi CDT "${maturity.label}" (id ${maturity.id}, ${formatMoney(
                maturity.principalMinor,
                maturity.currency,
              )}) ${
                days < 0 ? "ya venció" : `vence el ${maturity.maturesAt}`
              }${
                maturity.autoRenew ? " y tiene renovación automática" : ""
              }. Ayúdame a decidir el destino ANTES de que la renovación decida sola: revisa mi jerarquía (getMoneyPicture, listDebts, listGoals), busca a qué tasa real renovaría vs otras opciones con webSearch, y propón qué hacer con esa plata.`,
            )
          }
        >
          Decidir destino
        </Button>
      </div>
    </div>
  );
}

function InvestmentGroup({
  title,
  subtitle,
  items,
  onSeed,
}: {
  title: string;
  subtitle: string;
  items: Investment[];
  onSeed: (seed: string) => void;
}) {
  return (
    <div>
      <div className="mb-4">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((inv) => (
          <li key={inv.id}>
            <InvestmentRow investment={inv} onSeed={onSeed} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function InvestmentRow({
  investment,
  onSeed,
}: {
  investment: Investment;
  onSeed: (seed: string) => void;
}) {
  const isCdt = investment.kind === "cdt";
  const Icon = isCdt ? Landmark : PiggyBank;
  const ratePct =
    investment.annualRateBp == null ? null : investment.annualRateBp / 100;
  const days =
    isCdt && investment.maturesAt ? daysUntil(investment.maturesAt) : null;

  const detail = [
    investment.provider,
    ratePct != null ? `${ratePct}% E.A.` : "tasa por confirmar",
    isCdt
      ? investment.maturesAt
        ? `vence ${formatDay(investment.maturesAt)}${
            days != null && days >= 0 ? ` (${days} d)` : ""
          }`
        : "sin fecha de vencimiento"
      : "líquida",
    investment.openedAt ? `desde ${formatDay(investment.openedAt)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={() => onSeed(reviewSeed(investment))}
      aria-label={`Revisar inversión ${investment.label} con el agente`}
      className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card/40 px-4 py-3 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-medium text-foreground">
            {investment.label}
            {isCdt && investment.autoRenew && (
              <span className="ml-2 rounded-md border border-amber-600/30 px-1.5 py-0.5 align-middle text-[10px] font-medium text-amber-600 dark:text-amber-500">
                renueva sola
              </span>
            )}
          </p>
          <p className="tabular shrink-0 text-sm font-medium text-foreground">
            {formatMoney(investment.principalMinor, investment.currency)}
          </p>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {detail}
        </p>
      </div>
      <span className="shrink-0 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
        Revisar con el agente
      </span>
    </button>
  );
}
