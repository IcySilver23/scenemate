import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Movie } from '../types';
import { MovieServiceError, fetchLiveMovie, isThinMovie, resetMovieServiceStateForTests } from './movieService';

const completeMovie: Movie = {
  id: 'tmdb-603',
  tmdbId: 603,
  title: 'The Matrix',
  originalTitle: 'The Matrix',
  year: 1999,
  releaseDate: '1999-03-31',
  runtime: 136,
  genres: ['Action', 'Science Fiction'],
  keywords: ['simulated reality'],
  overview: 'A computer hacker learns the true nature of his reality.',
  tagline: 'Welcome to the Real World.',
  voteAverage: 8.2,
  voteCount: 25000,
  popularity: 100,
  posterPath: '/poster.jpg',
  backdropPath: '/backdrop.jpg',
  originalLanguage: 'en',
  director: 'Lana Wachowski',
  directors: ['Lana Wachowski', 'Lilly Wachowski'],
  cast: ['Keanu Reeves', 'Laurence Fishburne'],
  writers: ['Lilly Wachowski', 'Lana Wachowski'],
  contentRating: 'R',
  providers: { US: [{ name: 'Max' }] },
  providersUpdatedAt: '2026-12-22T00:00:00.000Z',
  source: 'tmdb',
};

afterEach(() => {
  resetMovieServiceStateForTests();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('isThinMovie', () => {
  it('accepts a full movie and flags missing scoring/detail metadata', () => {
    expect(isThinMovie(completeMovie)).toBe(false);
    expect(isThinMovie(null)).toBe(true);
    expect(isThinMovie({ ...completeMovie, runtime: 0 })).toBe(true);
    expect(isThinMovie({ ...completeMovie, genres: [] })).toBe(true);
    expect(isThinMovie({ ...completeMovie, overview: 'No synopsis is available yet.' })).toBe(true);
    expect(isThinMovie({ ...completeMovie, directors: undefined })).toBe(true);
    expect(isThinMovie({ ...completeMovie, cast: undefined })).toBe(true);
    expect(isThinMovie({ ...completeMovie, contentRating: undefined })).toBe(true);
    expect(isThinMovie({ ...completeMovie, providersUpdatedAt: undefined })).toBe(true);
  });
});

describe('fetchLiveMovie backfill', () => {
  it('refetches full TMDB details when the cached live movie is thin', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });

    const thinCached: Movie = {
      ...completeMovie,
      runtime: 136,
      cast: undefined,
      director: undefined,
      directors: undefined,
      writers: undefined,
      contentRating: undefined,
      providers: {},
      providersUpdatedAt: undefined,
    };
    const cacheKey = 'scenemate.moviecache.v3.movie:603:US';
    storage.set(cacheKey, JSON.stringify({ expires: Date.now() + 60_000, value: thinCached }));

    const details = {
      id: 603,
      title: 'The Matrix',
      original_title: 'The Matrix',
      release_date: '1999-03-31',
      runtime: 136,
      genres: [{ id: 28, name: 'Action' }, { id: 878, name: 'Science Fiction' }],
      keywords: { keywords: [{ name: 'simulated reality' }] },
      overview: 'A computer hacker learns the true nature of his reality.',
      tagline: 'Welcome to the Real World.',
      vote_average: 8.2,
      vote_count: 25000,
      popularity: 100,
      poster_path: '/poster.jpg',
      backdrop_path: '/backdrop.jpg',
      original_language: 'en',
      credits: {
        crew: [{ job: 'Director', name: 'Lana Wachowski' }, { job: 'Director', name: 'Lilly Wachowski' }],
        cast: [{ name: 'Keanu Reeves' }, { name: 'Laurence Fishburne' }],
      },
      videos: { results: [] },
      release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }] },
      'watch/providers': { results: { US: { link: 'https://www.themoviedb.org/movie/603/watch?locale=US', flatrate: [{ provider_id: 1899, provider_name: 'Max', logo_path: '/max.jpg' }] } } },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(details), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const movie = await fetchLiveMovie('tmdb-603', 'US');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(movie.runtime).toBe(136);
    expect(movie.directors).toEqual(['Lana Wachowski', 'Lilly Wachowski']);
    expect(movie.cast).toEqual(['Keanu Reeves', 'Laurence Fishburne']);
    expect(movie.contentRating).toBe('R');
    expect(movie.providers?.US?.[0]?.name).toBe('Max');
    expect(movie.providersUpdatedAt).toBeTruthy();
    expect(JSON.parse(storage.get(cacheKey)!).value.cast).toEqual(['Keanu Reeves', 'Laurence Fishburne']);

    await fetchLiveMovie('tmdb-603', 'US');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('prunes expired and oldest browser cache entries and keeps the new entry', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    const prefix = 'scenemate.moviecache.v3.';
    const now = Date.now();
    localStorage.setItem(prefix + 'expired:US', JSON.stringify({ expires: now - 8 * 24 * 60 * 60 * 1000, value: completeMovie }));
    localStorage.setItem(prefix + 'invalid:US', 'not-json');
    for (let i = 0; i < 165; i += 1) {
      localStorage.setItem(prefix + `old:${i}:US`, JSON.stringify({ expires: now + 60_000 + i, value: completeMovie }));
    }

    const details = {
      id: 604,
      title: 'Pruning Test',
      release_date: '2020-01-01',
      runtime: 100,
      genres: [{ id: 18, name: 'Drama' }],
      overview: 'A real overview long enough to store in the live movie cache.',
      credits: { crew: [{ job: 'Director', name: 'A Director' }], cast: [{ name: 'An Actor' }] },
      videos: { results: [] },
      release_dates: { results: [] },
      'watch/providers': { results: {} },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(details), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const movie = await fetchLiveMovie('tmdb-604', 'US');
    expect(movie.title).toBe('Pruning Test');
    expect(localStorage.getItem(prefix + 'expired:US')).toBeNull();
    expect(localStorage.getItem(prefix + 'invalid:US')).toBeNull();
    expect(localStorage.getItem(prefix + 'old:0:US')).toBeNull();
    expect(localStorage.getItem(prefix + 'movie:604:US')).not.toBeNull();
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    expect(keys.length).toBeLessThanOrEqual(160);
  });
});

describe('TMDB downtime handling', () => {
  const makeStorage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); },
      removeItem: (key: string) => { data.delete(key); },
    };
  };

  it('falls back to an expired cached movie when the network is unavailable', async () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { location: { origin: 'https://example.test', pathname: '/movie/tmdb-603' } });
    storage.setItem('scenemate.moviecache.v3.movie:603:US', JSON.stringify({ expires: Date.now() - 1000, value: completeMovie }));
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const movie = await fetchLiveMovie('tmdb-603', 'US');
    expect(movie.title).toBe('The Matrix');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const reports = JSON.parse(storage.getItem('scenemate.errors.v1') || '[]');
    expect(reports[0]).toMatchObject({ source: 'movie-service', context: { path: 'movie/603', reason: 'network' } });
  });

  it('maps a 503 to a friendly error, starts a cooldown and skips more requests', async () => {
    vi.stubGlobal('localStorage', makeStorage());
    vi.stubGlobal('window', { location: { origin: 'https://example.test', pathname: '/movie/tmdb-700' } });
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'The movie service is temporarily unavailable. Try again soon.' }),
      { status: 503, headers: { 'Content-Type': 'application/json', 'Retry-After': '45' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchLiveMovie('tmdb-700', 'US')).rejects.toMatchObject({
      name: 'MovieServiceError',
      kind: 'unavailable',
      message: 'The movie service is temporarily unavailable. Try again soon.',
      retryAfterSeconds: 45,
    });
    await expect(fetchLiveMovie('tmdb-701', 'US')).rejects.toBeInstanceOf(MovieServiceError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('uses a friendlier message when the Worker rate limit is reached', async () => {
    vi.stubGlobal('localStorage', makeStorage());
    vi.stubGlobal('window', { location: { origin: 'https://example.test', pathname: '/discover' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'Too many requests. Please wait a moment and try again.' }),
      { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '20' } },
    )));

    await expect(fetchLiveMovie('tmdb-702', 'US')).rejects.toMatchObject({
      kind: 'busy',
      message: 'The movie service is busy right now. Try again in a moment.',
      retryAfterSeconds: 20,
    });
  });
});
