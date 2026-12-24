import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultFilters } from './constants';
import { clearOfflineSnapshot, isOnlineNow, readOfflineSnapshot, saveOfflineSnapshot } from './offline';
import type { MovieSession, UserProfile } from '../types';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.has(key) ? (this.data.get(key) as string) : null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

const profile: UserProfile = {
  id: 'user-1',
  email: 'alex@example.com',
  displayName: 'Alex',
  createdAt: '2026-12-23T00:00:00.000Z',
  onboardingComplete: true,
  region: 'US',
  timezone: 'America/New_York',
  taste: {
    favoriteMovies: [], favoriteGenres: [], favoriteThemes: [], favoritePeople: [], favoriteDirectors: [], favoriteActors: [],
    emotions: [], pacing: 'any', lengthPref: 'any', decades: [], languages: [], animation: 'ok', anime: 'ok',
    horrorTolerance: 0.5, experimental: 0.5, indieAffinity: 0.5, rated: {}, watched: [], inProgress: [], dislikedMovies: [],
    watchlist: [], swipeHistory: [],
  },
};

const session: MovieSession = {
  id: 'session-1', code: 'OFF123', hostId: 'user-1', memberIds: ['user-1'], mode: 'solo', status: 'swiping',
  filters: defaultFilters(), participants: {}, swipes: [], confirmations: [],
  createdAt: '2026-12-23T00:00:00.000Z', updatedAt: '2026-12-23T00:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('offline helpers', () => {
  it('reads the browser online flag safely', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(isOnlineNow()).toBe(false);
    vi.stubGlobal('navigator', { onLine: true });
    expect(isOnlineNow()).toBe(true);
  });

  it('saves, reads and clears a per-user offline snapshot', () => {
    const storage = new MemoryStorage();
    saveOfflineSnapshot('user-1', { profile, couple: null, partner: null, sessions: [session] }, storage);
    const snapshot = readOfflineSnapshot('user-1', storage);
    expect(snapshot?.profile.displayName).toBe('Alex');
    expect(snapshot?.sessions).toEqual([session]);
    expect(snapshot?.savedAt).toBeTruthy();
    expect(readOfflineSnapshot('other-user', storage)).toBeNull();
    clearOfflineSnapshot('user-1', storage);
    expect(readOfflineSnapshot('user-1', storage)).toBeNull();
  });

  it('ignores broken or mismatched snapshots', () => {
    const storage = new MemoryStorage();
    storage.setItem('scenemate.offline.v1.user-1', '{bad json');
    expect(readOfflineSnapshot('user-1', storage)).toBeNull();
    storage.setItem('scenemate.offline.v1.user-1', JSON.stringify({ profile: { ...profile, id: 'someone-else' }, sessions: [] }));
    expect(readOfflineSnapshot('user-1', storage)).toBeNull();
  });
});
