export type LogLevel = "error" | "warn" | "info";

export type LogScope =
  | "alerts"
  | "boot"
  | "agent"
  | "email"
  | "import"
  | "ui"
  | "rust"
  | "diagnostics";

export type LogEntry = {
  ts: string;
  level: LogLevel;
  scope: LogScope;
  message: string;
  meta?: Record<string, unknown>;
};
