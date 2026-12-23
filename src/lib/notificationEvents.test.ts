import { describe, expect, it } from 'vitest';
import { defaultFilters } from './constants';
import { detectNotificationEvents, type NotificationSnapshot } from './notificationEvents';
import type { Couple, MovieSession } from '../types';

const now = new Date().toISOString();
const user = 'user-1';
const partner = 'user-2';
const couple: Couple = {
  id: 'couple-1', memberIds: [user, partner], createdAt: now, sharedWatchlist: [], jointWatched: [], successful: [],
};

function session(overrides: Partial<MovieSession> = {}): MovieSession {
  return {
    id: 'session-1', code: 'NOTIFY', hostId: partner, memberIds: [user, partner], mode: 'couple', status: 'lobby',
    filters: defaultFilters(), participants: {}, swipes: [], confirmations: [], createdAt: now, updatedAt: now,
    ...overrides,
  };
}

function snapshot(overrides: Partial<NotificationSnapshot> = {}): NotificationSnapshot {
  return { userId: user, couple: null, sessions: [], ...overrides };
}

const context = { partnerName: 'Sam Partner', movieTitle: () => 'Inception' };

describe('notification event detection', () => {
  it('sets a baseline on the first snapshot and skips own actions', () => {
    const next = snapshot({ couple, sessions: [session({ hostId: user })] });
    expect(detectNotificationEvents(null, next, context)).toEqual([]);

    const startedOwn = detectNotificationEvents(
      snapshot({ sessions: [session({ hostId: user, status: 'lobby' })] }),
      snapshot({ sessions: [session({ hostId: user, status: 'swiping' })] }),
      context,
    );
    expect(startedOwn).toEqual([]);
  });

  it('notifies when a partner connects with an invite', () => {
    const events = detectNotificationEvents(
      snapshot({ couple: { ...couple, memberIds: [user] } }),
      snapshot({ couple }),
      context,
    );
    expect(events).toEqual([expect.objectContaining({
      kind: 'invite', title: 'Partner connected', url: '/couple',
      body: 'Sam joined with your invite. Open your couple profile to start planning.',
    })]);
  });

  it('notifies for a partner room invite and a partner joining the host room', () => {
    const partnerInvite = detectNotificationEvents(
      snapshot({ sessions: [] }),
      snapshot({ sessions: [session({ id: 'session-2', hostId: partner, memberIds: [partner, user] })] }),
      context,
    );
    expect(partnerInvite).toEqual([expect.objectContaining({ kind: 'room_invite', url: '/night/session-2/lobby' })]);

    const hostRoom = session({ hostId: user, memberIds: [user] });
    const joined = detectNotificationEvents(
      snapshot({ sessions: [hostRoom] }),
      snapshot({ sessions: [{ ...hostRoom, memberIds: [user, partner] }] }),
      context,
    );
    expect(joined).toEqual([expect.objectContaining({
      kind: 'room_join', title: 'Partner joined your movie night', url: '/night/session-1/lobby',
    })]);
  });

  it('notifies when a partner starts a night and confirms the film', () => {
    const start = detectNotificationEvents(
      snapshot({ sessions: [session({ status: 'lobby' })] }),
      snapshot({ sessions: [session({ status: 'swiping' })] }),
      context,
    );
    expect(start).toEqual([expect.objectContaining({
      kind: 'night_start', title: 'Movie night started', url: '/night/session-1/swipe',
      body: 'Sam started the night. Open the room to swipe.',
    })]);

    const beforeConfirm = session({ status: 'revealed', selectedMovieId: 'm1', confirmations: [user] });
    const afterConfirm = session({ status: 'confirmed', selectedMovieId: 'm1', confirmations: [user, partner] });
    const confirmed = detectNotificationEvents(
      snapshot({ sessions: [beforeConfirm] }),
      snapshot({ sessions: [afterConfirm] }),
      context,
    );
    expect(confirmed).toEqual([expect.objectContaining({
      kind: 'confirmation', title: 'Partner confirmed the film', url: '/night/session-1/reveal',
      body: 'Sam confirmed "Inception". Open the reveal to see the details.',
    })]);

    const ownConfirm = detectNotificationEvents(
      snapshot({ sessions: [{ ...beforeConfirm, confirmations: [] }] }),
      snapshot({ sessions: [{ ...beforeConfirm, confirmations: [user] }] }),
      context,
    );
    expect(ownConfirm.filter((e) => e.kind === 'confirmation')).toEqual([]);
  });
});
