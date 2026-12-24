import { useCallback, useEffect, useState } from 'react';
import { getRegionProviderList, type MovieSourceMode } from '../lib/movieService';
import { getSeedMovies } from '../lib/seedCatalog';
import { STREAMING_SERVICES } from '../lib/constants';
import { buildServiceOptions, canonicalServiceKey } from '../lib/services';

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

function demoServiceNames(region: string): string[] {
  const names = new Set<string>();
  for (const movie of getSeedMovies()) {
    for (const provider of movie.providers?.[region] || []) names.add(provider.name);
  }
  if (!names.size) STREAMING_SERVICES.forEach((name) => names.add(name));
  return [...names];
}

/** All streaming service options for a region, including the grouped Free option. */
export function useServiceOptions(region: string, movieSource: MovieSourceMode) {
  const [options, setOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    if (movieSource !== 'live') {
      setOptions(buildServiceOptions(demoServiceNames(region)));
      setLoading(false);
      return;
    }
    setLoading(true);
    (async () => {
      try {
        const rows = await getRegionProviderList(region);
        if (alive) setOptions(buildServiceOptions(rows.map((row) => row.provider_name).filter(Boolean)));
      } catch {
        if (alive) setOptions(buildServiceOptions(STREAMING_SERVICES));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [region, movieSource]);

  return { options, loading };
}

/**
 * The streaming services the signed-in user has in the selected region.
 * Options come from the live TMDB region provider list, or the demo catalog in demo mode.
 * The selection is saved in this browser per user and region, and is shared by Discover and Watchlist.
 */
export function useMyServices(userId: string | undefined, region: string, movieSource: MovieSourceMode) {
  const { options, loading } = useServiceOptions(region, movieSource);
  const [selected, setSelected] = useState<string[]>(() => readSaved(userId, region));
  const [readyKey, setReadyKey] = useState('');
  const key = storageKey(userId, region);

  useEffect(() => {
    if (loading) return;
    if (!options.length) {
      setSelected([]);
      setReadyKey(key);
      return;
    }
    const saved = readSaved(userId, region)
      .map((name) => options.find((option) => option.toLowerCase() === name.toLowerCase() || canonicalServiceKey(option) === canonicalServiceKey(name)))
      .filter((name): name is string => Boolean(name));
    setSelected([...new Set(saved)]);
    setReadyKey(key);
  }, [options, loading, userId, region, key]);

  useEffect(() => {
    if (loading || readyKey !== key) return;
    try {
      localStorage.setItem(key, JSON.stringify(selected));
    } catch {
      // Storage can be blocked or full. The filter still works for this session.
    }
  }, [selected, loading, readyKey, key]);

  const toggle = useCallback((name: string) => {
    setSelected((prev) => (prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]));
  }, []);

  const clear = useCallback(() => setSelected([]), []);

  return { options, selected, toggle, clear, loading };
}
