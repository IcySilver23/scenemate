import { useCallback, useEffect, useState } from 'react';
import type { MovieSession } from '../types';
import { useApp } from '../context/AppContext';

export function useSession(sessionId: string | undefined) {
  const { getSession, subscribeSession } = useApp();
  const [session, setSession] = useState<MovieSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (quiet = false) => {
    if (!sessionId) { setLoading(false); setError('Movie night not found.'); return; }
    if (!quiet) setLoading(true);
    try {
      const next = await getSession(sessionId);
      if (!next) setError('This movie night does not exist, has expired, or you are not part of it.');
      else { setError(null); setSession(next); }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this movie night.');
    } finally {
      setLoading(false);
    }
  }, [sessionId, getSession]);

  useEffect(() => {
    let alive = true;
    void refresh();
    if (!sessionId) return;
    const unsubscribe = subscribeSession(sessionId, () => {
      if (alive) void refresh(true);
    });
    const onFocus = () => { if (alive && document.visibilityState === 'visible') void refresh(true); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [sessionId, refresh, subscribeSession]);

  return { session, setSession, loading, error, refresh };
}
