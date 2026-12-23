import type { Couple, MovieSession } from '../types';

export type NotificationEventKind = 'invite' | 'room_invite' | 'room_join' | 'night_start' | 'confirmation';

export interface NotificationEvent {
  kind: NotificationEventKind;
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface NotificationSnapshot {
  userId: string;
  couple: Couple | null;
  sessions: MovieSession[];
}

export interface NotificationContext {
  partnerName?: string;
  movieTitle?: (movieId: string) => string | undefined;
}

/**
 * Finds partner actions worth a browser notification by comparing the last
 * refreshed state with the new state. The first snapshot only sets the baseline.
 */
export function detectNotificationEvents(
  prev: NotificationSnapshot | null,
  next: NotificationSnapshot,
  context: NotificationContext = {},
): NotificationEvent[] {
  if (!prev || prev.userId !== next.userId) return [];
  const events: NotificationEvent[] = [];
  const partnerName = (context.partnerName || '').trim().split(/\s+/)[0] || 'Your partner';

  if (
    prev.couple && next.couple
    && prev.couple.id === next.couple.id
    && prev.couple.memberIds.length === 1
    && next.couple.memberIds.length >= 2
    && next.couple.memberIds.includes(next.userId)
  ) {
    events.push({
      kind: 'invite',
      title: 'Partner connected',
      body: `${partnerName} joined with your invite. Open your couple profile to start planning.`,
      url: '/couple',
      tag: `invite-${next.couple.id}`,
    });
  }

  const prevById = new Map(prev.sessions.map((session) => [session.id, session]));
  for (const session of next.sessions) {
    if (!session.memberIds.includes(next.userId)) continue;
    const old = prevById.get(session.id);
    const isPartnerHost = session.hostId !== next.userId;

    if (!old) {
      if (isPartnerHost && session.status === 'lobby') {
        events.push({
          kind: 'room_invite',
          title: 'Movie night invite',
          body: `${partnerName} started a movie night. Open the lobby to join.`,
          url: `/night/${session.id}/lobby`,
          tag: `room-invite-${session.id}`,
        });
      }
      continue;
    }

    if (
      old.memberIds.includes(next.userId)
      && old.memberIds.length < session.memberIds.length
      && old.hostId === next.userId
    ) {
      events.push({
        kind: 'room_join',
        title: 'Partner joined your movie night',
        body: `${partnerName} joined room ${session.code}. Open the lobby when you are ready.`,
        url: `/night/${session.id}/lobby`,
        tag: `room-join-${session.id}-${session.memberIds.length}`,
      });
    }

    if (old.status === 'lobby' && session.status === 'swiping' && isPartnerHost) {
      events.push({
        kind: 'night_start',
        title: 'Movie night started',
        body: `${partnerName} started the night. Open the room to swipe.`,
        url: `/night/${session.id}/swipe`,
        tag: `night-start-${session.id}`,
      });
    }

    const oldConfirmations = new Set(old.confirmations || []);
    const newPartnerConfirmations = (session.confirmations || []).filter((id) => id !== next.userId && !oldConfirmations.has(id));
    if (newPartnerConfirmations.length > 0) {
      const movieId = session.selectedMovieId || session.result?.movieId;
      const movieTitle = movieId && context.movieTitle ? context.movieTitle(movieId) : undefined;
      events.push({
        kind: 'confirmation',
        title: 'Partner confirmed the film',
        body: `${partnerName} confirmed ${movieTitle ? `"${movieTitle}"` : 'the pick for tonight'}. Open the reveal to see the details.`,
        url: `/night/${session.id}/reveal`,
        tag: `confirm-${session.id}`,
      });
    }
  }

  return events;
}
