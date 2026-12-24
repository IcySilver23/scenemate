import type { NotificationEvent } from './notificationEvents';

const PREF_PREFIX = 'scenemate.notify.v1.';

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function preferenceKey(userId: string): string {
  return PREF_PREFIX + userId;
}

export function browserNotificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function browserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!browserNotificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export function getNotificationPreference(userId: string, storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(preferenceKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function setNotificationPreference(userId: string, enabled: boolean, storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    if (enabled) storage.setItem(preferenceKey(userId), '1');
    else storage.removeItem(preferenceKey(userId));
  } catch {
    // Storage may be blocked. The preference stays in memory for this page.
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission> {
  if (!browserNotificationsSupported()) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function isNotificationEnabled(userId: string, storage: Storage | null = defaultStorage()): boolean {
  return getNotificationPreference(userId, storage)
    && browserNotificationsSupported()
    && Notification.permission === 'granted';
}

/** Shows one browser notification. Returns true when the browser accepted it. */
export function showBrowserNotification(
  title: string,
  body: string,
  url = '/',
  tag = 'scenemate',
  storage: Storage | null = defaultStorage(),
): boolean {
  void storage;
  if (!browserNotificationsSupported() || Notification.permission !== 'granted') return false;
  const base = import.meta.env.BASE_URL || '/';
  const icon = `${base}icons/icon-192.png`;
  try {
    const notification = new Notification(title, { body, tag, icon });
    notification.onclick = () => {
      try {
        window.focus();
        // In-app links start with '/'. Add the app base path so GitHub Pages subpaths work.
        const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
        const target = /^https?:\/\//i.test(url)
          ? url
          : url ? `${basePath}${url.startsWith('/') ? '' : '/'}${url}` : '';
        const current = window.location.pathname + window.location.search;
        if (target && current !== target) window.location.assign(target);
      } finally {
        notification.close();
      }
    };
    return true;
  } catch {
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        void navigator.serviceWorker.ready
          .then((registration) => registration.showNotification(title, { body, tag, icon, data: { url } }))
          .catch(() => undefined);
        return true;
      }
    } catch {
      // Ignore blocked notification APIs.
    }
    return false;
  }
}

export function showNotificationEvents(
  userId: string,
  events: NotificationEvent[],
  storage: Storage | null = defaultStorage(),
): number {
  if (!events.length || !isNotificationEnabled(userId, storage)) return 0;
  let shown = 0;
  for (const event of events) {
    if (showBrowserNotification(event.title, event.body, event.url, event.tag, storage)) shown += 1;
  }
  return shown;
}
