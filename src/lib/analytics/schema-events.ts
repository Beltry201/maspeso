/** Props categóricas permitidas en eventos. Nunca montos ni texto libre. */
export type EventProps = Record<string, string | number | boolean | null>;

const DANGEROUS_KEY =
  /^(amount|balance|saved|target|payment|message|prompt|body|text|content|api[_-]?key|secret|token|password|note|label|title)/i;

export function sanitizeProps(
  props?: Record<string, unknown> | null,
): EventProps {
  if (!props) return {};
  const out: EventProps = {};
  for (const [key, value] of Object.entries(props)) {
    if (DANGEROUS_KEY.test(key)) continue;
    if (value === null) {
      out[key] = null;
      continue;
    }
    const t = typeof value;
    if (t === "string" || t === "number" || t === "boolean") {
      out[key] = value as string | number | boolean;
    }
  }
  return out;
}

export type SessionEndReason = "idle" | "app_close";

export type AnalyticsEventName =
  | "session.start"
  | "session.end"
  | "nav.view"
  | "ui.click"
  | "overlay.open"
  | "overlay.close"
  | "agent.send"
  | "agent.tool"
  | "agent.confirm"
  | "agent.dismiss"
  | "agent.chip"
  | "feature.import"
  | "feature.manual_entry"
  | "feature.goal_contribute"
  | "feature.obligation_create"
  | "feature.obligation_update"
  | "feature.obligation_delete"
  | "feature.obligation_satisfied"
  | "feature.obligation_unsatisfied"
  | "feature.income_create"
  | "feature.income_update"
  | "feature.income_delete"
  | "feature.liquidity_balance"
  | "feature.liquidity_cash"
  | "feature.liquidity_account_create"
  | (string & {});
