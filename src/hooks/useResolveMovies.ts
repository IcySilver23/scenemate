import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getMovieById } from '../lib/movieService';

/**
 * Resolves movie IDs that are not yet in the shared engine catalog.
 * Demo IDs resolve instantly from the seed catalog. Live IDs are fetched
 * one by one from the secure TMDB proxy and stored in memory.
 */
export function useResolveMovies(ids: string[]) {
  const { engineCatalog, movieSource, region, rememberMovie } = useApp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const key = useMemo(() => [...new Set(ids.filter(Boolean))].join(','), [ids]);

  useEffect(() => {
    const missing = key ? key.split(',') : [];
    // Reset failure memory when the requested set changes.
    setFailed((prev) => prev.filter((id) => missing.includes(id)));
    const toFetch = missing.filter((id) => !engineCatalog[id]);
    if (!toFetch.length) { setBusy(false); return; }
    if (toFetch.every((id) => failed.includes(id))) { setBusy(false); return; }
    let alive = true;
    setBusy(true);
    (async () => {
      const errors: string[] = [];
      await Promise.all(toFetch.map(async (id) => {
        try {
          const movie = await getMovieById(id, movieSource, region);
          if (alive) rememberMovie(movie);
        } catch {
          errors.push(id);
        }
      }));
      if (!alive) return;
      if (errors.length) setFailed((prev) => [...new Set([...prev, ...errors])]);
      setBusy(false);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, movieSource, region, tick, rememberMovie]);

  const retry = useCallback(() => {
    setFailed([]);
    setTick((t) => t + 1);
  }, []);

  return { engineCatalog, busy, failed, retry };
}
