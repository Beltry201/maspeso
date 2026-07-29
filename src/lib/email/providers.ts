export type ImapProviderConfig = {
  host: string;
  port: number;
  user: string;
  folderPath: string;
};

const PROVIDERS: Record<string, Omit<ImapProviderConfig, "user">> = {
  "gmail.com": { host: "imap.gmail.com", port: 993, folderPath: "INBOX" },
  "googlemail.com": { host: "imap.gmail.com", port: 993, folderPath: "INBOX" },
  "icloud.com": { host: "imap.mail.me.com", port: 993, folderPath: "INBOX" },
  "me.com": { host: "imap.mail.me.com", port: 993, folderPath: "INBOX" },
  "mac.com": { host: "imap.mail.me.com", port: 993, folderPath: "INBOX" },
  "outlook.com": {
    host: "outlook.office365.com",
    port: 993,
    folderPath: "INBOX",
  },
  "hotmail.com": {
    host: "outlook.office365.com",
    port: 993,
    folderPath: "INBOX",
  },
  "live.com": {
    host: "outlook.office365.com",
    port: 993,
    folderPath: "INBOX",
  },
};

export function detectImapConfig(email: string): ImapProviderConfig {
  const trimmed = email.trim().toLowerCase();
  const domain = trimmed.split("@")[1] ?? "";
  const known = PROVIDERS[domain];
  if (known) {
    return { ...known, user: trimmed };
  }
  return {
    host: domain ? `imap.${domain}` : "imap.gmail.com",
    port: 993,
    user: trimmed,
    folderPath: "INBOX",
  };
}

export function formatEmailConnectError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("Application-specific password required")) {
    return "Gmail pide una contraseña de aplicación (no la de entrar a Google). Créala en https://myaccount.google.com/apppasswords y pégala aquí.";
  }
  if (
    raw.toLowerCase().includes("invalid credentials") ||
    raw.toLowerCase().includes("authentication failed") ||
    raw.toLowerCase().includes("[auth]")
  ) {
    return "Correo o contraseña incorrectos. Usa una contraseña de aplicación: Gmail → myaccount.google.com/apppasswords · Outlook → account.microsoft.com/security · iCloud → appleid.apple.com.";
  }
  if (
    raw.toLowerCase().includes("connection refused") ||
    raw.toLowerCase().includes("timed out") ||
    raw.toLowerCase().includes("dns")
  ) {
    return "No pude llegar al servidor de correo. Revisa tu internet.";
  }
  return raw.trim() || "No pude conectar.";
}

export function isGmailAddress(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return domain === "gmail.com" || domain === "googlemail.com";
}
