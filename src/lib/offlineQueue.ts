import type { MovieSession, SwipeRecord, TasteProfile } from '../types';
import { isExpiredSession } from './roomCleanup';

export interface QueuedSwipe {
  id: string;
  sessionId: string;
  swipe: SwipeRecord & { userId: string };
  queuedAt: string;
}

export interface OfflineSwipeCheck {
  ok: boolean;
  reason?: string;
}

const QUEUE_PREFIX = 'scenemate.offline.swipes.v1.';

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function queueKey(userId: string): string {
  return QUEUE_PREFIX + userId;
}

export function offlineSwipeId(sessionId: string, swipe: Pick<SwipeRecord, 'userId' | 'movieId'>): string {
  return `${sessionId}:${swipe.userId || ''}:${swipe.movieId}`;
}

/** Queue only own swipes in active solo or two-device cloud rooms while offline. */
export function canQueueOfflineSwipe(input: {
  session: Pick<MovieSession, 'mode' | 'status' | 'memberIds' | 'updatedAt' | 'scheduledFor'>;
  actingUserId: string;
  signedInUserId: string;
  online: boolean;
  cloud: boolean;
  now?: number;
}): OfflineSwipeCheck {
  const { session, actingUserId, signedInUserId, online, cloud, now = Date.now() } = input;
  if (!cloud) return { ok: false, reason: 'Offline swipe queue only works for cloud rooms.' };
  if (online) return { ok: false, reason: 'You are online. This swipe can be sent now.' };
  if (actingUserId !== signedInUserId) return { ok: false, reason: 'Reconnect to swipe for your partner in a same-device room.' };
  if (session.mode === 'same_device') return { ok: false, reason: 'Offline swipes are only saved in solo or two-device rooms. Reconnect to continue this same-device night.' };
  if (!session.memberIds.includes(signedInUserId)) return { ok: false, reason: 'You are not part of this movie night.' };
  if (session.status !== 'swiping') return { ok: false, reason: 'This room is not open for swiping.' };
  if (isExpiredSession({ status: session.status, updatedAt: session.updatedAt, scheduledFor: session.scheduledFor }, now)) {
    return { ok: false, reason: 'This room has expired.' };
  }
  return { ok: true };
}

export function readOfflineSwipes(userId: string, storage: Storage | null = defaultStorage()): QueuedSwipe[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(queueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is QueuedSwipe => {
      if (!item || typeof item !== 'object') return false;
      const entry = item as Partial<QueuedSwipe>;
      return typeof entry.id === 'string' && typeof entry.sessionId === 'string'
        && Boolean(entry.swipe) && typeof entry.swipe === 'object'
        && typeof entry.swipe?.userId === 'string' && typeof entry.swipe?.movieId === 'string'
        && typeof entry.swipe?.decision === 'string' && typeof entry.swipe?.at === 'number';
    });
  } catch {
    return [];
  }
}

function writeOfflineSwipes(userId: string, items: QueuedSwipe[], storage: Storage | null): void {
  if (!storage) return;
  try {
    if (items.length) storage.setItem(queueKey(userId), JSON.stringify(items));
    else storage.removeItem(queueKey(userId));
  } catch {
    // Storage may be full or blocked. The swipe still lives in memory for this page.
  }
}

/** Adds a swipe to the per-user queue. The same session/user/movie replaces an older pending copy. */
export function enqueueOfflineSwipe(
  userId: string,
  sessionId: string,
  swipe: SwipeRecord & { userId: string },
  storage: Storage | null = defaultStorage(),
): QueuedSwipe[] {
  const items = readOfflineSwipes(userId, storage);
  const id = offlineSwipeId(sessionId, swipe);
  const next = [
    ...items.filter((item) => item.id !== id),
    { id, sessionId, swipe: { ...swipe }, queuedAt: new Date().toISOString() },
  ];
  writeOfflineSwipes(userId, next, storage);
  return next;
}

export function removeOfflineSwipe(
  userId: string,
  swipeId: string,
  storage: Storage | null = defaultStorage(),
): QueuedSwipe[] {
  const next = readOfflineSwipes(userId, storage).filter((item) => item.id !== swipeId);
  writeOfflineSwipes(userId, next, storage);
  return next;
}

export function clearOfflineSwipes(userId: string, storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(queueKey(userId));
  } catch {
    // Ignore unavailable storage.
  }
}

export interface OfflineFlushBackend {
  getSession(id: string): Promise<MovieSession | null>;
  addSwipe(sessionId: string, swipe: SwipeRecord & { userId: string }): Promise<MovieSession | null>;
  updateProfile(userId: string, patch: { taste: TasteProfile }): Promise<unknown>;
}

export interface OfflineFlushResult {
  synced: number;
  dropped: number;
  remaining: number;
  stopped: boolean;
}

/**
 * Sends queued swipes in order after reconnect. Each swipe is checked against the
 * fresh room first. Rooms that moved on or expired drop the swipe. Network errors
 * stop the flush and keep the remaining queue for the next reconnect.
 */
export async function flushOfflineSwipes(options: {
  userId: string;
  backend: OfflineFlushBackend;
  getTaste: () => TasteProfile | null;
  online?: () => boolean;
  storage?: Storage | null;
  onSynced?: (session: MovieSession) => void;
}): Promise<OfflineFlushResult> {
  const { userId, backend, getTaste, online = () => true, storage = defaultStorage(), onSynced } = options;
  const queued = readOfflineSwipes(userId, storage);
  let synced = 0;
  let dropped = 0;
  let stopped = false;

  for (const item of queued) {
    if (!online()) { stopped = true; break; }
    if (item.swipe.userId !== userId) {
      removeOfflineSwipe(userId, item.id, storage);
      dropped += 1;
      continue;
    }
    try {
      const fresh = await backend.getSession(item.sessionId);
      if (!fresh) {
        removeOfflineSwipe(userId, item.id, storage);
        dropped += 1;
        continue;
      }
      if (!fresh.memberIds.includes(userId) || fresh.mode === 'same_device' || fresh.status !== 'swiping' || isExpiredSession(fresh)) {
        removeOfflineSwipe(userId, item.id, storage);
        dropped += 1;
        continue;
      }
      const saved = await backend.addSwipe(item.sessionId, item.swipe);
      removeOfflineSwipe(userId, item.id, storage);
      synced += 1;
      if (saved) onSynced?.(saved);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/not found|not part|not valid|not available|expired|invalid|missing/i.test(message)) {
        removeOfflineSwipe(userId, item.id, storage);
        dropped += 1;
        continue;
      }
      stopped = true;
      break;
    }
  }

  if (synced > 0 && dropped === 0) {
    const taste = getTaste();
    if (taste) {
      try { await backend.updateProfile(userId, { taste }); } catch { /* Next online refresh will retry the profile state. */ }
    }
  }

  return {
    synced,
    dropped,
    remaining: readOfflineSwipes(userId, storage).length,
    stopped,
  };
}
