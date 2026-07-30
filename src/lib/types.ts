export type Currency = "COP" | "USD" | "MXN";

export type IncomeFrequency = "weekly" | "biweekly" | "monthly" | "irregular";
export type IncomeCertainty = "certain" | "likely" | "variable";
/** Origen del ingreso planificado (no historial de nómina). */
export type IncomeKind =
  | "salary"
  | "freelance"
  | "assets"
  | "bonus"
  | "other";
export type DebtKind = "credit_card" | "student" | "consumer" | "other";
export type SubscriptionCycle = "weekly" | "monthly" | "yearly";

/** Situación de vida (settings → Tú). */
export type ProfileActivity =
  | "study"
  | "first_job"
  | "stable_job"
  | "freelance"
  | "other";

/** Calibra dureza del lenguaje; no cambia el norte del agente. */
export type AgentTone = "direct" | "balanced" | "soft";

export type Profile = {
  id: 1;
  baseCurrency: Currency;
  timezone: string;
  displayName: string | null;
  age: number | null;
  activity: ProfileActivity | null;
  profession: string | null;
  /** Carta libre: metas, cómo quiere que le hablen, restricciones. */
  intention: string | null;
  agentTone: AgentTone | null;
  cashOnHandMinor: number | null;
  cashOnHandCurrency: Currency | null;
};

export type IncomeStream = {
  id: string;
  label: string;
  kind: IncomeKind;
  amountMinor: number;
  currency: Currency;
  frequency: IncomeFrequency;
  certainty: IncomeCertainty;
  /** Día del mes en que suele entrar (1–31). */
  dueDay: number | null;
  nextDate: string | null;
  archivedAt: string | null;
};

/** Línea de ingreso en la foto (mensualizado en COP). */
export type IncomeLine = {
  id: string;
  label: string;
  kind: IncomeKind;
  amountMinorCop: number;
  certainty: IncomeCertainty;
  dueDay: number | null;
  dueLabel: string;
  /** Cierta o bastante segura → cuenta para Libre. */
  countsForFree: boolean;
};

export type Debt = {
  id: string;
  label: string;
  kind: DebtKind;
  balanceMinor: number;
  /** Saldo con el que nació la deuda (para ver cuánto va pagado). */
  originalBalanceMinor: number | null;
  currency: Currency;
  minPaymentMinor: number | null;
  interestNote: string | null;
  dueDay: number | null;
  archivedAt: string | null;
  /** YYYY-MM: pagada o actualizada este período → sale del preview de la foto. */
  satisfiedMonth: string | null;
  /** Si viene de un instrumento crédito (módulo Liquidez). */
  instrumentId: string | null;
  /** Cuotas registradas en debt_payment. */
  paymentsCount: number;
  /** Suma de pagos con monto conocido (moneda de la deuda). */
  paidTotalMinor: number;
  /** YYYY-MM-DD del último pago del período corriente (si hay). */
  lastPaidAt: string | null;
};

export type DebtPaymentSource = "quick" | "agent" | "manual";

/** Una cuota pagada (registro histórico; no muta el saldo por sí sola). */
export type DebtPayment = {
  id: string;
  debtId: string;
  /** null = cuota registrada sin monto conocido. */
  amountMinor: number | null;
  currency: Currency;
  /** YYYY-MM de la cuota que cubre. */
  periodMonth: string;
  /** YYYY-MM-DD. */
  paidAt: string;
  note: string | null;
  source: DebtPaymentSource;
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
  /** YYYY-MM-DD en que se marcó pagada (última vez). */
  satisfiedAt: string | null;
};

export type RatePair = "USDCOP" | "MXNCOP" | "USDMXN";

export type ExchangeRate = {
  pair: RatePair;
  rate: number;
  asOf: string;
  source: string;
};

/** equity reservado en schema; sin UI ni mutaciones en Fase 5. */
export type InvestmentKind = "savings_pocket" | "cdt" | "equity";
export type InvestmentStatus = "active" | "closed";

/** Posición donde la plata rinde (docs/domains/investments.md). */
export type Investment = {
  id: string;
  label: string;
  kind: InvestmentKind;
  /** Entidad: Nu, Nequi, Bancolombia… */
  provider: string | null;
  /** Saldo/capital actual. */
  principalMinor: number;
  currency: Currency;
  /** Tasa E.A. en basis points (12.5% = 1250). null = desconocida. */
  annualRateBp: number | null;
  openedAt: string | null;
  /** Solo CDT (YYYY-MM-DD). */
  maturesAt: string | null;
  /** CDT: renovación automática (trampa típica: renueva a tasa peor). */
  autoRenew: boolean;
  bankAccountId: string | null;
  status: InvestmentStatus;
  closedAt: string | null;
};

/** Resumen de inversiones para la foto. */
export type InvestmentsSummary = {
  /** Cajitas: líquidas, suman a liquidity/runway. */
  pocketsCopMinor: number;
  pocketsCount: number;
  /** CDTs: plata con candado, NO liquidez. */
  lockedCopMinor: number;
  cdtCount: number;
  /** Próximo vencimiento de CDT (si hay). */
  nextMaturity: {
    id: string;
    label: string;
    maturesAt: string;
    principalMinor: number;
    currency: Currency;
    autoRenew: boolean;
  } | null;
  items: Investment[];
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
  dueDay: number | null;
};

/** Instrumento débito/wallet como fila de liquidez (crédito no suma: es deuda). */
export type LiquidityAccount = {
  instrumentId: string;
  institution: string;
  label: string;
  kind: InstrumentKind;
  currency: Currency;
  balanceMinor: number | null;
  balanceCopMinor: number | null;
  balanceUpdatedAt: string | null;
};

export type LiquiditySummary = {
  /** Suma en moneda base de saldos declarados + efectivo residual; null = nada declarado. */
  totalCopMinor: number | null;
  accounts: LiquidityAccount[];
  /** Minor units originales por divisa (incluye efectivo residual). */
  byCurrency: Partial<Record<Currency, number>>;
  /** Efectivo fuera de banco (profile.cashOnHand). */
  cashExtraMinor: number | null;
  cashExtraCurrency: Currency | null;
  /** Cuentas débito/wallet sin saldo declarado. */
  unknownBalances: number;
};

export type MoneyPicture = {
  /** Montos `*Cop` / `*CopMinor` están en unidades menores de `baseCurrency`. */
  freeThisMonthCop: number | null;
  /**
   * true si hay ingreso pero al menos una deuda activa sin cuota/mínimo:
   * freeThisMonthCop no es holgura confiable para vivir.
   */
  freeIncomplete: boolean;
  /** Labels de deudas activas sin minPayment (máx. unas pocas para UI/agente). */
  debtsMissingMinPayment: string[];
  incomeMonthCop: number;
  obligationsMonthCop: number;
  runwayMonths: number | null;
  runwayIncomplete: boolean;
  /** Top pendientes del mes (no satisfied este período). */
  upcoming: UpcomingObligation[];
  /** Todas las pendientes del mes, en orden de vencimiento. */
  pendingObligations: UpcomingObligation[];
  /** Streams de ingreso activos, mensualizados en moneda base. */
  incomeLines: IncomeLine[];
  /** Liquidez por cuenta/divisa (bancos con saldo + efectivo + cajitas). */
  liquidity: LiquiditySummary;
  /** Inversiones: cajitas (líquidas) + CDTs (plata con candado). */
  investments: InvestmentsSummary;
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

/**
 * Cómo paga el usuario un instrumento crédito:
 * minimum = cuota mínima · full = la deja en 0 cada mes (transactor) ·
 * agent = el agente sugiere el monto. null = aún no se pregunta.
 */
export type PaymentStrategy = "minimum" | "full" | "agent";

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
  /**
   * Saldo declarado (moneda de la cuenta); null = desconocido.
   * Débito/wallet → liquidez. Crédito → deuda a la fecha.
   */
  balanceMinor: number | null;
  balanceUpdatedAt: string | null;
  /** Día del mes (1–31) del próximo pago para no generar interés. Solo crédito. */
  paymentDueDay: number | null;
  /** Día del mes (1–31) de corte del extracto. Distinto del pago. Solo crédito. */
  statementCloseDay: number | null;
  /** Nombre comercial de la tarjeta (ej. "Visa Clásica Bancolombia"). */
  productLabel: string | null;
  /** Notas del producto: tasas, beneficios, contexto (suele venir del agente + webSearch). */
  productContext: string | null;
  /** Solo crédito: cómo la paga el usuario. */
  paymentStrategy: PaymentStrategy | null;
};

/** Modo del plan de pagos: vivo (recalcula) o fijo (montos congelados). */
export type PaymentPlanMode = "live" | "fixed";

/** Asignación mensual a una deuda dentro del plan. */
export type PaymentPlanAllocation = {
  debtId: string;
  amountMinor: number;
  currency: Currency;
};

/** Fila persistida (modo + snapshot fijo). mode null = aún no eligió. */
export type PaymentPlanRow = {
  mode: PaymentPlanMode | null;
  lockedAt: string | null;
  allocations: PaymentPlanAllocation[];
  /** Ids de deuda en orden de prioridad del usuario (antes del avalanche). */
  priorityDebtIds: string[];
  /**
   * Reserva mensual (COP) para vivir antes de abonos extra.
   * null = default (mitad de lo libre tras obligaciones y metas comprometidas).
   */
  livingBufferCop: number | null;
  goalId: string | null;
  goalAmountMinor: number | null;
  incomeAnchorCop: number | null;
  freeAnchorCop: number | null;
  updatedAt: string;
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

export type EmailParseStatus = "pending" | "parsed" | "ignored" | "failed";

export type InterceptProposalStatus =
  | "pending"
  | "auto_confirmed"
  | "confirmed"
  | "dismissed"
  | "duplicate";

export type LedgerSourceKind = "import" | "manual" | "email";

export type EmailMailbox = {
  id: string;
  label: string;
  imapHost: string | null;
  imapPort: number;
  imapUser: string | null;
  folderPath: string;
  /** @deprecated usar instrumentIds */
  instrumentId: string | null;
  instrumentIds: string[];
  lastUid: number | null;
  pollIntervalSec: number;
  enabled: boolean;
  createdAt: string;
};

export type InterceptProposal = {
  id: string;
  emailMessageId: string;
  status: InterceptProposalStatus;
  instrumentId: string | null;
  bookedAt: string;
  periodMonth: string;
  direction: EntryDirection;
  amountMinor: number;
  currency: Currency;
  category: string;
  label: string;
  rawDescription: string | null;
  merchantKey: string | null;
  isSubscription: boolean;
  confidence: number;
  dedupeKey: string;
  ledgerEntryId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** Enriquecido en listados. */
  subject?: string | null;
  fromAddress?: string | null;
  parserKey?: string | null;
  receivedAt?: string | null;
};
