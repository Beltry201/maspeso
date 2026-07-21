export type Currency = "COP" | "USD" | "MXN";

export type IncomeFrequency = "weekly" | "biweekly" | "monthly" | "irregular";
export type IncomeCertainty = "certain" | "likely" | "variable";
export type DebtKind = "credit_card" | "student" | "consumer" | "other";
export type SubscriptionCycle = "weekly" | "monthly" | "yearly";

export type Profile = {
  id: 1;
  baseCurrency: Currency;
  timezone: string;
  displayName: string | null;
  cashOnHandMinor: number | null;
  cashOnHandCurrency: Currency | null;
};

export type IncomeStream = {
  id: string;
  label: string;
  amountMinor: number;
  currency: Currency;
  frequency: IncomeFrequency;
  certainty: IncomeCertainty;
  nextDate: string | null;
  archivedAt: string | null;
};

export type Debt = {
  id: string;
  label: string;
  kind: DebtKind;
  balanceMinor: number;
  currency: Currency;
  minPaymentMinor: number | null;
  interestNote: string | null;
  dueDay: number | null;
  archivedAt: string | null;
  /** YYYY-MM: pagada o actualizada este período → sale del preview de la foto. */
  satisfiedMonth: string | null;
};

export type Subscription = {
  id: string;
  label: string;
  amountMinor: number;
  currency: Currency;
  cycle: SubscriptionCycle;
  nextCharge: string | null;
  active: boolean;
  /** YYYY-MM: pagada o actualizada este período → sale del preview de la foto. */
  satisfiedMonth: string | null;
};

export type RatePair = "USDCOP" | "MXNCOP" | "USDMXN";

export type ExchangeRate = {
  pair: RatePair;
  rate: number;
  asOf: string;
  source: string;
};

export type GoalStatus = "active" | "paused" | "completed";

export type Goal = {
  id: string;
  title: string;
  targetAmountMinor: number;
  currency: Currency;
  deadline: string | null;
  status: GoalStatus;
  planMonthlyMinor: number | null;
  /** Suma de aportes (misma moneda de la meta). */
  savedMinor: number;
};

export type GoalContribution = {
  id: string;
  goalId: string;
  amountMinor: number;
  currency: Currency;
  contributedAt: string;
  note: string | null;
};

export type HeroGoal = {
  id: string;
  title: string;
  targetAmountMinor: number;
  savedMinor: number;
  currency: Currency;
  /** 0–1, puede pasar de 1 si hay overflow. */
  progress: number;
  planMonthlyMinor: number | null;
  deadline: string | null;
};

export type UpcomingObligation = {
  id: string;
  label: string;
  amountMinorCop: number;
  kind: "debt" | "subscription";
  dueLabel: string;
};

export type MoneyPicture = {
  freeThisMonthCop: number | null;
  incomeMonthCop: number;
  obligationsMonthCop: number;
  runwayMonths: number | null;
  runwayIncomplete: boolean;
  /** Top pendientes del mes (no satisfied este período). */
  upcoming: UpcomingObligation[];
  /** Hay deudas o suscripciones activas (aunque el preview esté vacío). */
  hasObligations: boolean;
  /** Meta destacada (deadline más cercana). */
  heroGoal: HeroGoal | null;
  /** Todas las metas activas (hero incluida), ordenadas por urgencia. */
  activeGoals: HeroGoal[];
  hasIncome: boolean;
  hasAnyData: boolean;
  baseCurrency: Currency;
};

export type InstrumentKind = "debit" | "credit" | "wallet";

export type BankAccount = {
  id: string;
  institution: string;
  label: string | null;
  currency: Currency;
  archivedAt: string | null;
};

export type Instrument = {
  id: string;
  bankAccountId: string;
  kind: InstrumentKind;
  label: string;
  last4: string | null;
  archivedAt: string | null;
};

export type BankAccountWithInstruments = BankAccount & {
  instruments: Instrument[];
};

export type ImportSourceKind = "csv" | "xlsx" | "image" | "pdf" | "other";
export type ImportBatchStatus = "draft" | "confirmed" | "dismissed";
export type EntryDirection = "in" | "out";

export type ImportBatch = {
  id: string;
  sourceKind: ImportSourceKind;
  sourceName: string | null;
  periodMonth: string;
  status: ImportBatchStatus;
  briefJson: string | null;
  currency: Currency;
  createdAt: string;
  confirmedAt: string | null;
};

export type LedgerEntry = {
  id: string;
  batchId: string | null;
  periodMonth: string;
  bookedAt: string;
  direction: EntryDirection;
  amountMinor: number;
  currency: Currency;
  category: string;
  label: string;
  rawDescription: string | null;
  merchantKey: string | null;
  isSubscription: boolean;
  subscriptionId: string | null;
  excluded: boolean;
};

/** Movimiento propuesto en el brief (antes de confirmar). */
export type ProposedEntry = {
  localId: string;
  bookedAt: string;
  direction: EntryDirection;
  amountMinor: number;
  currency: Currency;
  category: string;
  label: string;
  rawDescription: string;
  merchantKey: string | null;
  isSubscription: boolean;
  /** Usuario lo deja fuera del import. */
  excluded: boolean;
};

export type ImportBrief = {
  periodMonth: string;
  currency: Currency;
  bankHint: string | null;
  headline: string;
  bullets: string[];
  incomeTotalMinor: number;
  expenseTotalMinor: number;
  byCategory: Array<{ category: string; amountMinor: number; direction: EntryDirection }>;
  subscriptionsDetected: Array<{
    label: string;
    amountMinor: number;
    merchantKey: string | null;
    alreadyTracked: boolean;
  }>;
  entries: ProposedEntry[];
  warnings: string[];
};

export type MonthSummary = {
  periodMonth: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  entryCount: number;
};

export type RecommendationType =
  | "debt_priority"
  | "cut_subscription"
  | "goal_plan"
  | "cash_warning"
  | "fx_note"
  | "general";

export type Recommendation = {
  id: string;
  conversationId: string | null;
  type: RecommendationType;
  summary: string;
  rationale: string;
  payload: unknown;
  status: "open" | "accepted" | "dismissed";
  createdAt: string;
};
