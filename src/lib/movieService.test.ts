import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Movie } from '../types';
import {
  MovieServiceError, fetchLiveMovie, fetchTvmazeShow, getCachedTvmazeShow, getTvmazeCatalogPage, getTvmazeShowCandidates, isShowId, isThinMovie,
  loadSeedCatalog, resetMovieServiceStateForTests, resetTvmazeCatalogForTests, searchTvmazeCatalog,
} from './movieService';
import { defaultFilters } from './constants';
import { parseMoodText } from './moodParser';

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
  resetTvmazeCatalogForTests();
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
      'watch/providers': { results: { US: { link: 'https://www.themoviedb.org/movie/603/watch?locale=US', flatrate: [{ provider_id: 1899, provider_name: 'Max', logo_path: '/max.jpg' }], ads: [{ provider_id: 337, provider_name: 'Tubi', logo_path: '/tubi.jpg' }] } } },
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
    expect(movie.providers?.US?.[0]?.monetization).toEqual(['flatrate']);
    expect(movie.providers?.US?.[1]?.name).toBe('Tubi');
    expect(movie.providers?.US?.[1]?.monetization).toEqual(['ads']);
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

describe('live TV shows', () => {
  it('maps a TMDB TV show id to the show model and caches it under a TV key', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    const details = {
      id: 1396,
      name: 'Breaking Bad',
      original_name: 'Breaking Bad',
      first_air_date: '2008-01-20',
      episode_run_time: [47],
      genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }],
      keywords: { results: [{ name: 'drug trade' }] },
      overview: 'A chemistry teacher turns to crime.',
      tagline: '',
      vote_average: 8.9,
      vote_count: 14000,
      popularity: 200,
      poster_path: '/poster.jpg',
      backdrop_path: '/backdrop.jpg',
      original_language: 'en',
      spoken_languages: [],
      created_by: [{ name: 'Vince Gilligan' }],
      credits: { cast: [{ name: 'Bryan Cranston' }] },
      videos: { results: [] },
      content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-MA' }] },
      networks: [{ name: 'AMC' }],
      number_of_seasons: 5,
      status: 'Ended',
      'watch/providers': { results: { US: { link: 'https://www.themoviedb.org/tv/1396/watch?locale=US', flatrate: [{ provider_id: 1, provider_name: 'Netflix', logo_path: '/n.jpg' }] } } },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(details), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const show = await fetchLiveMovie('tmdb-tv-1396', 'US');
    expect(isShowId('tmdb-tv-1396')).toBe(true);
    expect(isShowId('tmdb-1396')).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/tv/1396');
    expect(show.id).toBe('tmdb-tv-1396');
    expect(show.kind).toBe('show');
    expect(show.title).toBe('Breaking Bad');
    expect(show.runtime).toBe(47);
    expect(show.seasons).toBe(5);
    expect(show.network).toBe('AMC');
    expect(show.genres).toEqual(['Drama', 'Crime']);
    expect(show.contentRating).toBe('TV-MA');
    expect(show.cast).toEqual(['Bryan Cranston']);
    expect(show.providers?.US?.[0]?.name).toBe('Netflix');
    expect(storage.has('scenemate.moviecache.v3.tv:1396:US')).toBe(true);

    await fetchLiveMovie('tmdb-tv-1396', 'US');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('full TVMaze show catalog shards', () => {
  const breaking = [169, 'Breaking Bad', 2008, 47, 'Drama|Crime', 'English', 9.2, 100, '1/308986.jpg'];
  const demoAnime = [1501, 'Demo Anime', 2008, 24, 'Anime|Action', 'Japanese', 8.5, 90, 'https://static.tvmaze.com/uploads/images/medium_portrait/2/2.jpg'];
  const hiddenAnime = [501, 'Hidden Anime', 2022, 24, 'Anime|Comedy', 'Japanese', 8.4, 92, '2/2.jpg'];
  const tooLong = [502, 'Too Long Show', 2020, 120, 'Drama', 'English', 8.8, 90, '3/3.jpg'];
  const scary = [503, 'Scary Show', 2019, 42, 'Horror', 'English', 7.9, 80, '4/4.jpg'];
  const demonSlayer = [41469, 'Demon Slayer', 2019, 31, 'Action|Anime|Fantasy|Horror', 'Japanese', 7.9, 98, '456/1140750.jpg'];
  const rows = [breaking, demoAnime, hiddenAnime, tooLong, scary];
  const manifest = {
    chunkSize: 300,
    browse: { all: rows.length, allChunks: 1, genres: { Animation: 2, Drama: 2, Comedy: 1, Horror: 1, Action: 1 } },
    search: { keys: ['br', 'de'] },
    words: { split: { br: ['bre'] } },
  };
  const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

  function shardFetch(extra?: (url: string) => Response | null) {
    return vi.fn().mockImplementation((url: string) => {
      const extraResponse = extra?.(url);
      if (extraResponse) return Promise.resolve(extraResponse);
      if (url.endsWith('/tvmaze/manifest.json')) return Promise.resolve(jsonResponse(manifest));
      if (url.endsWith('/tvmaze/browse/all-000.json')) return Promise.resolve(jsonResponse(rows));
      if (url.endsWith('/tvmaze/browse/animation-000.json')) return Promise.resolve(jsonResponse([demoAnime, hiddenAnime]));
      if (url.endsWith('/tvmaze/words/bre.json')) return Promise.resolve(jsonResponse([breaking]));
      if (url.endsWith('/tvmaze/words/sl.json')) return Promise.resolve(jsonResponse([demonSlayer]));
      if (url.endsWith('/tvmaze/search/br.json')) return Promise.resolve(jsonResponse([breaking]));
      if (url.endsWith('/tvmaze/search/de.json')) return Promise.resolve(jsonResponse([demoAnime]));
      return Promise.resolve(new Response('Not found', { status: 404 }));
    });
  }

  it('maps, searches and filters shows by fetching only the needed shard', async () => {
    const fetchMock = shardFetch();
    vi.stubGlobal('fetch', fetchMock);

    const all = await getTvmazeCatalogPage(1);
    expect(all.total).toBe(5);
    expect(all.totalPages).toBe(1);
    expect(all.movies.map((m) => m.id)).toEqual(['tvmaze-169', 'tvmaze-1501', 'tvmaze-501', 'tvmaze-502', 'tvmaze-503']);
    expect(all.movies[0]).toMatchObject({ kind: 'show', source: 'tvmaze', originalLanguage: 'en', genres: ['Drama', 'Crime'] });
    expect(all.movies[0].posterPath).toBe('https://static.tvmaze.com/uploads/images/medium_portrait/1/308986.jpg');
    expect(all.movies[1]).toMatchObject({ originalLanguage: 'ja', genres: ['Animation', 'Action'] });
    expect(all.movies[1].keywords).toContain('anime');

    const anime = await getTvmazeCatalogPage(1, 'Animation');
    expect(anime.total).toBe(2);
    expect(anime.movies.map((m) => m.title)).toEqual(['Demo Anime', 'Hidden Anime']);

    const found = await searchTvmazeCatalog('breaking');
    expect(found.results[0].id).toBe('tvmaze-169');
    expect(found.results[0].title).toBe('Breaking Bad');
    expect(isShowId('tvmaze-169')).toBe(true);

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.endsWith('tvmaze-shows.json'))).toBe(false);
    expect(urls.some((url) => url.endsWith('/tvmaze/browse/animation-000.json'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/tvmaze/words/bre.json'))).toBe(true);
    // Manifest, one all-browse chunk, one genre chunk, one word shard and one people lookup.
    expect(urls).toHaveLength(5);
    expect(urls.some((url) => url.includes('/search/people'))).toBe(true);

    // A word match anywhere in the title finds the show from a single small word shard.
    fetchMock.mockClear();
    const wordMatch = await searchTvmazeCatalog('slayer');
    expect(wordMatch.results.some((movie) => movie.id === 'tvmaze-41469' && movie.title === 'Demon Slayer')).toBe(true);
    const wordUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(wordUrls.some((url) => url.endsWith('/tvmaze/words/sl.json'))).toBe(true);
    expect(wordUrls.filter((url) => url.includes('/tvmaze/words/'))).toHaveLength(1);
  });

  it('matches cast and creator names across the full catalog through TVMaze people credits', async () => {
    await loadSeedCatalog();
    const catalogShow = (id: number, name: string, genres: string[]) => ({
      id, name, premiered: '2020-01-01', averageRuntime: 45, genres, language: 'English',
      summary: `<p>${name} summary.</p>`, rating: { average: 8 }, weight: 80, status: 'Running',
      network: { name: 'HBO' }, image: { medium: '' },
    });
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const fetchMock = shardFetch((url) => {
      if (url.includes('/search/people')) {
        const decoded = decodeURIComponent(url);
        if (decoded.includes('Bryan Cranston')) return json([{ score: 1, person: { id: 14245, name: 'Bryan Cranston' } }]);
        if (decoded.includes('Vince Gilligan')) return json([{ score: 1, person: { id: 31025, name: 'Vince Gilligan' } }]);
        return json([]);
      }
      if (url.includes('/people/14245/castcredits')) return json([{ _embedded: { show: catalogShow(5001, 'Full Cast Show', ['Drama']) } }]);
      if (url.includes('/people/14245/crewcredits')) return json([
        { type: 'Executive Producer', _embedded: { show: catalogShow(5003, 'Produced Show', ['Drama']) } },
      ]);
      if (url.includes('/people/31025/castcredits')) return json([]);
      if (url.includes('/people/31025/crewcredits')) return json([
        { type: 'Creator', _embedded: { show: catalogShow(5002, 'Created Show', ['Crime']) } },
        { type: 'Executive Producer', _embedded: { show: catalogShow(5004, 'Other Produced Show', ['Crime']) } },
      ]);
      return null;
    });
    vi.stubGlobal('fetch', fetchMock);

    const castResults = await searchTvmazeCatalog('Bryan Cranston');
    expect(castResults.results.some((movie) => movie.id === 'tvmaze-5001' && movie.title === 'Full Cast Show')).toBe(true);
    expect(castResults.results.some((movie) => movie.id === 'tvmaze-5003')).toBe(false);
    expect(castResults.results.some((movie) => movie.title === 'Breaking Bad')).toBe(true);

    const creatorResults = await searchTvmazeCatalog('Vince Gilligan');
    expect(creatorResults.results.some((movie) => movie.id === 'tvmaze-5002' && movie.title === 'Created Show')).toBe(true);
    expect(creatorResults.results.some((movie) => movie.id === 'tvmaze-5004')).toBe(false);
  });

  it('builds show-night candidates from a sample of chunks and applies filters', async () => {
    const fetchMock = shardFetch();
    vi.stubGlobal('fetch', fetchMock);

    const base = { ...defaultFilters('show'), maxRuntime: 90, yearFrom: 2000, yearTo: 2028, content: 'no_horror' as const };
    const pool = await getTvmazeShowCandidates(base, 'US');
    expect(pool.map((movie) => movie.title).sort()).toEqual(['Breaking Bad', 'Demo Anime', 'Hidden Anime']);
    expect(pool.find((movie) => movie.title === 'Hidden Anime')).toMatchObject({
      id: 'tvmaze-501', kind: 'show', source: 'tvmaze', genres: ['Animation', 'Comedy'], originalLanguage: 'ja',
    });
    expect(pool.find((movie) => movie.title === 'Hidden Anime')?.providers?.US?.length).toBeGreaterThan(0);

    const filtered = await getTvmazeShowCandidates({ ...base, excludedGenres: ['Animation'], content: 'no_horror' }, 'US');
    expect(filtered.map((movie) => movie.title)).toEqual(['Breaking Bad']);

    const japanese = await getTvmazeShowCandidates({ ...base, language: 'ja' }, 'US');
    expect(japanese.map((movie) => movie.title).sort()).toEqual(['Demo Anime', 'Hidden Anime']);

    const pinned = await getTvmazeShowCandidates({ ...base, maxRuntime: 20 }, 'US');
    expect(pinned).toEqual([]);

    const animeOnly = await getTvmazeShowCandidates(base, 'US', false, '', parseMoodText('anime'));
    expect(animeOnly.map((movie) => movie.title).sort()).toEqual(['Demo Anime', 'Hidden Anime']);
  });

  it('fetches a pinned show outside the sampled chunks on demand', async () => {
    const pinnedDetails = {
      id: 777,
      name: 'Hidden Pinned Show',
      premiered: '2022-01-01',
      averageRuntime: 45,
      genres: ['Drama'],
      language: 'English',
      summary: '<p>A pinned show outside the sample.</p>',
      rating: { average: 8 },
      weight: 90,
      status: 'Running',
      network: { name: 'HBO' },
      image: { medium: '7/7.jpg' },
    };
    const fetchMock = shardFetch((url) => (url.includes('/shows/777') ? jsonResponse(pinnedDetails) : null));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });

    const pool = await getTvmazeShowCandidates(defaultFilters('show'), 'US', false, 'tvmaze-777');
    expect(pool.some((movie) => movie.id === 'tvmaze-777' && movie.title === 'Hidden Pinned Show')).toBe(true);
  });

  it('loads full show details without fetching any catalog shard and caches them', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    });
    vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
    const details = {
      id: 999,
      name: 'Hidden Gem',
      premiered: '2021-04-02',
      averageRuntime: 30,
      genres: ['Anime', 'Comedy'],
      language: 'Japanese',
      summary: '<p>A hidden <b>gem</b> about a quiet town.</p>',
      rating: { average: 8.1 },
      weight: 95,
      status: 'Ended',
      network: { name: 'Tokyo MX' },
      image: { medium: 'https://static.tvmaze.com/uploads/images/medium_portrait/9/999.jpg', original: 'https://static.tvmaze.com/uploads/images/original_untouched/9/999.jpg' },
      _embedded: { cast: [{ person: { name: 'A Voice Actor' } }] },
    };
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/shows/999')) return Promise.resolve(jsonResponse(details));
      return Promise.resolve(new Response('Not found', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const show = await fetchTvmazeShow('tvmaze-999', 'US');
    expect(show.title).toBe('Hidden Gem');
    expect(show.overview).toBe('A hidden gem about a quiet town.');
    expect(show.cast).toEqual(['A Voice Actor']);
    expect(show.network).toBe('Tokyo MX');
    expect(show.showStatus).toBe('Ended');
    expect(show.genres).toEqual(['Animation', 'Comedy']);
    expect(show.releaseDate).toBe('2021-04-02');

    // A remembered show is available synchronously from memory and from localStorage after a reload.
    expect(getCachedTvmazeShow('tvmaze-999')).toMatchObject({ title: 'Hidden Gem', cast: ['A Voice Actor'] });
    resetTvmazeCatalogForTests();
    expect(getCachedTvmazeShow('tvmaze-999')).toMatchObject({ title: 'Hidden Gem', overview: 'A hidden gem about a quiet town.' });

    await fetchTvmazeShow('tvmaze-999', 'US');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/shows/999');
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
