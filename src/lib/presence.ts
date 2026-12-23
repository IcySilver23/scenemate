import { timeAgo } from './format';
import type { MovieSession, ParticipantState } from '../types';

/** How long a partner stays "online" after their last heartbeat. */
export const PRESENCE_ONLINE_MS = 45_000;
/** How often an open room sends a heartbeat. */
export const PRESENCE_HEARTBEAT_MS = 12_000;
/** Do not write another heartbeat while the last one is still fresh. */
export const PRESENCE_FRESH_MS = 10_000;

export function isPresenceOnline(participant: ParticipantState | undefined | null, now = Date.now()): boolean {
  return Boolean(participant && participant.lastSeenAt > 0 && now - participant.lastSeenAt < PRESENCE_ONLINE_MS);
}

export function presenceDetail(participant: ParticipantState | undefined | null, now = Date.now()): string {
  if (isPresenceOnline(participant, now)) return 'Online now';
  if (participant?.lastSeenAt) {
    return `Offline · last seen ${timeAgo(new Date(participant.lastSeenAt).toISOString())}`;
  }
  return 'Offline · not here yet';
}

export function lastSeenText(participant: ParticipantState | undefined | null): string {
  if (!participant?.lastSeenAt) return 'Not here yet';
  return `Last seen ${timeAgo(new Date(participant.lastSeenAt).toISOString())}`;
}

/** Merge only one user's lastSeenAt into a session, keeping all other participant fields. */
export function withPresenceSeenAt(session: MovieSession, userId: string, seenAt: number): MovieSession {
  const mine = session.participants?.[userId];
  if (!mine) return session;
  return {
    ...session,
    participants: { ...session.participants, [userId]: { ...mine, lastSeenAt: seenAt } },
  };
}
