import { describe, expect, it } from 'vitest';
import { canDeleteSession, isExpiredSession, ROOM_EXPIRY_MS } from './roomCleanup';

const now = Date.parse('2026-12-23T12:00:00.000Z');
const day = 24 * 60 * 60 * 1000;

function session(overrides: Partial<{ status: 'lobby' | 'swiping' | 'ready' | 'revealed' | 'confirmed' | 'needs_choice'; updatedAt: string; scheduledFor?: string; hostId: string }> = {}) {
  return {
    status: 'lobby' as const,
    updatedAt: new Date(now - 1000).toISOString(),
    hostId: 'host',
    ...overrides,
  };
}

describe('room cleanup', () => {
  it('expires old lobbies and unfinished nights after 7 days', () => {
    const old = new Date(now - ROOM_EXPIRY_MS - 1000).toISOString();
    expect(isExpiredSession(session({ status: 'lobby', updatedAt: old }), now)).toBe(true);
    expect(isExpiredSession(session({ status: 'swiping', updatedAt: old }), now)).toBe(true);
    expect(isExpiredSession(session({ status: 'ready', updatedAt: old }), now)).toBe(true);
    expect(isExpiredSession(session({ status: 'revealed', updatedAt: old }), now)).toBe(true);
    expect(isExpiredSession(session({ status: 'needs_choice', updatedAt: old }), now)).toBe(true);
    expect(isExpiredSession(session({ status: 'swiping', updatedAt: new Date(now - 2 * day).toISOString() }), now)).toBe(false);
  });

  it('keeps confirmed history and future scheduled lobbies', () => {
    const old = new Date(now - 365 * day).toISOString();
    expect(isExpiredSession(session({ status: 'confirmed', updatedAt: old }), now)).toBe(false);
    expect(isExpiredSession(session({ status: 'lobby', updatedAt: old, scheduledFor: new Date(now + 30 * day).toISOString() }), now)).toBe(false);
    expect(isExpiredSession(session({ status: 'lobby', updatedAt: old, scheduledFor: new Date(now - 10 * day).toISOString() }), now)).toBe(true);
  });

  it('allows only the host to delete unfinished rooms', () => {
    expect(canDeleteSession(session(), 'host')).toBe(true);
    expect(canDeleteSession(session(), 'partner')).toBe(false);
    expect(canDeleteSession(session(), undefined)).toBe(false);
    expect(canDeleteSession(session({ status: 'confirmed' }), 'host')).toBe(false);
  });
});
