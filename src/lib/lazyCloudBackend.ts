import type { DataBackend } from './backend';

const SUBSCRIPTION_METHODS = new Set(['onAuthChange', 'onPasswordRecovery', 'subscribeSession', 'subscribeUser']);

const ASYNC_METHODS = new Set([
  'init', 'signUp', 'signIn', 'signOut', 'requestPasswordReset', 'updatePassword', 'updateEmail',
  'signOutAll', 'deleteAccount', 'getProfile', 'updateProfile', 'getCoupleForUser', 'updateCouple',
  'createInvite', 'joinCoupleByCode', 'listSessions', 'getSession', 'getSessionByCode', 'createSession',
  'updateSession', 'deleteSession', 'touchPresence', 'joinSessionByInvite', 'addSwipe', 'removeSwipe',
  'syncSameDeviceTaste', 'savePushSubscription', 'deletePushSubscription', 'listPushSubscriptions',
  'sendPartnerNotification',
]);

/**
 * Loads the Supabase client and backend in a separate chunk. The landing page and
 * demo mode do not need Supabase, so the initial bundle stays small.
 */
export function createLazyCloudBackend(
  loader: () => Promise<DataBackend> = () => import('./supabaseBackend').then((module) => module.createSupabaseBackend()),
): DataBackend {
  let ready: Promise<DataBackend>;
  try {
    ready = loader();
  } catch (error) {
    ready = Promise.reject(error);
  }
  // Avoid unhandled rejection warnings before a caller awaits the backend.
  void ready.catch(() => undefined);

  function deferredSubscription(attach: (backend: DataBackend) => () => void): () => void {
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    void ready.then((real) => {
      if (cancelled) return;
      cleanup = attach(real);
      if (cancelled) {
        cleanup();
        cleanup = null;
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      cleanup?.();
      cleanup = null;
    };
  }

  const target: Record<PropertyKey, unknown> = { mode: 'cloud' };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      if (typeof prop !== 'string') return undefined;
      if (SUBSCRIPTION_METHODS.has(prop)) {
        return (...args: unknown[]) => deferredSubscription((real) => {
          const method = (real as unknown as Record<string, unknown>)[prop];
          if (typeof method !== 'function') return () => undefined;
          return (method as (...values: unknown[]) => () => void).apply(real, args);
        });
      }
      if (ASYNC_METHODS.has(prop)) {
        return async (...args: unknown[]) => {
          const real = await ready;
          const method = (real as unknown as Record<string, (...values: unknown[]) => unknown>)[prop];
          return method.apply(real, args);
        };
      }
      return undefined;
    },
  }) as unknown as DataBackend;
}
