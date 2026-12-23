import type { Couple, MovieSession, UserProfile } from '../types';

export interface OfflineSnapshot {
  profile: UserProfile;
  couple: Couple | null;
  partner: UserProfile | null;
  sessions: MovieSession[];
  savedAt: string;
}

const SNAPSHOT_PREFIX = 'scenemate.offline.v1.';

/** True when the browser reports a connection. Unknown environments count as online. */
export function isOnlineNow(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function snapshotKey(userId: string): string {
  return SNAPSHOT_PREFIX + userId;
}

/** Saves the last loaded cloud data so cached pages can render after an offline reload. */
export function saveOfflineSnapshot(
  userId: string,
  snapshot: Omit<OfflineSnapshot, 'savedAt'>,
  storage: Storage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(snapshotKey(userId), JSON.stringify({ ...snapshot, savedAt: new Date().toISOString() }));
  } catch {
    // Storage may be full or blocked. Offline cache is best effort.
  }
}

export function readOfflineSnapshot(userId: string, storage: Storage | null = defaultStorage()): OfflineSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(snapshotKey(userId));
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<OfflineSnapshot>;
    if (!data || typeof data !== 'object' || !data.profile || data.profile.id !== userId || !Array.isArray(data.sessions)) return null;
    return {
      profile: data.profile,
      couple: data.couple ?? null,
      partner: data.partner ?? null,
      sessions: data.sessions,
      savedAt: typeof data.savedAt === 'string' ? data.savedAt : '',
    };
  } catch {
    return null;
  }
}

export function clearOfflineSnapshot(userId: string, storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(snapshotKey(userId));
  } catch {
    // Ignore unavailable storage.
  }
}
