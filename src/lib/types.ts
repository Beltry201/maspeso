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
};

export type Subscription = {
  id: string;
  label: string;
  amountMinor: number;
  currency: Currency;
  cycle: SubscriptionCycle;
  nextCharge: string | null;
  active: boolean;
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
  upcoming: UpcomingObligation[];
  hasIncome: boolean;
  hasAnyData: boolean;
  baseCurrency: Currency;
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
