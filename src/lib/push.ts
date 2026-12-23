import type { DataBackend } from './backend';

// Public VAPID key for Web Push. It is safe to include in the browser bundle.
// Override with VITE_VAPID_PUBLIC_KEY if the server keys are rotated.
const DEFAULT_VAPID_PUBLIC_KEY = 'BJKVYr-41YkqUz2uW2xmNJ9gRw5qSesdTYuwummT_quWYzym53uIlnLlHK5cRJBFml82E_Vp8N36Yt1sHqBTlzY';

export function pushVapidPublicKey(): string {
  const configured = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();
  return configured || DEFAULT_VAPID_PUBLIC_KEY;
}

export function pushMessagingSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export async function hasPushSubscription(): Promise<boolean> {
  if (!pushMessagingSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    return Boolean(await registration.pushManager.getSubscription());
  } catch {
    return false;
  }
}

/** Registers this browser for Web Push and saves the subscription for the signed-in cloud user. */
export async function subscribeToPush(backend: DataBackend): Promise<PushSubscription | null> {
  if (backend.mode !== 'cloud' || !backend.savePushSubscription || !pushMessagingSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(pushVapidPublicKey()) as BufferSource,
    });
  }
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('The browser did not return a complete push subscription.');
  }
  await backend.savePushSubscription({
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
  return subscription;
}

/** Removes the browser push subscription from this device and the cloud table. */
export async function unsubscribeFromPush(backend: DataBackend): Promise<void> {
  if (!pushMessagingSupported()) return;
  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.ready;
  } catch {
    return;
  }
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  try {
    await subscription.unsubscribe();
  } catch {
    // The browser may already have dropped the subscription.
  }
  if (backend.mode === 'cloud' && backend.deletePushSubscription) {
    try {
      await backend.deletePushSubscription(endpoint);
    } catch {
      // Best effort. The server removes stale endpoints on later sends.
    }
  }
}

/** Local-only cleanup for sign-out and account changes. */
export async function unsubscribeBrowserPush(): Promise<void> {
  if (!pushMessagingSupported()) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
  } catch {
    // Ignore blocked or missing service worker APIs.
  }
}
