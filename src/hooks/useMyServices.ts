import { useCallback, useEffect, useState } from 'react';
import { getRegionProviderList, type MovieSourceMode } from '../lib/movieService';

const storageKey = (userId: string | undefined, region: string) => `scenemate.myservices.v1.${userId || 'guest'}.${region}`;

function readSaved(userId: string | undefined, region: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey(userId, region));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The streaming services the signed-in user has in the selected region.
 * Options come from the live TMDB region provider list. The selection is saved
 * in this browser per user and region, and is shared by Discover and Watchlist.
 */
export function useMyServices(userId: string | undefined, region: string, movieSource: MovieSourceMode) {
  const [options, setOptions] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>(() => readSaved(userId, region));
  const [loading, setLoading] = useState(false);
  const [readyKey, setReadyKey] = useState('');
  const key = storageKey(userId, region);

  useEffect(() => {
    let alive = true;
    if (movieSource !== 'live') {
      setOptions([]);
      setSelected([]);
      setLoading(false);
      setReadyKey('');
      return;
    }
    setLoading(true);
    (async () => {
      try {
        const rows = await getRegionProviderList(region);
        const names = rows.map((r) => r.provider_name).filter(Boolean).slice(0, 16);
        if (!alive) return;
        setOptions(names);
        const saved = readSaved(userId, region)
          .filter((name) => names.some((n) => n.toLowerCase() === name.toLowerCase()))
          .map((name) => names.find((n) => n.toLowerCase() === name.toLowerCase()) || name);
        setSelected(saved);
        setReadyKey(key);
      } catch {
        if (alive) {
          setOptions([]);
          setReadyKey(key);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [userId, region, movieSource, key]);

  useEffect(() => {
    if (movieSource !== 'live' || readyKey !== key) return;
    try {
      localStorage.setItem(key, JSON.stringify(selected));
    } catch {
      // Storage can be blocked or full. The filter still works for this session.
    }
  }, [selected, movieSource, readyKey, key]);

  const toggle = useCallback((name: string) => {
    setSelected((prev) => (prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]));
  }, []);

  const clear = useCallback(() => setSelected([]), []);

  return { options, selected, toggle, clear, loading };
}
