import { describe, expect, it } from 'vitest';
import { PRESENCE_ONLINE_MS, isPresenceOnline, lastSeenText, presenceDetail, withPresenceSeenAt } from './presence';
import { defaultFilters } from './constants';
import type { MovieSession, ParticipantState } from '../types';

function participant(lastSeenAt: number): ParticipantState {
  return { ready: false, mood: { text: '', tags: [] }, lastSeenAt };
}

describe('presence helpers', () => {
  it('treats a recent heartbeat as online and an old one as offline', () => {
    const now = 1_000_000;
    expect(isPresenceOnline(undefined, now)).toBe(false);
    expect(isPresenceOnline(participant(0), now)).toBe(false);
    expect(isPresenceOnline(participant(now - 1_000), now)).toBe(true);
    expect(isPresenceOnline(participant(now - PRESENCE_ONLINE_MS + 1), now)).toBe(true);
    expect(isPresenceOnline(participant(now - PRESENCE_ONLINE_MS), now)).toBe(false);
    expect(isPresenceOnline(participant(now - PRESENCE_ONLINE_MS - 1), now)).toBe(false);
  });

  it('describes online, offline and unseen partners', () => {
    const now = 1_000_000;
    expect(presenceDetail(participant(now - 2_000), now)).toBe('Online now');
    expect(presenceDetail(undefined, now)).toBe('Offline · not here yet');
    expect(presenceDetail(participant(0), now)).toBe('Offline · not here yet');
    const seen = participant(Date.now() - 5 * 60_000);
    expect(presenceDetail(seen)).toMatch(/^Offline · last seen 5m ago$/);
    expect(lastSeenText(undefined)).toBe('Not here yet');
    expect(lastSeenText(seen)).toMatch(/^Last seen 5m ago$/);
  });

  it('updates only one user lastSeenAt without changing partner ready or confirmation state', () => {
    const id = 'session-1';
    const session: MovieSession = {
      id, code: 'ROOM23', hostId: 'alex', memberIds: ['alex', 'sam'], coupleId: 'couple-1', mode: 'couple', status: 'revealed',
      filters: { ...defaultFilters(), allowRewatches: false },
      participants: {
        alex: { ready: true, mood: { text: 'cozy', tags: ['cozy'] }, lastSeenAt: 100 },
        sam: { ready: true, mood: { text: 'funny', tags: ['funny'] }, lastSeenAt: 200 },
      },
      swipes: [],
      confirmations: ['sam'],
      createdAt: new Date(100).toISOString(),
      updatedAt: new Date(200).toISOString(),
    };
    const next = withPresenceSeenAt(session, 'alex', 300);
    expect(next.participants.alex).toEqual({ ready: true, mood: { text: 'cozy', tags: ['cozy'] }, lastSeenAt: 300 });
    expect(next.participants.sam).toEqual(session.participants.sam);
    expect(next.confirmations).toEqual(['sam']);
    expect(next.status).toBe('revealed');
    expect(session.participants.alex.lastSeenAt).toBe(100);
    expect(withPresenceSeenAt(session, 'missing', 300)).toBe(session);
  });
});
