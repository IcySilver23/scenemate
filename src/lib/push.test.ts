// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataBackend } from './backend';
import { hasPushSubscription, pushMessagingSupported, subscribeToPush, unsubscribeFromPush } from './push';

function makeSubscription(existing = true) {
  const json = { endpoint: 'https://push.example/abc', keys: { p256dh: 'p256dh-key', auth: 'auth-key' } };
  return {
    endpoint: json.endpoint,
    toJSON: vi.fn(() => json),
    unsubscribe: vi.fn(async () => true),
    existing,
  };
}

function installPushBrowser(registration: { pushManager: { getSubscription: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> } }) {
  Object.defineProperty(window, 'PushManager', { configurable: true, writable: true, value: function PushManager() { /* stub */ } });
  Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: { permission: 'granted' } });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(registration) } });
}

function makeBackend(mode: 'demo' | 'cloud' = 'cloud') {
  const savePushSubscription = vi.fn(async () => undefined);
  const deletePushSubscription = vi.fn(async () => undefined);
  const backend = { mode, savePushSubscription, deletePushSubscription } as unknown as DataBackend & {
    savePushSubscription: typeof savePushSubscription;
    deletePushSubscription: typeof deletePushSubscription;
  };
  return backend;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('web push helpers', () => {
  it('reports support only when browser push APIs exist', () => {
    expect(pushMessagingSupported()).toBe(false);
    installPushBrowser({ pushManager: { getSubscription: vi.fn(), subscribe: vi.fn() } });
    expect(pushMessagingSupported()).toBe(true);
  });

  it('subscribes with the VAPID key and saves the subscription for cloud users', async () => {
    const subscription = makeSubscription(false);
    const subscribe = vi.fn(async (_options?: PushSubscriptionOptionsInit) => subscription);
    const registration = { pushManager: { getSubscription: vi.fn(async () => null), subscribe } };
    installPushBrowser(registration);
    const backend = makeBackend();

    const result = await subscribeToPush(backend);

    expect(result).toBe(subscription);
    expect(subscribe).toHaveBeenCalledTimes(1);
    const options = subscribe.mock.calls[0][0] as PushSubscriptionOptionsInit;
    expect(options).toMatchObject({ userVisibleOnly: true });
    expect(options.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(backend.savePushSubscription).toHaveBeenCalledWith({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
    });
  });

  it('reuses an existing subscription and skips cloud save in demo mode', async () => {
    const existing = makeSubscription(true);
    const registration = { pushManager: { getSubscription: vi.fn(async () => existing), subscribe: vi.fn() } };
    installPushBrowser(registration);
    const cloud = makeBackend('cloud');
    expect(await hasPushSubscription()).toBe(true);
    await subscribeToPush(cloud);
    expect(registration.pushManager.subscribe).not.toHaveBeenCalled();
    expect(cloud.savePushSubscription).toHaveBeenCalledTimes(1);

    const demo = makeBackend('demo');
    expect(await subscribeToPush(demo)).toBeNull();
    expect(demo.savePushSubscription).not.toHaveBeenCalled();
  });

  it('unsubscribes this browser and removes the cloud row on disable', async () => {
    const existing = makeSubscription(true);
    const registration = { pushManager: { getSubscription: vi.fn(async () => existing), subscribe: vi.fn() } };
    installPushBrowser(registration);
    const backend = makeBackend();

    await unsubscribeFromPush(backend);

    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
    expect(backend.deletePushSubscription).toHaveBeenCalledWith('https://push.example/abc');
  });
});
