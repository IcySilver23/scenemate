import { describe, expect, it } from 'vitest';
import { PRESENCE_ONLINE_MS, isPresenceOnline, lastSeenText, presenceDetail } from './presence';
import type { ParticipantState } from '../types';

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
});
