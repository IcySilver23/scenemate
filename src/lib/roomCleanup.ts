import type { MovieSession } from '../types';
import { isFutureSchedule } from './schedule';

export const ROOM_EXPIRY_DAYS = 7;
export const ROOM_EXPIRY_MS = ROOM_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

/**
 * Old lobbies and unfinished nights expire after 7 days without activity.
 * Confirmed nights stay in history, and a lobby scheduled for the future never expires.
 */
export function isExpiredSession(
  session: Pick<MovieSession, 'status' | 'updatedAt' | 'scheduledFor'>,
  now = Date.now(),
): boolean {
  if (session.status === 'confirmed') return false;
  if (session.status === 'lobby' && isFutureSchedule(session.scheduledFor, now)) return false;
  const updated = Date.parse(session.updatedAt);
  if (!Number.isFinite(updated)) return false;
  let lastActivity = updated;
  if (session.status === 'lobby' && session.scheduledFor) {
    const scheduled = Date.parse(session.scheduledFor);
    if (Number.isFinite(scheduled) && scheduled > lastActivity) lastActivity = scheduled;
  }
  return now - lastActivity > ROOM_EXPIRY_MS;
}

/** Only the host can delete a room, and confirmed history stays. */
export function canDeleteSession(
  session: Pick<MovieSession, 'status' | 'hostId'>,
  userId: string | undefined,
): boolean {
  return Boolean(userId) && session.hostId === userId && session.status !== 'confirmed';
}
