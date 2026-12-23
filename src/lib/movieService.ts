import type { Movie, NightFilters, Provider } from '../types';
import { normalizeTitle } from './letterboxd';
import { getSeedMovieMap, getSeedMovies } from './seedCatalog';
import { reportError } from './errorReporting';

export { getSeedMovieMap, getSeedMovies, isSeedCatalogLoaded, loadSeedCatalog, seedCatalogAttribution } from './seedCatalog';

export type MovieSourceMode = 'live' | 'demo';

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';
const CACHE_PREFIX = 'scenemate.moviecache.v3.';
const DETAIL_TTL = 1000 * 60 * 60 * 24;
const PROVIDER_TTL = 1000 * 60 * 60 * 24 * 7;
const MOVIE_PROVIDER_TTL = 1000 * 60 * 60 * 12;
// Keep the browser cache well inside the localStorage quota; entries are removed by expiry first.
const MAX_CACHE_ENTRIES = 160;
const MAX_CACHE_CHARS = 1_500_000;
const CACHE_STALE_TTL = 1000 * 60 * 60 * 24 * 7;
const REQUEST_TIMEOUT_MS = 12_000;
const DETECT_TIMEOUT_MS = 5_000;
const DEFAULT_COOLDOWN_SECONDS = 30;
const MAX_COOLDOWN_SECONDS = 120;

const GENRE_BY_ID: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
  18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
  9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller',
  10752: 'War', 37: 'Western',
};
const GENRE_ID_BY_NAME: Record<string, number> = Object.fromEntries(Object.entries(GENRE_BY_ID).map(([id, name]) => [name, Number(id)]));

let sourceMode: MovieSourceMode | null = null;
let sourcePromise: Promise<MovieSourceMode> | null = null;

export type MovieServiceErrorKind = 'offline' | 'timeout' | 'busy' | 'unavailable' | 'invalid' | 'not_found';

export class MovieServiceError extends Error {
  readonly kind: MovieServiceErrorKind;
  readonly status?: number;
  readonly retryAfterSeconds?: number;

  constructor(message: string, kind: MovieServiceErrorKind = 'unavailable', options: { status?: number; retryAfterSeconds?: number } = {}) {
    super(message);
    this.name = 'MovieServiceError';
    this.kind = kind;
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

let cooldownUntil = 0;
let cooldownKind: MovieServiceErrorKind = 'unavailable';
let cooldownMessage = '';
let cooldownStatus: number | undefined;

/** True for errors where a saved cache copy may be used instead of failing the screen. */
export function isTransientMovieError(error: unknown): boolean {
  return error instanceof MovieServiceError && ['offline', 'timeout', 'busy', 'unavailable'].includes(error.kind);
}

function startCooldown(kind: MovieServiceErrorKind, message: string, seconds: number, status?: number): void {
  const safeSeconds = Math.min(MAX_COOLDOWN_SECONDS, Math.max(1, Math.ceil(seconds)));
  cooldownUntil = Date.now() + safeSeconds * 1000;
  cooldownKind = kind;
  cooldownMessage = message;
  cooldownStatus = status;
}

function activeCooldownError(): MovieServiceError | null {
  if (cooldownUntil <= Date.now()) {
    cooldownUntil = 0;
    return null;
  }
  return new MovieServiceError(cooldownMessage, cooldownKind, {
    status: cooldownStatus,
    retryAfterSeconds: Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000)),
  });
}

/** TMDB proxy base. Defaults to the local dev proxy; set VITE_TMDB_PROXY_URL to the Cloudflare Worker URL in production. */
const TMDB_PROXY_BASE = (import.meta.env.VITE_TMDB_PROXY_URL || '/api/tmdb').trim().replace(/\/+$/, '');

export function tmdbProxyUrl(path: string): string {
  return `${TMDB_PROXY_BASE}/${path.replace(/^\/+/, '')}`;
}

export function imageUrl(path: string | null | undefined, size = 'w500'): string {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path.startsWith('/') ? path : `/${path}`}`;
}

export function posterUrl(movie: Movie, size: 'w342' | 'w500' | 'w780' = 'w500'): string {
  return imageUrl(movie.posterPath, size);
}

/** Responsive image candidates for TMDB artwork. Returns undefined for external or missing paths. */
export function imageSrcSet(path: string | null | undefined, widths: readonly string[] = ['w342', 'w500', 'w780']): string | undefined {
  if (!path || /^https?:\/\//.test(path)) return undefined;
  return widths.map((width) => `${imageUrl(path, width)} ${width.replace(/^w/, '')}w`).join(', ');
}

export function backdropUrl(movie: Movie, size: 'w780' | 'w1280' | 'original' = 'w1280'): string {
  return imageUrl(movie.backdropPath, size);
}

export function providerLogoUrl(provider: Provider): string {
  return provider.logoPath ? imageUrl(provider.logoPath, 'w92') : '';
}

export function instantSource(): MovieSourceMode {
  return sourceMode || 'demo';
}

/** Detects whether the server-side TMDB proxy has a token. Falls back to the demo catalog. */
export async function detectMovieSource(): Promise<MovieSourceMode> {
  if (sourceMode) return sourceMode;
  if (sourcePromise) return sourcePromise;
  sourcePromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DETECT_TIMEOUT_MS);
    try {
      const res = await fetch(tmdbProxyUrl('configuration'), { headers: { Accept: 'application/json' }, signal: controller.signal });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('application/json')) return 'demo';
      const json = await res.json() as { images?: { secure_base_url?: string } };
      return json.images?.secure_base_url ? 'live' : 'demo';
    } catch {
      return 'demo';
    } finally {
      clearTimeout(timer);
    }
  })();
  sourceMode = await sourcePromise;
  return sourceMode;
}

/** Test hook. */
export function setMovieSourceForTests(mode: MovieSourceMode | null): void {
  sourceMode = mode;
  sourcePromise = mode ? Promise.resolve(mode) : null;
}

/** Test hook: clears the downtime cooldown. */
export function resetMovieServiceStateForTests(): void {
  cooldownUntil = 0;
  cooldownKind = 'unavailable';
  cooldownMessage = '';
  cooldownStatus = undefined;
}

function readCache<T>(key: string, allowExpired = false): T | null {
  try {
    const fullKey = CACHE_PREFIX + key;
    const raw = localStorage.getItem(fullKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { expires?: unknown; value?: T };
    if (!parsed || typeof parsed.expires !== 'number' || !('value' in parsed)) {
      localStorage.removeItem(fullKey);
      return null;
    }
    // Expired entries stay available for a week as a read-only fallback when TMDB is down.
    const staleUntil = parsed.expires + CACHE_STALE_TTL;
    if (staleUntil <= Date.now()) {
      localStorage.removeItem(fullKey);
      return null;
    }
    if (!allowExpired && parsed.expires <= Date.now()) return null;
    return parsed.value as T;
  } catch {
    return null;
  }
}

/** Removes cache entries past their stale window, then the entries closest to expiry until the limits fit. */
function pruneCache(protectKey: string | null = null, maxEntries = MAX_CACHE_ENTRIES, maxChars = MAX_CACHE_CHARS): void {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.length !== 'number' || typeof localStorage.key !== 'function') return;
    const now = Date.now();
    const entries: { key: string; expires: number; chars: number }[] = [];
    let totalChars = 0;
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const fullKey = localStorage.key(i);
      if (!fullKey || !fullKey.startsWith(CACHE_PREFIX)) continue;
      const raw = localStorage.getItem(fullKey);
      if (raw === null) continue;
      let expires = 0;
      try {
        const parsed = JSON.parse(raw) as { expires?: unknown };
        if (typeof parsed?.expires === 'number') expires = parsed.expires;
      } catch {
        expires = 0;
      }
      if (expires + CACHE_STALE_TTL <= now) {
        localStorage.removeItem(fullKey);
        continue;
      }
      entries.push({ key: fullKey, expires, chars: raw.length });
      totalChars += raw.length;
    }
    entries.sort((a, b) => a.expires - b.expires);
    let remaining = entries.length;
    for (const entry of entries) {
      if (remaining <= maxEntries && totalChars <= maxChars) break;
      if (entry.key === protectKey) continue;
      localStorage.removeItem(entry.key);
      remaining -= 1;
      totalChars -= entry.chars;
    }
  } catch {
    // Storage may be blocked or unavailable. The app still works without the cache.
  }
}

function writeCache<T>(key: string, value: T, ttl: number): void {
  const fullKey = CACHE_PREFIX + key;
  const now = Date.now();
  const raw = JSON.stringify({ expires: now + ttl, staleUntil: now + ttl + CACHE_STALE_TTL, value });
  try {
    pruneCache(fullKey);
    localStorage.setItem(fullKey, raw);
    pruneCache(fullKey);
  } catch {
    // Quota may be full from other browser data; free older cache entries and retry once.
    pruneCache(fullKey, Math.floor(MAX_CACHE_ENTRIES / 2), Math.floor(MAX_CACHE_CHARS / 2));
    try {
      localStorage.setItem(fullKey, raw);
    } catch {
      // Storage may be full or blocked. The app still works without the cache.
    }
  }
}

function readRetryAfter(res: Response): number | null {
  const raw = res.headers.get('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(MAX_COOLDOWN_SECONDS, Math.max(1, Math.ceil(seconds)));
  const date = Date.parse(raw);
  if (Number.isFinite(date)) return Math.min(MAX_COOLDOWN_SECONDS, Math.max(1, Math.ceil((date - Date.now()) / 1000)));
  return null;
}

function cleanServiceMessage(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : '';
}

async function tmdb<T = Record<string, unknown>>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const cooldown = activeCooldownError();
  if (cooldown) throw cooldown;

  const url = new URL(tmdbProxyUrl(path), window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  let raw = '';
  try {
    res = await fetch(url.toString(), { headers: { Accept: 'application/json' }, signal: controller.signal });
    raw = await res.text();
  } catch (error) {
    clearTimeout(timer);
    const aborted = Boolean(error && typeof error === 'object' && ((error as { name?: string }).name === 'AbortError' || controller.signal.aborted));
    const message = aborted ? 'The movie service took too long to respond. Try again soon.' : 'Could not reach the movie service. Check your connection and try again.';
    if (aborted) startCooldown('timeout', message, 15);
    reportError(error, { source: 'movie-service', context: { path, reason: aborted ? 'timeout' : 'network' } });
    throw new MovieServiceError(message, aborted ? 'timeout' : 'offline', { retryAfterSeconds: 15 });
  } finally {
    clearTimeout(timer);
  }

  let json = {} as T & { error?: string; status_message?: string };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') json = parsed as T & { error?: string; status_message?: string };
  } catch {
    // Non-JSON error pages use the friendly status messages below.
  }

  if (res.ok) {
    cooldownUntil = 0;
    return json;
  }

  const status = res.status;
  const retryAfter = readRetryAfter(res) ?? undefined;
  const serverMessage = cleanServiceMessage(json.error) || cleanServiceMessage(json.status_message);

  if (status === 429) {
    const message = 'The movie service is busy right now. Try again in a moment.';
    const seconds = retryAfter ?? DEFAULT_COOLDOWN_SECONDS;
    startCooldown('busy', message, seconds, status);
    reportError(new Error(serverMessage || 'Movie service rate limited'), { source: 'movie-service', context: { path, status } });
    throw new MovieServiceError(message, 'busy', { status, retryAfterSeconds: seconds });
  }
  if (status >= 500) {
    const message = serverMessage || 'The movie service is temporarily unavailable. Try again soon.';
    const seconds = retryAfter ?? DEFAULT_COOLDOWN_SECONDS;
    startCooldown('unavailable', message, seconds, status);
    reportError(new Error(serverMessage || `Movie service error (${status})`), { source: 'movie-service', context: { path, status } });
    throw new MovieServiceError(message, 'unavailable', { status, retryAfterSeconds: seconds });
  }
  if (status === 401 || status === 403) {
    reportError(new Error(`Movie service auth error (${status})`), { source: 'movie-service', context: { path, status } });
    throw new MovieServiceError('The movie service is not configured correctly.', 'invalid', { status });
  }
  if (status === 404) {
    throw new MovieServiceError(serverMessage || 'That film could not be found.', 'not_found', { status });
  }
  reportError(new Error(serverMessage || `Movie service error (${status})`), { source: 'movie-service', context: { path, status } });
  throw new MovieServiceError(serverMessage || `Movie service error (${status})`, 'invalid', { status });
}

/** Returns fresh cache, or a stale copy up to a week old when the live service is down. */
async function withStaleCache<T>(cacheKey: string, load: () => Promise<T>): Promise<T> {
  const cached = readCache<T>(cacheKey);
  if (cached) return cached;
  try {
    return await load();
  } catch (error) {
    if (isTransientMovieError(error)) {
      const stale = readCache<T>(cacheKey, true);
      if (stale) return stale;
    }
    throw error;
  }
}

function normalizeProviderName(name: string): string {
  return name.toLowerCase().replace(/amazon|plus|\+|channel|network|tv/g, '').replace(/[^a-z0-9]/g, '');
}

function providersFromWatch(data: any, region: string): Provider[] {
  const entry = data?.results?.[region] || data?.results?.US;
  if (!entry) return [];
  const groups = [entry.flatrate, entry.free, entry.ads, entry.rent, entry.buy].filter(Boolean).flat() as any[];
  const seen = new Set<number>();
  const out: Provider[] = [];
  for (const p of groups) {
    if (!p || seen.has(p.provider_id)) continue;
    seen.add(p.provider_id);
    out.push({ name: p.provider_name, logoPath: p.logo_path });
  }
  return out.slice(0, 8);
}

function mapDetails(d: any, region: string): Movie {
  const date = d.release_date || '';
  const crew = (d.credits?.crew || []) as any[];
  const directors = [...new Set(crew.filter((c) => c.job === 'Director').map((c) => c.name))].slice(0, 3);
  const writers = [...new Set(crew.filter((c) => ['Writer', 'Screenplay', 'Story'].includes(c.job)).map((c) => c.name))].slice(0, 4);
  const videos = (d.videos?.results || []) as any[];
  const trailer = videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) || videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer') || videos.find((v) => v.site === 'YouTube');
  const watch = d['watch/providers'];
  const providers = providersFromWatch(watch, region);
  const watchEntry = watch?.results?.[region] || watch?.results?.US;
  const watchLink = typeof watchEntry?.link === 'string' && /^https?:\/\//i.test(watchEntry.link) ? watchEntry.link : '';
  const releaseDates = (d.release_dates?.results || []) as any[];
  const regionRelease = releaseDates.find((r) => r.iso_3166_1 === region)?.release_dates?.[0];
  const usRelease = releaseDates.find((r) => r.iso_3166_1 === 'US')?.release_dates?.[0];
  return {
    id: `tmdb-${d.id}`,
    tmdbId: d.id,
    title: d.title || d.original_title || 'Untitled',
    originalTitle: d.original_title || d.title,
    year: date ? Number(date.slice(0, 4)) : new Date().getFullYear(),
    releaseDate: date,
    runtime: d.runtime || 0,
    genres: (d.genres || []).map((g: any) => g.name).filter(Boolean),
    keywords: ((d.keywords?.keywords || []) as any[]).map((k) => k.name).slice(0, 30),
    overview: d.overview || 'No synopsis is available yet.',
    tagline: d.tagline || '',
    voteAverage: Math.round((d.vote_average || 0) * 10) / 10,
    voteCount: d.vote_count || 0,
    popularity: Math.round((d.popularity || 0) * 10) / 10,
    posterPath: d.poster_path || '',
    backdropPath: d.backdrop_path || '',
    originalLanguage: d.original_language || 'en',
    spokenLanguages: (d.spoken_languages || []).map((l: any) => l.english_name || l.name),
    director: directors[0] || '',
    directors,
    cast: ((d.credits?.cast || []) as any[]).slice(0, 10).map((c) => c.name),
    writers,
    contentRating: regionRelease?.certification || usRelease?.certification || null,
    trailerKey: trailer?.key || '',
    providers: providers.length ? { [region]: providers } : {},
    watchLink: watchLink || undefined,
    providersUpdatedAt: new Date().toISOString(),
    source: 'tmdb',
  };
}

function mapSummary(s: any): Movie {
  const date = s.release_date || '';
  return {
    id: `tmdb-${s.id}`,
    tmdbId: s.id,
    title: s.title || s.original_title || 'Untitled',
    originalTitle: s.original_title || s.title,
    year: date ? Number(date.slice(0, 4)) : new Date().getFullYear(),
    releaseDate: date,
    runtime: 0,
    genres: ((s.genre_ids || []) as number[]).map((id) => GENRE_BY_ID[id]).filter(Boolean),
    keywords: [],
    overview: s.overview || 'No synopsis is available yet.',
    voteAverage: Math.round((s.vote_average || 0) * 10) / 10,
    voteCount: s.vote_count || 0,
    popularity: Math.round((s.popularity || 0) * 10) / 10,
    posterPath: s.poster_path || '',
    backdropPath: s.backdrop_path || '',
    originalLanguage: s.original_language || 'en',
    providerOverrides: undefined,
    providers: {},
    source: 'tmdb',
  } as Movie;
}

const PLACEHOLDER_OVERVIEW = 'No synopsis is available yet.';

function hasRealOverview(overview: string | undefined): boolean {
  return Boolean(overview && overview.trim() && overview.trim() !== PLACEHOLDER_OVERVIEW);
}

/** True when a live movie lacks the metadata needed for details, scoring or providers. */
export function isThinMovie(movie: Movie | null | undefined): boolean {
  if (!movie) return true;
  return (
    !movie.runtime || movie.runtime <= 0 ||
    !movie.genres?.length ||
    !hasRealOverview(movie.overview) ||
    !Array.isArray(movie.directors) ||
    !Array.isArray(movie.cast) ||
    movie.contentRating === undefined ||
    !movie.providersUpdatedAt
  );
}

/** Fetches full TMDB details and caches them for 24 hours. Thin cached entries are fetched again. */
export async function fetchLiveMovie(id: string, region: string): Promise<Movie> {
  const numeric = Number(id.replace(/^tmdb-/, ''));
  if (!Number.isFinite(numeric)) throw new Error('Unknown movie id.');
  const cacheKey = `movie:${numeric}:${region}`;
  const cached = readCache<Movie>(cacheKey);
  if (cached && !isThinMovie(cached)) return cached;
  try {
    const data = await tmdb<any>(`movie/${numeric}`, {
      append_to_response: 'credits,keywords,videos,watch/providers,release_dates',
    });
    const movie = mapDetails(data, region);
    writeCache(cacheKey, movie, DETAIL_TTL);
    return movie;
  } catch (error) {
    if (isTransientMovieError(error)) {
      const stale = readCache<Movie>(cacheKey, true);
      if (stale) return stale;
    }
    throw error;
  }
}

export interface BrowsePage {
  movies: Movie[];
  page: number;
  totalPages: number;
}

export interface MovieSearchPage {
  results: Movie[];
  page: number;
  totalPages: number;
}

/**
 * Refreshes only a film's watch provider data and watch link when it is older than 12 hours.
 * Returns the same movie object when the data is still fresh. Throws on a network or TMDB error.
 */
export async function refreshMovieProviders(movie: Movie, region: string, force = false): Promise<Movie> {
  const numeric = movie.tmdbId ?? Number(movie.id.replace(/^tmdb-/, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return movie;
  const stamp = movie.providersUpdatedAt ? new Date(movie.providersUpdatedAt).getTime() : 0;
  if (!force && stamp && Date.now() - stamp < MOVIE_PROVIDER_TTL) return movie;
  const data = await tmdb<any>(`movie/${numeric}/watch/providers`);
  const providers = providersFromWatch(data, region);
  const entry = data?.results?.[region] || data?.results?.US;
  const watchLink = typeof entry?.link === 'string' && /^https?:\/\//i.test(entry.link) ? entry.link : '';
  const updated: Movie = {
    ...movie,
    tmdbId: numeric,
    providers: { ...(movie.providers || {}), [region]: providers },
    watchLink: watchLink || undefined,
    providersUpdatedAt: new Date().toISOString(),
  };
  const cacheKey = `movie:${numeric}:${region}`;
  if (readCache<Movie>(cacheKey)) writeCache(cacheKey, updated, DETAIL_TTL);
  return updated;
}

export async function getBrowseCatalog(mode: MovieSourceMode, region: string): Promise<Movie[]> {
  if (mode === 'demo') return getSeedMovies();
  const first = await getBrowsePage(region, 1);
  return first.movies;
}

/** One page of live browse lists (popular, top rated, now playing) with duplicates removed. */
export async function getBrowsePage(region: string, page = 1): Promise<BrowsePage> {
  const safePage = Math.max(1, Math.floor(page));
  const cacheKey = `browse:${region}:${safePage}`;
  return withStaleCache(cacheKey, async () => {
    const [popular, top, nowPlaying] = await Promise.all([
      tmdb<any>('movie/popular', { page: safePage, region }),
      tmdb<any>('movie/top_rated', { page: safePage, region }),
      tmdb<any>('movie/now_playing', { page: safePage, region }).catch(() => ({ results: [] })),
    ]);
    const seen = new Set<string>();
    const list: Movie[] = [];
    for (const row of [...(popular.results || []), ...(top.results || []), ...(nowPlaying.results || [])]) {
      const m = mapSummary(row);
      if (!seen.has(m.id) && m.posterPath) { seen.add(m.id); list.push(m); }
    }
    const totalPages = Math.max(
      1,
      ...[popular, top, nowPlaying].map((res) => Math.max(1, Math.min(500, Number(res?.total_pages) || 1))),
    );
    const out: BrowsePage = { movies: list, page: safePage, totalPages };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 6);
    return out;
  });
}

/** Live TMDB discover results limited to the chosen streaming services (and optional genre) in a region. */
export async function getDiscoverByServices(region: string, services: string[], genre: string, page = 1): Promise<BrowsePage> {
  const safePage = Math.max(1, Math.floor(page));
  const cacheKey = `discover:${region}:${services.map((s) => normalizeProviderName(s)).sort().join('|')}:${genre}:${safePage}`;
  return withStaleCache(cacheKey, async () => {
    const providers = await getRegionProviderList(region);
    const ids = providers
      .filter((p) => services.some((name) => normalizeProviderName(name) === normalizeProviderName(p.provider_name)))
      .map((p) => p.provider_id);
    if (!ids.length) return { movies: [], page: safePage, totalPages: 1 };
    const params: Record<string, string | number | undefined> = {
      include_adult: 'false',
      page: safePage,
      region,
      watch_region: region,
      with_watch_providers: ids.join('|'),
      with_watch_monetization_types: 'flatrate|free|ads|rent|buy',
      sort_by: 'popularity.desc',
      'vote_count.gte': 20,
    };
    const genreId = GENRE_ID_BY_NAME[genre];
    if (genreId) params.with_genres = genreId;
    const data = await tmdb<any>('discover/movie', params);
    const seen = new Set<string>();
    const movies: Movie[] = [];
    for (const row of (data.results || []) as any[]) {
      const m = mapSummary(row);
      if (!seen.has(m.id) && m.posterPath) { seen.add(m.id); movies.push(m); }
    }
    const out: BrowsePage = {
      movies,
      page: safePage,
      totalPages: Math.max(1, Math.min(500, Number(data.total_pages) || 1)),
    };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 6);
    return out;
  });
}

export async function getLiveLists(region: string): Promise<{ trending: Movie[]; popular: Movie[]; topRated: Movie[]; upcoming: Movie[] }> {
  const cacheKey = `lists:${region}`;
  return withStaleCache(cacheKey, async () => {
    const [trending, popular, topRated, upcoming] = await Promise.all([
      tmdb<any>('trending/movie/week'),
      tmdb<any>('movie/popular', { page: 1, region }),
      tmdb<any>('movie/top_rated', { page: 1 }),
      tmdb<any>('movie/upcoming', { page: 1, region }),
    ]);
    const convert = (rows: any[]) => (rows || []).map(mapSummary).filter((m: Movie) => m.posterPath);
    const out = {
      trending: convert(trending.results),
      popular: convert(popular.results),
      topRated: convert(topRated.results),
      upcoming: convert(upcoming.results).filter((m) => new Date(m.releaseDate).getTime() > Date.now() - 1000 * 60 * 60 * 24),
    };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 4);
    return out;
  });
}

export async function searchMoviesPage(query: string, mode: MovieSourceMode, region: string, page = 1): Promise<MovieSearchPage> {
  const q = query.trim();
  if (!q) return { results: [], page, totalPages: 1 };
  if (mode === 'demo') {
    if (page > 1) return { results: [], page, totalPages: 1 };
    const needle = q.toLowerCase();
    const terms = needle.split(/\s+/).filter(Boolean);
    const results = getSeedMovies()
      .map((m) => {
        const title = m.title.toLowerCase();
        let score = 0;
        if (title === needle) score += 100;
        if (title.startsWith(needle)) score += 40;
        if (title.includes(needle)) score += 25;
        if (m.originalTitle?.toLowerCase().includes(needle)) score += 15;
        for (const term of terms) {
          if (title.includes(term)) score += 8;
          if (m.keywords.some((k) => k.toLowerCase().includes(term))) score += 3;
          if (m.genres.some((g) => g.toLowerCase().includes(term))) score += 2;
          if (m.director?.toLowerCase().includes(term) || m.cast?.some((c) => c.toLowerCase().includes(term))) score += 2;
        }
        if (score > 0) score += Math.min(5, m.popularity / 40) + m.voteAverage / 5;
        return { m, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 30)
      .map((x) => x.m);
    return { results, page: 1, totalPages: 1 };
  }
  const safePage = Math.max(1, Math.floor(page));
  const cacheKey = `search:${region}:${q.toLowerCase()}:${safePage}`;
  return withStaleCache(cacheKey, async () => {
    const data = await tmdb<any>('search/movie', { query: q, include_adult: 'false', page: safePage, region });
    const out: MovieSearchPage = {
      results: ((data.results || []) as any[]).map(mapSummary).filter((m) => m.posterPath),
      page: safePage,
      totalPages: Math.max(1, Math.min(500, Number(data.total_pages) || 1)),
    };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 12);
    return out;
  });
}

/**
 * Returns up to 8 title-search candidates for matching an imported film.
 * Live mode asks TMDB search (with an optional release year); demo mode searches the bundled catalog.
 */
export async function searchMovieCandidates(query: string, mode: MovieSourceMode, region: string, year?: number): Promise<Movie[]> {
  const q = query.trim();
  if (!q) return [];
  if (mode === 'demo') {
    const target = normalizeTitle(q);
    const tokens = target.split(' ').filter(Boolean);
    return getSeedMovies()
      .map((movie) => {
        const title = normalizeTitle(movie.title);
        let score = 0;
        if (title === target) score += 100;
        else if (title.includes(target) || target.includes(title)) score += 45;
        else {
          const hits = tokens.filter((token) => title.includes(token)).length;
          if (!hits) return null;
          score += hits * 10;
        }
        if (year) {
          const diff = Math.abs(movie.year - year);
          if (diff === 0) score += 40;
          else if (diff <= 1) score += 20;
          else score -= 20;
        }
        return { movie, score };
      })
      .filter((item): item is { movie: Movie; score: number } => Boolean(item))
      .sort((a, b) => b.score - a.score || b.movie.popularity - a.movie.popularity)
      .slice(0, 8)
      .map((item) => item.movie);
  }
  const cacheKey = `match:${region}:${year ?? ''}:${q.toLowerCase()}`;
  return withStaleCache(cacheKey, async () => {
    const params: Record<string, string | number | undefined> = {
      query: q,
      include_adult: 'false',
      page: 1,
      region,
    };
    if (year) params.year = year;
    const data = await tmdb<any>('search/movie', params);
    const seen = new Set<string>();
    const results: Movie[] = [];
    for (const row of (data.results || []) as any[]) {
      const movie = mapSummary(row);
      if (seen.has(movie.id)) continue;
      seen.add(movie.id);
      results.push(movie);
      if (results.length >= 8) break;
    }
    writeCache(cacheKey, results, 1000 * 60 * 60 * 12);
    return results;
  });
}

export async function searchMovies(query: string, mode: MovieSourceMode, region: string): Promise<Movie[]> {
  const first = await searchMoviesPage(query, mode, region, 1);
  return first.results;
}

interface TmdbProviderRow { provider_id: number; provider_name: string; display_priority?: number }

export async function getRegionProviderList(region: string): Promise<TmdbProviderRow[]> {
  const cacheKey = `providers:${region}`;
  return withStaleCache(cacheKey, async () => {
    const data = await tmdb<any>('watch/providers/movie', { watch_region: region });
    const list = ((data.results || []) as TmdbProviderRow[]).sort((a, b) => (a.display_priority || 99) - (b.display_priority || 99));
    writeCache(cacheKey, list, PROVIDER_TTL);
    return list;
  });
}

async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      results[i] = await worker(items[i]);
    }
  });
  await Promise.all(runners);
  return results;
}

/** Builds a hydrated candidate pool for a live session. Hard filters are applied before fetching. */
export async function getLiveCandidates(filters: NightFilters, region: string, surprise = false): Promise<Movie[]> {
  const ids: number[] = [];
  const baseParams: Record<string, string | number | undefined> = {
    include_adult: 'false',
    'vote_count.gte': 80,
    'with_runtime.gte': 45,
    'with_runtime.lte': filters.maxRuntime,
    'primary_release_date.gte': `${filters.yearFrom}-01-01`,
    'primary_release_date.lte': `${filters.yearTo}-12-31`,
    watch_region: region,
  };
  if (filters.language !== 'any') {
    baseParams.with_original_language = filters.language === 'other' ? 'xx' : filters.language;
    if (filters.language === 'other') delete baseParams.with_original_language;
  }
  const excludedIds = filters.excludedGenres.map((g) => GENRE_ID_BY_NAME[g]).filter(Boolean);
  // Content restrictions exclude strong genres before hydration; tone checks happen in the engine too.
  if (filters.content === 'no_horror' && !filters.excludedGenres.includes('Horror')) excludedIds.push(GENRE_ID_BY_NAME.Horror);
  if (filters.content === 'family') {
    for (const g of ['Horror', 'Thriller', 'Crime', 'War']) if (!excludedIds.includes(GENRE_ID_BY_NAME[g])) excludedIds.push(GENRE_ID_BY_NAME[g]);
  }
  if (excludedIds.length) baseParams.without_genres = excludedIds.join(',');

  if (filters.services.length) {
    try {
      const providers = await getRegionProviderList(region);
      const selected = providers
        .filter((p) => filters.services.some((name) => normalizeProviderName(name) === normalizeProviderName(p.provider_name)))
        .map((p) => p.provider_id);
      if (selected.length) {
        baseParams.with_watch_providers = selected.join('|');
        baseParams.with_watch_monetization_types = 'flatrate|free|ads|rent|buy';
      }
    } catch {
      // The engine will apply provider names once details are hydrated.
    }
  }

  try {
    const pages = surprise ? [1, 2, 3] : [1, 2];
    const responses = await Promise.all([
      ...pages.map((page) => tmdb<any>('discover/movie', { ...baseParams, sort_by: surprise ? 'vote_average.desc' : 'popularity.desc', 'vote_count.gte': surprise ? 400 : 80, page })),
      tmdb<any>('discover/movie', { ...baseParams, sort_by: 'vote_average.desc', 'vote_count.gte': 900, page: 1 }),
    ]);
    for (const response of responses) for (const row of response.results || []) ids.push(row.id);
  } catch (error) {
    if (error instanceof MovieServiceError) throw error;
    throw new Error(error instanceof Error ? error.message : 'Could not load movies from TMDB.');
  }

  const unique = [...new Set(ids)].slice(0, 64);
  const regionCode = region;
  let transientError: unknown = null;
  const settled = await mapLimit(unique, 6, async (id) => {
    try {
      return await fetchLiveMovie(`tmdb-${id}`, regionCode);
    } catch (error) {
      if (isTransientMovieError(error) && !transientError) transientError = error;
      return null;
    }
  });
  const movies = settled.filter((m): m is Movie => Boolean(m && m.posterPath && m.backdropPath && m.runtime > 0 && m.genres.length));
  if (!movies.length && unique.length > 0 && transientError) throw transientError;
  return movies;
}

export async function getMovieById(id: string, mode: MovieSourceMode, region: string): Promise<Movie> {
  if (mode === 'demo') {
    const found = getSeedMovies().find((m) => m.id === id);
    if (!found) throw new Error('This film is not in the demo catalog. Add a TMDB key to load live movie data.');
    return found;
  }
  return fetchLiveMovie(id, region);
}

export function moviesProviderNames(movie: Movie, region: string): string[] {
  return (movie.providers?.[region] || []).map((p) => p.name);
}

export async function getQuickPickMovies(mode: MovieSourceMode, region: string): Promise<Movie[]> {
  if (mode === 'demo') {
    return [...getSeedMovies()].sort((a, b) => b.popularity - a.popularity).slice(0, 18);
  }
  const cacheKey = `quickpick:${region}`;
  const cached = readCache<Movie[]>(cacheKey);
  if (cached) return cached;
  try {
    const data = await tmdb<any>('movie/popular', { page: 1, region });
    const picks = ((data.results || []) as any[])
      .filter((r) => r.poster_path && r.vote_count > 300)
      .slice(0, 12)
      .map((r) => {
        const m = mapSummary(r);
        // Popular titles can be enriched later; quick picks only need stable ids and artwork.
        return m;
      });
    if (picks.length) {
      writeCache(cacheKey, picks, 1000 * 60 * 60 * 12);
      return picks;
    }
  } catch { /* fall through to the bundled real catalog */ }
  return [...getSeedMovies()].sort((a, b) => b.popularity - a.popularity).slice(0, 18);
}
