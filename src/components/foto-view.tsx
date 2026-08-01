import {
  ChevronRight,
  Landmark,
  MessageCircle,
  PiggyBank,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CashflowForecastChart } from "@/components/cashflow-forecast-chart";
import { DebtFreeLine } from "@/components/debt-free-line";
import {
  FotoBriefingBlock,
  useFotoBriefing,
} from "@/components/foto-briefing-block";
import { IncomeList } from "@/components/income-list";
import { LiquidityStrip } from "@/components/liquidity-strip";
import { ParaHoyBlock } from "@/components/para-hoy-block";
import { PayOrderList } from "@/components/pay-order-list";
import { QuickActions } from "@/components/quick-actions";
import { RunwayMeter } from "@/components/runway-meter";
import { YearObligationsCalendar } from "@/components/year-obligations-calendar";
import type { Alert } from "@/lib/alerts";
import { formatMoney } from "@/lib/money";
import type { CashflowSnapshot } from "@/lib/cashflow";
import type {
  BankAccountWithInstruments,
  Debt,
  HeroGoal,
  Investment,
  InvestmentsSummary,
  MoneyPicture,
  PaymentStrategy,
  Subscription,
} from "@/lib/types";

type Props = {
  picture: MoneyPicture;
  cashflow: CashflowSnapshot | null;
  debts: Debt[];
  accounts: BankAccountWithInstruments[];
  subscriptions: Subscription[];
  alertsEpoch: number;
  onOpenAlert: (alert: Alert) => void;
  onTalk: () => void;
  /** Abre el agente con un prompt/chip sembrado. */
  onSeed: (seed: string) => void;
  onImport: () => void;
  onManualEntry: () => void;
  onGoToGoals: () => void;
  onGoToObligaciones: () => void;
  onGoToPlan: () => void;
  onGoToIngresos: () => void;
  onGoToInversiones: () => void;
  onGoToLiquidez: () => void;
};

/**
 * Job: entender la situación ahora — y qué mover primero.
 * Ancla numérica: lo libre. Firma: el briefing del agente.
 */
function creditStrategies(
  accounts: BankAccountWithInstruments[],
): Record<string, PaymentStrategy | null> {
  const strategies: Record<string, PaymentStrategy | null> = {};
  for (const acc of accounts) {
    for (const inst of acc.instruments) {
      if (inst.kind === "credit") strategies[inst.id] = inst.paymentStrategy;
    }
  }
  return strategies;
}

export function FotoView({
  picture,
  cashflow,
  debts,
  accounts,
  subscriptions,
  alertsEpoch,
  onOpenAlert,
  onTalk,
  onSeed,
  onImport,
  onManualEntry,
  onGoToGoals,
  onGoToObligaciones,
  onGoToPlan,
  onGoToIngresos,
  onGoToInversiones,
  onGoToLiquidez,
}: Props) {
  const { briefing, loading, refresh } = useFotoBriefing(picture);
  const strategies = creditStrategies(accounts);

  const empty = !picture.hasAnyData;
  const free = picture.freeThisMonthCop;

  if (empty) {
    return (
      <section className="flex flex-1 flex-col justify-center gap-10">
        <div>
          <p className="text-sm text-muted-foreground">Libre este mes</p>
          <p
            className="tabular mt-2 text-5xl font-semibold tracking-tight text-muted-foreground/50"
            aria-label="Aún sin calcular"
          >
            $ ···
          </p>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
            Aún no hay foto. El agente te pregunta lo mínimo para armarla.
          </p>
          <Button size="lg" className="mt-8 gap-2" onClick={onTalk}>
            <MessageCircle className="size-4" aria-hidden />
            Hablar con el agente
          </Button>
        </div>
      </section>
    );
  }

  const rates = cashflow?.rates ?? {};

  return (
    <section className="flex flex-1 flex-col gap-12 pb-6">
      {/* Ancla + briefing */}
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <div>
            <p className="text-sm text-muted-foreground">Libre este mes</p>
            {free == null ? (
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
                {formatMoney(free, picture.baseCurrency)}
              </p>
            )}
            <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
              {free == null ? (
                <>
                  Falta un ingreso base para calcular lo libre.{" "}
                  <button
                    type="button"
                    onClick={onGoToIngresos}
                    className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Registrar ingreso
                  </button>
                </>
              ) : picture.freeIncomplete ? (
                <>
                  Foto incompleta: falta la cuota de{" "}
                  {picture.debtsMissingMinPayment.slice(0, 2).join(" y ")}
                  {picture.debtsMissingMinPayment.length > 2 ? "…" : ""}.{" "}
                  <button
                    type="button"
                    onClick={onGoToObligaciones}
                    className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Completar en Obligaciones
                  </button>
                </>
              ) : free < 0 ? (
                "Este mes vas apretado: las obligaciones superan lo que entra."
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onGoToIngresos}
                    className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Entra ~{formatMoney(picture.incomeMonthCop, picture.baseCurrency)}
                  </button>
                  {" · "}
                  <button
                    type="button"
                    onClick={onGoToObligaciones}
                    className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    sale ~{formatMoney(picture.obligationsMonthCop, picture.baseCurrency)}
                  </button>{" "}
                  en obligaciones.
                </>
              )}
            </p>
          </div>

          <RunwayMeter
            months={picture.runwayMonths}
            incomplete={picture.runwayIncomplete}
            onRegister={onGoToLiquidez}
          />

          <QuickActions
            onTalk={onTalk}
            onImport={onImport}
            onManualEntry={onManualEntry}
            onUpdateLiquidity={onGoToLiquidez}
            onNewGoal={() => onSeed("new_goal")}
            onRegisterIncome={onGoToIngresos}
          />
        </div>

        <div className="lg:col-span-5 flex flex-col gap-4">
          <ParaHoyBlock
            epoch={alertsEpoch}
            onOpen={onOpenAlert}
          />
          <FotoBriefingBlock
            briefing={briefing}
            loading={loading}
            onRefresh={refresh}
            onSeed={onSeed}
          />
        </div>
      </div>

      {/* Este mes: qué entra, qué se paga y con qué */}
      <div className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-7 flex flex-col gap-10">
          <IncomeList
            lines={picture.incomeLines}
            incomeMonthCop={picture.incomeMonthCop}
            baseCurrency={picture.baseCurrency}
            onGoToIngresos={onGoToIngresos}
          />
          {picture.hasObligations && (
            <div>
              <PayOrderList
                pending={picture.pendingObligations}
                debtOrder={briefing?.debtOrder ?? []}
                baseCurrency={picture.baseCurrency}
                onGoToObligaciones={onGoToObligaciones}
              />
              <DebtFreeLine
                debts={debts}
                strategies={strategies}
                onSeed={onSeed}
                onGoToPlan={onGoToPlan}
              />
            </div>
          )}
        </div>
        <div className="lg:col-span-5 flex flex-col gap-10">
          <LiquidityStrip
            liquidity={picture.liquidity}
            baseCurrency={picture.baseCurrency}
            onGoToLiquidez={onGoToLiquidez}
          />
          <InvestmentsBlock
            investments={picture.investments}
            onSeed={onSeed}
            onGoToInversiones={onGoToInversiones}
          />
        </div>
      </div>

      {/* Tendencia + metas */}
      <div className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <CashflowForecastChart
            cashflow={cashflow}
            baseCurrency={picture.baseCurrency}
            onImport={onImport}
          />
        
        </div>
        <div className="lg:col-span-5">
          <GoalsBlock
            goals={picture.activeGoals}
            onGoToGoals={onGoToGoals}
            onNewGoal={() => onSeed("new_goal")}
          />
        </div>
      </div>

      <YearObligationsCalendar
        debts={debts}
        subscriptions={subscriptions}
        goals={picture.activeGoals}
        rates={rates}
        baseCurrency={picture.baseCurrency}
      />
    </section>
  );
}

/** Cajitas (rinden y son líquidas) + CDTs (candado + vencimiento). Alta y asesoría viven en el chat. */
function InvestmentsBlock({
  investments,
  onSeed,
  onGoToInversiones,
}: {
  investments: InvestmentsSummary;
  onSeed: (seed: string) => void;
  onGoToInversiones: () => void;
}) {
  const items = investments.items.filter((i) => i.kind !== "equity");

  return (
    <section aria-label="Inversiones" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={onGoToInversiones}
          className="group flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Inversiones
          <ChevronRight
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </button>
        {investments.cdtCount > 0 && (
          <p className="tabular text-xs text-muted-foreground">
            Con candado: {formatMoney(investments.lockedCopMinor, "COP")}
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-5">
          <p className="text-sm text-muted-foreground">
            ¿Tienes plata en cajitas o CDTs? Regístrala para que cuente en tu
            foto — y el agente te dice si está bien puesta.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 gap-1.5"
            onClick={() => onSeed("new_investment")}
          >
            <PiggyBank className="size-3.5" aria-hidden />
            Registrar con el agente
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((inv) => (
            <li key={inv.id}>
              <InvestmentRow investment={inv} onSeed={onSeed} />
            </li>
          ))}
        </ul>
      )}
    </section>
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
  const detail = [
    investment.provider,
    ratePct != null ? `${ratePct}% E.A.` : null,
    isCdt
      ? investment.maturesAt
        ? `vence ${investment.maturesAt}`
        : "sin fecha de vencimiento"
      : "líquida",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={() =>
        onSeed(
          `Revisa mi inversión "${investment.label}" (usa listInvestments): ¿sigue siendo buena opción? Verifica la tasa vigente con webSearch y dime si conviene mantener, mover o hay algo mejor.`,
        )
      }
      aria-label={`Revisar inversión ${investment.label} con el agente`}
      className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card/60 px-4 py-3 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-medium text-foreground">
            {investment.label}
          </p>
          <p className="tabular shrink-0 text-sm text-foreground">
            {formatMoney(investment.principalMinor, investment.currency)}
          </p>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {detail}
        </p>
      </div>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}

/** Todas las metas activas, compactas. Aportar / ajustar viven en Metas. */
function GoalsBlock({
  goals,
  onGoToGoals,
  onNewGoal,
}: {
  goals: HeroGoal[];
  onGoToGoals: () => void;
  onNewGoal: () => void;
}) {
  return (
    <section aria-label="Metas" className="flex flex-col">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={onGoToGoals}
          className="group flex items-center gap-1 text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Metas
          <ChevronRight
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </button>
        {goals.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {goals.length === 1 ? "1 activa" : `${goals.length} activas`}
          </p>
        )}
      </div>

      {goals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-5">
          <p className="text-sm text-muted-foreground">
            Sin metas no hay hacia dónde empujar la plata libre.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 gap-1.5"
            onClick={onNewGoal}
          >
            <Target className="size-3.5" aria-hidden />
            Crear meta con el agente
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {goals.map((g) => (
            <li key={g.id}>
              <GoalRow goal={g} onClick={onGoToGoals} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function GoalRow({ goal, onClick }: { goal: HeroGoal; onClick: () => void }) {
  const pct = Math.min(Math.round(goal.progress * 100), 100);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ver meta ${goal.title} (${pct}% ahorrado)`}
      className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card/60 px-4 py-3 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Target className="size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-medium text-foreground">
            {goal.title}
          </p>
          <p className="tabular shrink-0 text-xs text-muted-foreground">
            {pct}%
          </p>
        </div>
        <p className="tabular mt-0.5 text-xs text-muted-foreground">
          {formatMoney(goal.savedMinor, goal.currency)} de{" "}
          {formatMoney(goal.targetAmountMinor, goal.currency)}
          {goal.planMonthlyMinor != null &&
            ` · ${formatMoney(goal.planMonthlyMinor, goal.currency)}/mes`}
        </p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}
