import { useEffect, useRef, useState } from 'react';
import { PRESENCE_FRESH_MS, PRESENCE_HEARTBEAT_MS } from '../lib/presence';
import type { MovieSession } from '../types';

interface UsePresenceHeartbeatOptions {
  sessionId: string | undefined;
  userId: string | undefined;
  session: MovieSession | null;
  active: boolean;
  blocked?: () => boolean;
  getSession: (id: string) => Promise<MovieSession | null>;
  updateSession: (id: string, patch: Partial<MovieSession>) => Promise<MovieSession>;
  onSaved: (session: MovieSession) => void;
}

/**
 * Keeps the signed-in user's lastSeenAt fresh while they are in a room, and
 * re-renders every few seconds so online/offline labels age without a refresh.
 * A heartbeat reads the latest session first so it does not overwrite a ready
 * state, mood note or swipe from the other person.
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
      if (!userId || !sessionId || !cur.active || cur.blocked?.() || inFlight.current) return;
      const mine = cur.session?.participants?.[userId];
      if (!mine) return;
      if (Date.now() - mine.lastSeenAt < PRESENCE_FRESH_MS) return;
      inFlight.current = true;
      void (async () => {
        try {
          const fresh = await cur.getSession(sessionId);
          const after = latest.current;
          if (!fresh || !after.active || after.blocked?.()) return;
          const freshMine = fresh.participants?.[userId];
          if (!freshMine) return;
          if (Date.now() - freshMine.lastSeenAt < PRESENCE_FRESH_MS) return;
          const participants = { ...fresh.participants, [userId]: { ...freshMine, lastSeenAt: Date.now() } };
          const saved = await cur.updateSession(sessionId, { participants });
          const final = latest.current;
          if (final.session?.id === sessionId && final.active && !final.blocked?.()) final.onSaved(saved);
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
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(touch, PRESENCE_HEARTBEAT_MS);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [options.sessionId, options.userId, sessionKey, options.active]);
}
