import { useEffect, useRef, useState } from 'react';
import { PRESENCE_FRESH_MS, PRESENCE_HEARTBEAT_MS } from '../lib/presence';
import { isOnlineNow } from '../lib/offline';
import type { MovieSession } from '../types';

interface UsePresenceHeartbeatOptions {
  sessionId: string | undefined;
  userId: string | undefined;
  session: MovieSession | null;
  active: boolean;
  blocked?: () => boolean;
  touchPresence: (sessionId: string, userId: string, seenAt: number) => Promise<MovieSession | null>;
  /** Called with the saved time so the page can merge only lastSeenAt. */
  onSaved: (seenAt: number) => void;
}

/**
 * Keeps the signed-in user's lastSeenAt fresh while they are in a room, and
 * re-renders every few seconds so online/offline labels age without a refresh.
 * The backend changes only this user's lastSeenAt, so a heartbeat cannot
 * overwrite a partner's ready, mood or confirmation change.
 */
export function usePresenceHeartbeat(options: UsePresenceHeartbeatOptions): void {
  const latest = useRef(options);
  latest.current = options;
  const inFlight = useRef(false);
  const [, setTick] = useState(0);
  const sessionKey = options.session?.id;

  useEffect(() => {
    const interval = window.setInterval(() => setTick((t) => t + 1), 8000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!options.sessionId || !options.userId || !sessionKey) return;
    const touch = () => {
      const cur = latest.current;
      const userId = cur.userId;
      const sessionId = cur.sessionId;
      if (!userId || !sessionId || !cur.active || cur.blocked?.() || inFlight.current || !isOnlineNow()) return;
      const mine = cur.session?.participants?.[userId];
      if (!mine) return;
      if (Date.now() - mine.lastSeenAt < PRESENCE_FRESH_MS) return;
      inFlight.current = true;
      const seenAt = Date.now();
      void (async () => {
        try {
          const saved = await cur.touchPresence(sessionId, userId, seenAt);
          const final = latest.current;
          if (saved && final.session?.id === sessionId && final.active && !final.blocked?.()) final.onSaved(seenAt);
        } catch {
          // Presence is best effort. A failed heartbeat must not break the room.
        } finally {
          inFlight.current = false;
        }
      })();
    };
    touch();
    const onVisible = () => { if (document.visibilityState === 'visible') touch(); };
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(touch, PRESENCE_HEARTBEAT_MS);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [options.sessionId, options.userId, sessionKey, options.active]);
}
