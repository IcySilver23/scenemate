import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  browserNotificationPermission, getNotificationPreference, isNotificationEnabled,
  requestBrowserNotificationPermission, setNotificationPreference, showBrowserNotification, showNotificationEvents,
} from './notifications';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.has(key) ? (this.data.get(key) as string) : null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

const originalNotification = globalThis.Notification;

afterEach(() => {
  globalThis.Notification = originalNotification;
  vi.restoreAllMocks();
});

function stubNotification(permission: NotificationPermission, requestResult: NotificationPermission = permission) {
  const shown: { title: string; options: NotificationOptions }[] = [];
  class FakeNotification {
    static permission = permission;
    static requestPermission = vi.fn(async () => {
      FakeNotification.permission = requestResult;
      return requestResult;
    });
    onclick: (() => void) | null = null;
    close = vi.fn();
    constructor(title: string, options: NotificationOptions = {}) {
      shown.push({ title, options });
    }
  }
  globalThis.Notification = FakeNotification as unknown as typeof Notification;
  return { shown, FakeNotification };
}

describe('browser notification helpers', () => {
  it('stores the per-user opt-in and requests permission', async () => {
    const storage = new MemoryStorage();
    const { FakeNotification } = stubNotification('default', 'granted');
    expect(getNotificationPreference('user-1', storage)).toBe(false);
    expect(browserNotificationPermission()).toBe('default');
    setNotificationPreference('user-1', true, storage);
    expect(getNotificationPreference('user-1', storage)).toBe(true);
    expect(getNotificationPreference('user-2', storage)).toBe(false);
    expect(await requestBrowserNotificationPermission()).toBe('granted');
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
    expect(isNotificationEnabled('user-1', storage)).toBe(true);
    setNotificationPreference('user-1', false, storage);
    expect(isNotificationEnabled('user-1', storage)).toBe(false);
  });

  it('shows events only when enabled and permission is granted', () => {
    const storage = new MemoryStorage();
    const { shown } = stubNotification('granted');
    const events = [
      { kind: 'night_start' as const, title: 'Movie night started', body: 'Sam started the night.', url: '/night/1/swipe', tag: 'night-start-1' },
      { kind: 'confirmation' as const, title: 'Partner confirmed the film', body: 'Sam confirmed "Inception".', url: '/night/1/reveal', tag: 'confirm-1' },
    ];
    expect(showNotificationEvents('user-1', events, storage)).toBe(0);
    setNotificationPreference('user-1', true, storage);
    expect(showNotificationEvents('user-1', events, storage)).toBe(2);
    expect(shown.map((item) => item.title)).toEqual(['Movie night started', 'Partner confirmed the film']);
    expect(shown[0].options).toMatchObject({ body: 'Sam started the night.', tag: 'night-start-1' });
  });

  it('returns false when the browser blocks notifications', () => {
    const storage = new MemoryStorage();
    stubNotification('denied');
    setNotificationPreference('user-1', true, storage);
    expect(isNotificationEnabled('user-1', storage)).toBe(false);
    expect(showBrowserNotification('Title', 'Body', '/', 'tag', storage)).toBe(false);
  });
});
