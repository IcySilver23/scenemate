import { describe, expect, it } from 'vitest';
import { buildAccountDataExport } from './dataExport';
import type { QueuedSwipe } from './offlineQueue';
import type { AuthUser, Couple, MovieSession, UserProfile } from '../types';
import { emptyTaste } from './constants';

const user: AuthUser = { id: 'alex-id', email: 'alex@example.com', displayName: 'Alex' };
const partner: UserProfile = {
  id: 'sam-id',
  email: 'sam@example.com',
  displayName: 'Sam',
  createdAt: '2026-01-01T00:00:00.000Z',
  onboardingComplete: true,
  region: 'US',
  taste: { ...emptyTaste(), rated: { 'tmdb-1': 5 } },
};
const profile: UserProfile = {
  id: 'alex-id',
  email: 'alex@example.com',
  displayName: 'Alex',
  createdAt: '2026-01-01T00:00:00.000Z',
  onboardingComplete: true,
  region: 'GB',
  taste: { ...emptyTaste(), rated: { 'tmdb-1': 4 } },
};
const couple: Couple = {
  id: 'couple-1',
  memberIds: ['alex-id', 'sam-id'],
  createdAt: '2026-01-02T00:00:00.000Z',
  sharedWatchlist: ['tmdb-1'],
  jointWatched: [],
  successful: [],
};
const session = { id: 'session-1', code: 'ABC123', memberIds: ['alex-id', 'sam-id'] } as MovieSession;

describe('buildAccountDataExport', () => {
  it('exports the profile, shared couple data and sessions', () => {
    const data = buildAccountDataExport({
      user,
      profile,
      partner,
      couple,
      sessions: [session],
      exportedAt: '2026-12-22T12:00:00.000Z',
    });

    expect(data).toMatchObject({
      app: 'SceneMate',
      formatVersion: 2,
      exportedAt: '2026-12-22T12:00:00.000Z',
      account: { id: 'alex-id', email: 'alex@example.com', displayName: 'Alex' },
      partner: { id: 'sam-id', displayName: 'Sam' },
    });
    expect(data.profile).toEqual(profile);
    expect(data.couple).toEqual(couple);
    expect(data.sessions).toEqual([session]);
    expect(data.partner).not.toHaveProperty('taste');
    expect(data.partner).not.toHaveProperty('email');
  });

  it('includes push devices, notification preference and pending offline swipes', () => {
    const pending: QueuedSwipe[] = [{ id: 's1:alex-id:m1', sessionId: 's1', swipe: { movieId: 'm1', userId: 'alex-id', decision: 'like', at: 1 }, queuedAt: '2026-12-22T12:00:00.000Z' }];
    const data = buildAccountDataExport({
      user,
      profile,
      pushSubscriptions: [{ endpoint: 'https://push.example/abc', createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-21T00:00:00.000Z' }],
      notificationsEnabled: true,
      pendingOfflineSwipes: pending,
    });
    expect(data.pushSubscriptions).toEqual([
      { endpoint: 'https://push.example/abc', createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-21T00:00:00.000Z' },
    ]);
    expect(data.browser).toEqual({ notificationsEnabled: true, pendingOfflineSwipes: pending });
  });

  it('uses safe defaults when there is no partner, couple or session history', () => {
    const data = buildAccountDataExport({ user: { ...user, email: '' }, profile: { ...profile, email: '' } });
    expect(data.partner).toBeNull();
    expect(data.couple).toBeNull();
    expect(data.sessions).toEqual([]);
    expect(data.pushSubscriptions).toEqual([]);
    expect(data.browser).toEqual({ notificationsEnabled: false, pendingOfflineSwipes: [] });
    expect(data.account.email).toBe('');
    expect(Number.isNaN(Date.parse(data.exportedAt))).toBe(false);
  });
});
