import { describe, expect, it, vi } from 'vitest';
import { defaultFilters, normalizeTaste } from './constants';
import {
  canQueueOfflineSwipe, clearOfflineSwipes, enqueueOfflineSwipe, flushOfflineSwipes,
  offlineSwipeId, readOfflineSwipes, removeOfflineSwipe,
} from './offlineQueue';
import type { MovieSession, SwipeRecord, TasteProfile } from '../types';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.has(key) ? (this.data.get(key) as string) : null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

const now = new Date().toISOString();
const session: MovieSession = {
  id: 'room-1', code: 'QUEUE1', hostId: 'user-1', memberIds: ['user-1', 'user-2'], mode: 'couple', status: 'swiping',
  filters: defaultFilters(), participants: {}, swipes: [], confirmations: [], createdAt: now, updatedAt: now,
};

function swipe(movieId: string, at = 1000): SwipeRecord & { userId: string } {
  return { movieId, userId: 'user-1', decision: 'like', at, sessionId: 'room-1' };
}

const taste = normalizeTaste({});

describe('offline swipe queue', () => {
  it('queues only own swipes in active solo or two-device cloud rooms while offline', () => {
    const base = { session, actingUserId: 'user-1', signedInUserId: 'user-1', online: false, cloud: true, now: Date.parse(now) + 1000 };
    expect(canQueueOfflineSwipe(base)).toEqual({ ok: true });
    expect(canQueueOfflineSwipe({ ...base, actingUserId: 'user-2' }).ok).toBe(false);
    expect(canQueueOfflineSwipe({ ...base, session: { ...session, mode: 'same_device' } }).ok).toBe(false);
    expect(canQueueOfflineSwipe({ ...base, session: { ...session, status: 'revealed' } }).ok).toBe(false);
    expect(canQueueOfflineSwipe({ ...base, online: true }).ok).toBe(false);
    expect(canQueueOfflineSwipe({ ...base, cloud: false }).ok).toBe(false);
    expect(canQueueOfflineSwipe({ ...base, session: { ...session, memberIds: ['user-2'] } }).ok).toBe(false);
  });

  it('stores, deduplicates, removes and clears queued swipes per user', () => {
    const storage = new MemoryStorage();
    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-a'), storage);
    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-b'), storage);
    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-a', 2000), storage);
    const queued = readOfflineSwipes('user-1', storage);
    expect(queued.map((item) => item.swipe.movieId)).toEqual(['movie-b', 'movie-a']);
    expect(queued[1].swipe.at).toBe(2000);
    expect(readOfflineSwipes('user-2', storage)).toEqual([]);

    removeOfflineSwipe('user-1', offlineSwipeId('room-1', swipe('movie-b')), storage);
    expect(readOfflineSwipes('user-1', storage).map((item) => item.swipe.movieId)).toEqual(['movie-a']);
    clearOfflineSwipes('user-1', storage);
    expect(readOfflineSwipes('user-1', storage)).toEqual([]);
  });

  it('flushes queued swipes on reconnect in order, updates taste and reports synced sessions', async () => {
    const storage = new MemoryStorage();
    const syncedSessions: MovieSession[] = [];
    const backend = {
      getSession: vi.fn(async () => ({ ...session, swipes: [] })),
      addSwipe: vi.fn(async (_sessionId: string, sw: SwipeRecord & { userId: string }) => ({ ...session, swipes: [sw] })),
      updateProfile: vi.fn(async () => undefined),
    };
    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-a', 1000), storage);
    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-b', 2000), storage);

    const result = await flushOfflineSwipes({
      userId: 'user-1', backend, getTaste: () => taste, storage,
      onSynced: (s) => syncedSessions.push(s),
    });

    expect(result).toEqual({ synced: 2, dropped: 0, remaining: 0, stopped: false });
    expect(backend.addSwipe.mock.calls.map((call) => call[1].movieId)).toEqual(['movie-a', 'movie-b']);
    expect(backend.addSwipe.mock.calls.map((call) => call[1].at)).toEqual([1000, 2000]);
    expect(backend.updateProfile).toHaveBeenCalledWith('user-1', { taste });
    expect(syncedSessions).toHaveLength(2);
    expect(readOfflineSwipes('user-1', storage)).toEqual([]);
  });

  it('drops swipes for rooms that moved on and keeps the queue when the network fails', async () => {
    const storage = new MemoryStorage();
    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-a'), storage);
    const closedBackend = {
      getSession: vi.fn(async () => ({ ...session, status: 'revealed' as const })),
      addSwipe: vi.fn(async () => session),
      updateProfile: vi.fn(async () => undefined),
    };
    const closed = await flushOfflineSwipes({ userId: 'user-1', backend: closedBackend, getTaste: () => taste, storage });
    expect(closed).toEqual({ synced: 0, dropped: 1, remaining: 0, stopped: false });
    expect(closedBackend.addSwipe).not.toHaveBeenCalled();

    enqueueOfflineSwipe('user-1', 'room-1', swipe('movie-b'), storage);
    const offlineBackend = {
      getSession: vi.fn(async () => session),
      addSwipe: vi.fn(async () => { throw new Error('Failed to fetch'); }),
      updateProfile: vi.fn(async () => undefined),
    };
    const failed = await flushOfflineSwipes({ userId: 'user-1', backend: offlineBackend, getTaste: () => taste, storage });
    expect(failed).toEqual({ synced: 0, dropped: 0, remaining: 1, stopped: true });
    expect(readOfflineSwipes('user-1', storage)).toHaveLength(1);
  });
});
