import {
  DEFAULT_NOTIFICATION_PREFS,
  type AlertKind,
  type KindChannelPref,
  type NotificationPrefs,
} from "./types";

const STORAGE_KEY = "maspeso.notification_prefs";

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS, kind: { ...DEFAULT_NOTIFICATION_PREFS.kind } };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...parsed,
      kind: {
        ...DEFAULT_NOTIFICATION_PREFS.kind,
        ...(parsed.kind ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS, kind: { ...DEFAULT_NOTIFICATION_PREFS.kind } };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

export function setKindChannel(
  prefs: NotificationPrefs,
  kind: AlertKind,
  channel: KindChannelPref,
): NotificationPrefs {
  return {
    ...prefs,
    kind: { ...prefs.kind, [kind]: channel },
  };
}
