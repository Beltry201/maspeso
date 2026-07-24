/** Tipos del dominio de alertas (N1). Spec: docs/domains/notifications.md */

export type AlertKind =
  | "intercept_pending"
  | "payment_due"
  | "balance_stale"
  | "balance_confirm"
  | "obligation_digest";

export type AlertStatus =
  | "active"
  | "acted"
  | "dismissed"
  | "expired"
  | "suppressed";

export type AlertPriority = "high" | "normal" | "low";

export type AlertChannel = "in_app" | "os";

/** Ventana relativa al día de pago. */
export type PaymentOffset = "t3" | "t1" | "t0";

export type AlertRoute =
  | "movimiento"
  | "obligaciones"
  | "liquidez"
  | "foto"
  | "settings_notifications";

export type AlertPayload = {
  route?: AlertRoute;
  seed?: string | null;
  proposalId?: string;
  entityType?: "debt" | "subscription" | "credit";
  entityId?: string;
  instrumentId?: string;
  amountMinor?: number;
  currency?: string;
  label?: string;
  offset?: PaymentOffset;
  dueDate?: string;
  hypothesizedBalanceMinor?: number;
  /** Monto tomado de allocation del plan de pagos. */
  fromPlan?: boolean;
};

export type Alert = {
  id: string;
  kind: AlertKind;
  status: AlertStatus;
  priority: AlertPriority;
  title: string;
  body: string;
  payload: AlertPayload;
  dedupeKey: string;
  firesAt: string;
  expiresAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type KindChannelPref = "os" | "in_app" | "off";

export type NotificationPrefs = {
  masterOs: boolean;
  kind: Record<AlertKind, KindChannelPref>;
  quietHoursStart: string; // "21:00"
  quietHoursEnd: string; // "08:00"
  maxOsPerDay: number;
  paymentHour: number; // 0–23, default 9
  digestWeekly: boolean;
  coalesceIntercepts: boolean;
  coalescePayments: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  masterOs: true,
  kind: {
    intercept_pending: "os",
    payment_due: "os",
    balance_stale: "in_app",
    balance_confirm: "in_app",
    obligation_digest: "os",
  },
  quietHoursStart: "21:00",
  quietHoursEnd: "08:00",
  maxOsPerDay: 3,
  paymentHour: 9,
  digestWeekly: true,
  coalesceIntercepts: true,
  coalescePayments: true,
};
