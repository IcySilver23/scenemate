import type { CastCreditRef, CrewCreditRef, MediaKind, MoodEntry, Movie, NightFilters, Provider, ProviderMonetization } from '../types';
import { MOOD_TOPICS, movieMatchesMood } from './moodParser';
import { normalizeTitle } from './letterboxd';
import { getSeedItems, getSeedMovies, getSeedShows } from './seedCatalog';
import { mediaKindOf } from './constants';
import { reportError } from './errorReporting';
import { FREE_SERVICES_OPTION, canonicalServiceKey, demoFreeProvider, isFreeServiceName, providerMatchesService } from './services';

export { getSeedMovieMap, getSeedItems, getSeedMovies, getSeedShows, isSeedCatalogLoaded, loadSeedCatalog, seedCatalogAttribution, seedShowAttribution } from './seedCatalog';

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

// TMDB uses a different genre list for TV. Map it onto the app's canonical genres.
const TV_GENRE_BY_ID: Record<number, string> = {
  16: 'Animation', 18: 'Drama', 35: 'Comedy', 37: 'Western', 80: 'Crime', 99: 'Documentary',
  27: 'Horror', 53: 'Thriller', 10749: 'Romance', 10751: 'Family', 9648: 'Mystery',
  10759: 'Action', 10762: 'Family', 10763: 'Documentary', 10764: 'Documentary',
  10765: 'Science Fiction', 10766: 'Drama', 10767: 'Documentary', 10768: 'War',
};
const TV_GENRE_ID_BY_NAME: Record<string, number> = {
  Action: 10759, Adventure: 10759, Animation: 16, Comedy: 35, Crime: 80, Documentary: 99,
  Drama: 18, Family: 10751, Fantasy: 10765, Mystery: 9648, 'Science Fiction': 10765,
  War: 10768, Western: 37, Horror: 27, Romance: 10749, Thriller: 53,
};
const TV_GENRE_NAME_MAP: Record<string, string> = {
  'Action & Adventure': 'Action', 'Sci-Fi & Fantasy': 'Science Fiction', 'War & Politics': 'War',
  Kids: 'Family', Soap: 'Drama', Reality: 'Documentary', Talk: 'Documentary', News: 'Documentary',
};

/** True for a show id: live TMDB tv shows and bundled/live TVMaze shows. Movie ids are tmdb-<id>. */
export function isShowId(id: string): boolean {
  return id.startsWith('tmdb-tv-') || id.startsWith('tvmaze-');
}

// ---- Full TVMaze show catalog (demo mode) ----
// public/tvmaze/ holds the catalog in small on-demand shards: 300-row browse chunks,
// title-prefix search shards, word-prefix shards and a tiny manifest. A show detail or one
// search fetches only a small part of the catalog.
const TVMAZE_SHARD_BASE = `${import.meta.env.BASE_URL || '/'}tvmaze/`;
const TVMAZE_API_BASE = 'https://api.tvmaze.com';
const TVMAZE_IMAGE_PREFIX = 'https://static.tvmaze.com/uploads/images/medium_portrait/';
const TVMAZE_PAGE_SIZE = 60;
const TVMAZE_SEARCH_PAGE_SIZE = 30;
const TVMAZE_REQUEST_TIMEOUT_MS = 15_000;
const TVMAZE_ASSET_TIMEOUT_MS = 12_000;
const TVMAZE_API_SEARCH_TIMEOUT_MS = 5_000;

// Compact row: [id, name, year, runtime, genresRaw, language, rating, weight, imagePath].
type TvmazeRow = [number, string, number, number, string, string, number, number, string];
interface TvmazeShardManifest {
  chunkSize: number;
  browse: { all: number; allChunks: number; genres: Record<string, number> };
  search: { keys: string[] };
  words: { split: Record<string, string[]> };
}

let tvmazeManifestPromise: Promise<TvmazeShardManifest> | null = null;
const tvmazeShardCache = new Map<string, TvmazeRow[]>();
const tvmazePeopleSearchCache = new Map<string, Movie[]>();
const tvmazeShowCache = new Map<string, Movie>();

const TVMAZE_GENRE_MAP: Record<string, string> = {
  Action: 'Action', Adventure: 'Adventure', Anime: 'Animation', Animation: 'Animation',
  Children: 'Family', Comedy: 'Comedy', Crime: 'Crime', Drama: 'Drama', Espionage: 'Thriller',
  Family: 'Family', Fantasy: 'Fantasy', History: 'History', Horror: 'Horror', Legal: 'Drama',
  Medical: 'Drama', Music: 'Music', Mystery: 'Mystery', Romance: 'Romance',
  'Science-Fiction': 'Science Fiction', Sports: 'Documentary', Supernatural: 'Fantasy',
  Thriller: 'Thriller', War: 'War', Western: 'Western', Documentary: 'Documentary',
  Nature: 'Documentary', Travel: 'Documentary', Food: 'Documentary', Reality: 'Documentary',
  'Talk Show': 'Documentary',
};

const TVMAZE_LANGUAGE_CODES: Record<string, string> = {
  English: 'en', Japanese: 'ja', Korean: 'ko', Spanish: 'es', French: 'fr', German: 'de',
  Italian: 'it', Chinese: 'zh', Mandarin: 'zh', Cantonese: 'zh', Hindi: 'hi', Portuguese: 'pt',
  Russian: 'ru', Swedish: 'sv', Danish: 'da', Norwegian: 'no', Dutch: 'nl', Polish: 'pl',
  Turkish: 'tr', Arabic: 'ar', Hebrew: 'he', Thai: 'th', Indonesian: 'id', Vietnamese: 'vi',
  Finnish: 'fi', Czech: 'cs', Hungarian: 'hu', Greek: 'el', Romanian: 'ro', Ukrainian: 'uk',
  Icelandic: 'is', Persian: 'fa', Tamil: 'ta', Telugu: 'te', Malayalam: 'ml', Kannada: 'kn',
};

const TVMAZE_REGION_PROVIDERS: Record<string, string[]> = {
  US: ['Netflix', 'Prime Video', 'Max', 'Disney+', 'Hulu', 'Apple TV+', 'Paramount+', 'Peacock'],
  GB: ['Netflix', 'Prime Video', 'Disney+', 'Max', 'Apple TV+', 'Paramount+', 'NOW'],
  CA: ['Netflix', 'Prime Video', 'Crave', 'Disney+', 'Apple TV+', 'Paramount+'],
  AU: ['Netflix', 'Prime Video', 'Disney+', 'Stan', 'Binge', 'Apple TV+'],
  DE: ['Netflix', 'Prime Video', 'Disney+', 'WOW', 'Apple TV+', 'Paramount+'],
  FR: ['Netflix', 'Prime Video', 'Disney+', 'Max', 'Canal+', 'Apple TV+'],
  IN: ['Netflix', 'Prime Video', 'JioHotstar', 'ZEE5', 'Apple TV+'],
  JP: ['Netflix', 'Prime Video', 'Disney+', 'U-NEXT', 'Apple TV+'],
  BR: ['Netflix', 'Prime Video', 'Max', 'Disney+', 'Globoplay', 'Apple TV+'],
};

function stripTvmazeHtml(value: unknown): string {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

function mapTvmazeGenres(rawGenres: string[]): string[] {
  const out: string[] = [];
  for (const raw of rawGenres) {
    const mapped = TVMAZE_GENRE_MAP[raw];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  return out.length ? out : ['Drama'];
}

function tvmazeProviders(seed: number): Record<string, Provider[]> {
  const providers: Record<string, Provider[]> = {};
  for (const [region, pool] of Object.entries(TVMAZE_REGION_PROVIDERS)) {
    const picked: string[] = [];
    for (let offset = 0; offset < Math.min(3, pool.length); offset += 1) {
      const name = pool[(seed * 2 + offset) % pool.length];
      if (!picked.includes(name)) picked.push(name);
    }
    const providersForRegion: Provider[] = picked.map((name) => ({ name }));
    const free = demoFreeProvider(region, `tvmaze-${seed}`);
    if (free) providersForRegion.push(free);
    providers[region] = providersForRegion;
  }
  return providers;
}

function tvmazeKeywordList(rawGenres: string[], genres: string[], language: string): string[] {
  const isAnime = rawGenres.includes('Anime') || (language === 'Japanese' && genres.includes('Animation'));
  return [...new Set([
    ...rawGenres.map((g) => g.toLowerCase()),
    ...(isAnime ? ['anime', 'manga'] : []),
  ])].slice(0, 12);
}

/** Maps a compact index row to the shared Movie model. Overview and cast load from TVMaze on the details page. */
function mapTvmazeRow(row: TvmazeRow, region?: string): Movie {
  const [numericId, title, year, runtime, genresRaw, language, rating, weight, imagePath] = row;
  const rawGenres = genresRaw ? genresRaw.split('|') : [];
  const genres = mapTvmazeGenres(rawGenres);
  const image = imagePath ? (/^https?:\/\//.test(imagePath) ? imagePath : `${TVMAZE_IMAGE_PREFIX}${imagePath}`) : '';
  const providers = tvmazeProviders(numericId);
  return {
    id: `tvmaze-${numericId}`,
    kind: 'show',
    title,
    originalTitle: title,
    year: year || 0,
    releaseDate: year ? `${year}-01-01` : '',
    runtime: runtime || 0,
    genres,
    keywords: tvmazeKeywordList(rawGenres, genres, language),
    overview: PLACEHOLDER_OVERVIEW,
    voteAverage: Math.round((rating || 0) * 10) / 10,
    voteCount: Math.max(500, Math.round((weight || 0) * 120)),
    popularity: weight || 0,
    posterPath: image,
    backdropPath: image,
    originalLanguage: TVMAZE_LANGUAGE_CODES[language] || 'en',
    spokenLanguages: language ? [language] : [],
    cast: [],
    providers: region ? { [region]: providers[region] || [] } : providers,
    source: 'tvmaze',
  };
}

/** Maps full TVMaze show details (with embedded cast) to the shared Movie model. */
function mapTvmazeDetails(data: any, base: Movie | undefined): Movie {
  const premiered = typeof data?.premiered === 'string' ? data.premiered : '';
  const rawGenres = Array.isArray(data?.genres) ? (data.genres as string[]) : [];
  const genres = mapTvmazeGenres(rawGenres);
  const language = typeof data?.language === 'string' ? data.language : '';
  const network = data?.network?.name || data?.webChannel?.name || '';
  const image = data?.image?.original || data?.image?.medium || '';
  const poster = data?.image?.medium || data?.image?.original || base?.posterPath || '';
  const rating = typeof data?.rating?.average === 'number' ? data.rating.average : base?.voteAverage || 0;
  const weight = typeof data?.weight === 'number' ? data.weight : base?.popularity || 0;
  const cast = ((data?._embedded?.cast || []) as any[])
    .slice(0, 8)
    .map((entry) => entry?.person?.name)
    .filter((name): name is string => Boolean(name));
  const title = data?.name || base?.title || 'Untitled';
  return {
    ...(base || {}),
    id: `tvmaze-${data?.id}`,
    kind: 'show',
    title,
    originalTitle: title,
    year: premiered ? Number(premiered.slice(0, 4)) || base?.year || 0 : base?.year || 0,
    releaseDate: premiered || base?.releaseDate || '',
    runtime: data?.averageRuntime || data?.runtime || base?.runtime || 0,
    genres,
    keywords: tvmazeKeywordList(rawGenres, genres, language),
    overview: stripTvmazeHtml(data?.summary) || base?.overview || PLACEHOLDER_OVERVIEW,
    tagline: network || base?.tagline || '',
    voteAverage: Math.round((rating || 0) * 10) / 10,
    voteCount: Math.max(500, Math.round(weight * 120)),
    popularity: weight,
    posterPath: poster,
    backdropPath: image || base?.backdropPath || '',
    originalLanguage: TVMAZE_LANGUAGE_CODES[language] || base?.originalLanguage || 'en',
    spokenLanguages: language ? [language] : base?.spokenLanguages || [],
    cast,
    network: network || base?.network || '',
    showStatus: data?.status || base?.showStatus || '',
    providers: base?.providers || tvmazeProviders(Number(data?.id) || 0),
    source: 'tvmaze',
  };
}

async function fetchTvmazeAsset<T>(path: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TVMAZE_ASSET_TIMEOUT_MS);
  try {
    const res = await fetch(`${TVMAZE_SHARD_BASE}${path}`, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Show catalog request failed (${res.status})`);
    return await res.json() as T;
  } catch (error) {
    reportError(error, { source: 'movie-service', context: { path: `tvmaze/${path}` } });
    throw new MovieServiceError('Could not load the show catalog. Check your connection and try again.', 'offline');
  } finally {
    clearTimeout(timer);
  }
}

async function loadTvmazeManifest(): Promise<TvmazeShardManifest> {
  if (!tvmazeManifestPromise) {
    tvmazeManifestPromise = fetchTvmazeAsset<TvmazeShardManifest>('manifest.json')
      .then((manifest) => {
        if (!manifest || !manifest.browse || !manifest.search || !manifest.words) {
          throw new MovieServiceError('Could not load the show catalog. Check your connection and try again.', 'offline');
        }
        return manifest;
      })
      .catch((error) => {
        tvmazeManifestPromise = null;
        throw error;
      });
  }
  return tvmazeManifestPromise;
}

function padShardIndex(index: number): string {
  return String(index).padStart(3, '0');
}

async function loadTvmazeShard(path: string): Promise<TvmazeRow[]> {
  const cached = tvmazeShardCache.get(path);
  if (cached) return cached;
  const rows = await fetchTvmazeAsset<TvmazeRow[]>(path);
  if (!Array.isArray(rows)) return [];
  if (tvmazeShardCache.size >= 60) {
    const oldest = tvmazeShardCache.keys().next().value;
    if (oldest) tvmazeShardCache.delete(oldest);
  }
  tvmazeShardCache.set(path, rows);
  return rows;
}

function genreSlug(genre: string): string {
  return normalizeSearchText(genre).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Test hook: clears the in-memory TVMaze catalog shards. */
export function resetTvmazeCatalogForTests(): void {
  tvmazeManifestPromise = null;
  tvmazeShardCache.clear();
  tvmazePeopleSearchCache.clear();
  tvmazeShowCache.clear();
}

/** Returns a remembered TVMaze show synchronously, from memory or localStorage, when it has a real summary. */
export function getCachedTvmazeShow(id: string): Movie | null {
  if (!isTvmazeShowId(id)) return null;
  const memory = tvmazeShowCache.get(id);
  if (memory && hasRealOverview(memory.overview)) return memory;
  const numeric = Number(id.replace(/^tvmaze-/, ''));
  if (!Number.isFinite(numeric)) return null;
  const cached = readCache<Movie>(`tvmaze:${numeric}`);
  if (cached && hasRealOverview(cached.overview)) {
    tvmazeShowCache.set(id, cached);
    return cached;
  }
  return null;
}

/** True when a show uses a TVMaze id (bundled or from the full catalog). */
export function isTvmazeShowId(id: string): boolean {
  return /^tvmaze-\d+$/.test(id);
}

function normalizeSearchText(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function mapGenreFilter(row: TvmazeRow): string[] {
  return mapTvmazeGenres(row[4] ? row[4].split('|') : []);
}

/** One page of TVMaze shows, ordered by audience rating and popularity. Fetches only the matching browse shard. */
export async function getTvmazeCatalogPage(page = 1, genre = 'All', pageSize = TVMAZE_PAGE_SIZE): Promise<BrowsePage> {
  const manifest = await loadTvmazeManifest();
  const safePage = Math.max(1, Math.floor(page));
  const size = Math.max(1, Math.floor(pageSize));
  const total = genre === 'All' ? manifest.browse.all : manifest.browse.genres[genre] ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const start = (safePage - 1) * size;
  const chunkIndex = Math.floor(start / manifest.chunkSize);
  const prefix = genre === 'All' ? 'all' : genreSlug(genre);
  const chunk = chunkIndex < manifest.browse.allChunks
    ? await loadTvmazeShard(`browse/${prefix}-${padShardIndex(chunkIndex)}.json`)
    : [];
  return {
    movies: chunk.slice(start % manifest.chunkSize, start % manifest.chunkSize + size).map((row) => mapTvmazeRow(row)),
    page: safePage,
    totalPages,
    total,
  };
}

/** Trending and top-rated rows for the demo show catalog, built from the first browse chunk. */
export async function getTvmazeCatalogLists(): Promise<{ trending: Movie[]; topRated: Movie[] }> {
  const rows = await loadTvmazeShard('browse/all-000.json');
  const top = rows.slice(0, 120).map((row) => mapTvmazeRow(row));
  const trending = [...top]
    .sort((a, b) => (b.popularity * 2 + b.voteAverage * 6) - (a.popularity * 2 + a.voteAverage * 6))
    .slice(0, 18);
  const topRated = [...top]
    .filter((m) => m.voteAverage > 7.5)
    .sort((a, b) => b.voteAverage - a.voteAverage || b.popularity - a.popularity)
    .slice(0, 18);
  return { trending, topRated };
}

/**
 * Builds a show-night candidate pool from the full TVMaze catalog (demo mode).
 * Hard filters are applied to the compact index first. The pool keeps the strongest
 * matches plus a random discovery sample, and always keeps a pinned show when it passes filters.
 * The session ranking then scores this pool with the normal engine.
 */
export async function getTvmazeShowCandidates(filters: NightFilters, region: string, surprise = false, pinnedId = '', mood?: MoodEntry): Promise<Movie[]> {
  const manifest = await loadTvmazeManifest();
  const seedById = new Map(getSeedShows().map((movie) => [movie.id, movie]));
  const pinnedNumeric = isTvmazeShowId(pinnedId) ? Number(pinnedId.replace(/^tvmaze-/, '')) : 0;
  const preferred = filters.preferredGenres || [];
  const language = filters.language || 'any';
  const hasMoodRequirements = Boolean((mood?.requiredTopics || []).length || (mood?.requiredGenres || []).length || mood?.nonEnglish);
  const allChunks = manifest.browse.allChunks;
  const maxChunks = Math.min(allChunks, 24);
  const spareChunks = Array.from({ length: Math.max(0, allChunks - 4) }, (_, i) => i + 4);
  const seenRows = new Set<number>();
  const eligible: { row: TvmazeRow; score: number }[] = [];

  const addRows = (rows: TvmazeRow[]) => {
    for (const row of rows) {
      if (seenRows.has(row[0])) continue;
      seenRows.add(row[0]);
      const runtime = row[3];
      if (!runtime || runtime > filters.maxRuntime) continue;
      const year = row[2];
      if (year < filters.yearFrom || year > filters.yearTo) continue;
      const genres = mapGenreFilter(row);
      if (filters.excludedGenres.some((genre) => genres.includes(genre))) continue;
      const languageCode = TVMAZE_LANGUAGE_CODES[row[5]] || 'en';
      if (language !== 'any') {
        if (language === 'other') {
          if (languageCode === 'en') continue;
        } else if (languageCode !== language) continue;
      }
      if (filters.services.length) {
        const available = tvmazeProviders(row[0])[region] || [];
        if (!filters.services.some((service) => available.some((provider) => providerMatchesService(provider, service)))) continue;
      }
      if (filters.content === 'no_horror' && genres.includes('Horror')) continue;
      if (filters.content === 'family' && genres.some((genre) => ['Horror', 'Thriller', 'Crime', 'War'].includes(genre))) continue;
      const rawGenres = row[4] ? row[4].split('|') : [];
      if (hasMoodRequirements) {
        const probe = {
          title: row[1],
          overview: '',
          genres,
          keywords: tvmazeKeywordList(rawGenres, genres, row[5] || ''),
          originalLanguage: languageCode,
          voteAverage: row[6],
          popularity: row[7],
        };
        if (!movieMatchesMood(mood, probe)) continue;
      }

      let score = (row[6] || 0) * 4 + (row[7] || 0) * 0.35 + Math.random() * (surprise ? 55 : 18);
      if (seedById.has(`tvmaze-${row[0]}`)) score += 9;
      score += preferred.filter((genre) => genres.includes(genre)).length * 12;
      if (hasMoodRequirements) {
        score += 180;
        if (mood?.unpopular && row[7] <= 60 && row[6] >= 6.8) score += 120;
      }
      if (row[0] === pinnedNumeric) score += 10_000;
      eligible.push({ row, score });
    }
  };

  const takeChunks = (count: number): number[] => {
    const picked: number[] = [];
    while (picked.length < count && spareChunks.length) {
      picked.push(...spareChunks.splice(Math.floor(Math.random() * spareChunks.length), 1));
    }
    return picked;
  };
  const loadChunks = async (ids: number[]) => {
    const chunks = await Promise.all(ids.map((id) => loadTvmazeShard(`browse/all-${padShardIndex(id)}.json`)));
    for (const chunk of chunks) addRows(chunk);
  };

  // Sample the highest-scored chunks plus random chunks so filters still see varied shows.
  const topIds = Array.from({ length: Math.min(4, allChunks) }, (_, i) => i);
  const initialIds = [...topIds, ...takeChunks(Math.min(allChunks, 8) - topIds.length)];
  await loadChunks(initialIds);
  let loadedChunks = initialIds.length;
  const targetEligible = hasMoodRequirements ? 140 : 300;
  while (eligible.length < targetEligible && loadedChunks < maxChunks && spareChunks.length) {
    const ids = takeChunks(Math.min(4, maxChunks - loadedChunks));
    if (!ids.length) break;
    loadedChunks += ids.length;
    await loadChunks(ids);
  }

  const movies: Movie[] = [];
  const addedIds = new Set<string>();
  if (eligible.length) {
    eligible.sort((a, b) => b.score - a.score);
    const selected = eligible.slice(0, hasMoodRequirements ? 320 : 240);
    const rest = eligible.slice(selected.length);
    const extraCount = Math.min(hasMoodRequirements ? 20 : 60, rest.length);
    for (let i = 0; i < extraCount; i += 1) {
      selected.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    }
    for (const { row } of selected) {
      const id = `tvmaze-${row[0]}`;
      // Bundled picks already have full summaries, cast and artwork.
      movies.push(seedById.get(id) || mapTvmazeRow(row, region));
      addedIds.add(id);
    }
  }

  // Topic requests such as "christmas" or "isekai" live anywhere in the full index.
  // Search the word and genre shards so the pool holds enough matching shows.
  if (mood && ((mood.requiredTopics || []).length || (mood.requiredGenres || []).length)) {
    const queries = new Set<string>();
    for (const topicId of mood.requiredTopics || []) {
      const topic = MOOD_TOPICS.find((t) => t.id === topicId);
      for (const term of (topic?.searchTerms || []).slice(0, 2)) queries.add(term);
    }
    for (const term of queries) {
      try {
        const found = await searchTvmazeCatalog(term, 1);
        for (const movie of found.results) {
          if (addedIds.has(movie.id) || !movieMatchesMood(mood, movie)) continue;
          if (movie.runtime > filters.maxRuntime) continue;
          if (movie.year && (movie.year < filters.yearFrom || movie.year > filters.yearTo)) continue;
          if (filters.excludedGenres.some((g) => movie.genres.includes(g))) continue;
          movies.push(seedById.get(movie.id) || movie);
          addedIds.add(movie.id);
        }
      } catch {
        // Keep the sampled pool when a topic search shard cannot load.
      }
    }
  }

  // A pinned show may sit outside the sampled chunks: fetch it on demand from TVMaze.
  if (pinnedId && isTvmazeShowId(pinnedId) && !movies.some((movie) => movie.id === pinnedId)) {
    try {
      movies.push(await fetchTvmazeShow(pinnedId, region));
    } catch {
      // Keep the sampled pool when the pinned show cannot be loaded.
    }
  }
  return movies;
}

// Keep this tokenizer and stop-word list in sync with scripts/write-show-shards.mjs.
const TVMAZE_WORD_STOP_WORDS = new Set((
  'the a an of and or to in on at for with from by is are my your me i it its as but not no be do does ' +
  'up out off we us he she they them his her their you all this that these those who what when where why ' +
  'how can will just so if then than too very into over under about after before between through during ' +
  'without within against among again once here there both each few more most other some such only own ' +
  'same until while because been being have has had was were did done would could should may might must shall am'
).split(' '));

function tvmazeSearchWords(value: string): string[] {
  return normalizeSearchText(value)
    .replace(/['\u2019]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 2 && !TVMAZE_WORD_STOP_WORDS.has(word));
}

const TVMAZE_GENRE_QUERIES: Record<string, string> = {
  action: 'Action', adventure: 'Adventure', animation: 'Animation', anime: 'Animation',
  comedy: 'Comedy', documentary: 'Documentary', drama: 'Drama', fantasy: 'Fantasy',
  horror: 'Horror', mystery: 'Mystery', romance: 'Romance', thriller: 'Thriller',
  'science fiction': 'Science Fiction', 'sci fi': 'Science Fiction',
};

function scoreTvmazeRowSearch(row: TvmazeRow, needle: string, terms: string[]): number {
  const title = normalizeSearchText(row[1]);
  let score = 0;
  if (title === needle) score += 100;
  if (title.startsWith(needle)) score += 40;
  if (title.includes(needle)) score += 25;
  const genres = row[4] ? row[4].toLowerCase() : '';
  for (const term of terms) {
    if (title.includes(term)) score += 8;
    else if (title.split(/[^a-z0-9]+/).some((word) => word.startsWith(term) && term.length >= 3)) score += 4;
    if (genres.includes(term)) score += 2;
  }
  if (score > 0) score += Math.min(5, row[7] / 40) + row[6] / 5;
  return score;
}

function scoreSeedShowSearch(movie: Movie, needle: string, terms: string[]): number {
  const title = normalizeSearchText(movie.title);
  const extra = normalizeSearchText(`${movie.genres.join(' ')} ${movie.keywords.join(' ')} ${(movie.cast || []).join(' ')}`);
  let score = 0;
  if (title === needle) score += 100;
  if (title.startsWith(needle)) score += 40;
  if (title.includes(needle)) score += 25;
  for (const term of terms) {
    if (title.includes(term)) score += 8;
    else if (title.split(/[^a-z0-9]+/).some((word) => word.startsWith(term) && term.length >= 3)) score += 4;
    if (extra.includes(term)) score += 2;
  }
  if (score > 0) score += Math.min(5, movie.popularity / 40) + movie.voteAverage / 5 + 3;
  return score;
}

async function searchTvmazePeopleApi(query: string): Promise<Movie[]> {
  const key = normalizeSearchText(query).trim();
  if (!key) return [];
  const cached = tvmazePeopleSearchCache.get(key);
  if (cached) return cached;
  const terms = key.split(/\s+/).filter(Boolean);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TVMAZE_API_SEARCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${TVMAZE_API_BASE}/search/people?q=${encodeURIComponent(query)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`TVMaze people search error (${res.status})`);
    const data = await res.json();
    const people = (Array.isArray(data) ? data : [])
      .map((item: any) => item?.person)
      .filter((person: any) => person && Number.isFinite(Number(person.id)) && person.name)
      .filter((person: any) => {
        const name = normalizeSearchText(String(person.name));
        return terms.every((term) => name.includes(term));
      })
      .slice(0, 4);
    if (!people.length) {
      tvmazePeopleSearchCache.set(key, []);
      return [];
    }
    const credits = await Promise.all(people.map(async (person: any) => {
      const numeric = Number(person.id);
      const headers = { Accept: 'application/json' };
      const [castRes, crewRes] = await Promise.all([
        fetch(`${TVMAZE_API_BASE}/people/${numeric}/castcredits?embed=show`, { headers, signal: controller.signal })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
        fetch(`${TVMAZE_API_BASE}/people/${numeric}/crewcredits?embed=show`, { headers, signal: controller.signal })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);
      return { person, cast: Array.isArray(castRes) ? castRes : [], crew: Array.isArray(crewRes) ? crewRes : [] };
    }));

    const scored = new Map<string, { movie: Movie; score: number }>();
    for (const { person, cast, crew } of credits) {
      const personBoost = normalizeSearchText(String(person.name)) === key ? 15 : 5;
      const addShow = (show: any, roleBoost: number) => {
        if (!show || !show.id || !show.name) return;
        const id = `tvmaze-${show.id}`;
        const rating = typeof show.rating?.average === 'number' ? show.rating.average : 0;
        const weight = typeof show.weight === 'number' ? show.weight : 0;
        const score = 35 + personBoost + roleBoost + Math.min(4, weight / 40) + rating / 5;
        const existing = scored.get(id);
        if (existing) existing.score = Math.max(existing.score, score) + 3;
        else scored.set(id, { movie: mapTvmazeDetails(show, undefined), score });
      };
      for (const entry of cast) addShow(entry?._embedded?.show, 0);
      for (const entry of crew) {
        const type = String(entry?.type || '');
        if (/^(creator|developer)$/i.test(type)) addShow(entry?._embedded?.show, 4);
      }
    }
    const movies = [...scored.values()]
      .sort((a, b) => b.score - a.score || b.movie.popularity - a.movie.popularity)
      .map((item) => item.movie);
    if (tvmazePeopleSearchCache.size >= 20) {
      const oldest = tvmazePeopleSearchCache.keys().next().value;
      if (oldest) tvmazePeopleSearchCache.delete(oldest);
    }
    tvmazePeopleSearchCache.set(key, movies);
    return movies;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function tvmazeWordShardPaths(manifest: TvmazeShardManifest, word: string): string[] {
  const prefix = word.slice(0, 2);
  const split = manifest.words.split[prefix];
  if (!split) return [`words/${prefix}.json`];
  if (word.length <= 2) return split.map((key) => `words/${key}.json`);
  return [`words/${(word + '__').slice(0, 3)}.json`];
}

function tvmazeTitleShardPaths(manifest: TvmazeShardManifest, needle: string): string[] {
  const compact = needle.replace(/[^a-z0-9]/g, '');
  if (compact.length >= 2) return [`search/${compact.slice(0, 2)}.json`];
  if (compact.length === 1) {
    return manifest.search.keys.filter((key) => key !== 'other' && key.startsWith(compact)).map((key) => `search/${key}.json`);
  }
  return ['search/other.json'];
}

/** Searches every show and anime: local word shards first, bundled picks, then TVMaze people search as a fallback. */
export async function searchTvmazeCatalog(query: string, page = 1): Promise<MovieSearchPage> {
  const q = query.trim();
  const safePage = Math.max(1, Math.floor(page));
  if (!q) return { results: [], page: 1, totalPages: 1 };
  const needle = normalizeSearchText(q).trim();
  const genreQuery = TVMAZE_GENRE_QUERIES[needle.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ')];
  if (genreQuery) {
    const pageData = await getTvmazeCatalogPage(safePage, genreQuery, TVMAZE_SEARCH_PAGE_SIZE);
    return { results: pageData.movies, page: safePage, totalPages: pageData.totalPages };
  }

  const manifest = await loadTvmazeManifest();
  // Word shards cover matches anywhere in a title, e.g. "Demon Slayer" for "slayer".
  // Large prefixes are split into three-letter shards, so common searches fetch a tiny file.
  const paths = new Set<string>();
  for (const word of tvmazeSearchWords(needle).slice(0, 4)) {
    for (const path of tvmazeWordShardPaths(manifest, word)) paths.add(path);
  }
  const shardPaths = paths.size ? [...paths] : tvmazeTitleShardPaths(manifest, needle);

  const chunks = await Promise.all(shardPaths.map((path) => loadTvmazeShard(path).catch(() => [] as TvmazeRow[])));
  const terms = needle.split(/\s+/).filter(Boolean);
  const merged = new Map<string, { movie: Movie; score: number }>();
  const seenRows = new Set<number>();
  for (const chunk of chunks) {
    for (const row of chunk) {
      if (seenRows.has(row[0])) continue;
      seenRows.add(row[0]);
      const score = scoreTvmazeRowSearch(row, needle, terms);
      if (score <= 0) continue;
      const movie = mapTvmazeRow(row);
      merged.set(movie.id, { movie, score });
    }
  }
  for (const seed of getSeedShows()) {
    const score = scoreSeedShowSearch(seed, needle, terms);
    if (score <= 0) continue;
    const existing = merged.get(seed.id);
    merged.set(seed.id, { movie: seed, score: Math.max(score, existing?.score || 0) + 2 });
  }

  const hasExact = [...merged.values()].some((item) => normalizeSearchText(item.movie.title) === needle);
  if (!hasExact) {
    const peopleMovies = await searchTvmazePeopleApi(q);
    for (const movie of peopleMovies) {
      const existing = merged.get(movie.id);
      const keepExisting = existing && hasRealOverview(existing.movie.overview);
      merged.set(movie.id, {
        movie: keepExisting ? existing.movie : movie,
        score: Math.max(existing?.score || 0, 42) + (existing ? 3 : 0),
      });
    }
  }

  const scored = [...merged.values()].sort((a, b) => b.score - a.score || b.movie.popularity - a.movie.popularity || b.movie.voteAverage - a.movie.voteAverage);
  const total = scored.length;
  const totalPages = Math.max(1, Math.ceil(total / TVMAZE_SEARCH_PAGE_SIZE));
  const start = (safePage - 1) * TVMAZE_SEARCH_PAGE_SIZE;
  return {
    results: scored.slice(start, start + TVMAZE_SEARCH_PAGE_SIZE).map((item) => item.movie),
    page: safePage,
    totalPages,
  };
}

/** Loads full TVMaze details (summary, cast, network) for a show id, with a local cache and a basic fallback. */
export async function fetchTvmazeShow(id: string, region: string): Promise<Movie> {
  const numeric = Number(id.replace(/^tvmaze-/, ''));
  if (!Number.isFinite(numeric)) throw new MovieServiceError('That show could not be found.', 'not_found');
  const cacheKey = `tvmaze:${numeric}`;
  const cached = getCachedTvmazeShow(id);
  if (cached) return cached;
  // Details come straight from the small TVMaze show endpoint; no catalog shard is needed.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TVMAZE_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${TVMAZE_API_BASE}/shows/${numeric}?embed=cast`, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (res.status === 404) throw new MovieServiceError('That show could not be found.', 'not_found', { status: 404 });
    if (!res.ok) throw new Error(`TVMaze error (${res.status})`);
    const data = await res.json();
    const movie = mapTvmazeDetails(data, undefined);
    writeCache(cacheKey, movie, DETAIL_TTL);
    tvmazeShowCache.set(id, movie);
    return movie;
  } catch (error) {
    if (error instanceof MovieServiceError) throw error;
    const stale = readCache<Movie>(cacheKey, true);
    if (stale) {
      if (hasRealOverview(stale.overview)) tvmazeShowCache.set(id, stale);
      return stale;
    }
    reportError(error, { source: 'movie-service', context: { path: `tvmaze/${numeric}`, region } });
    throw new MovieServiceError('Show details could not be loaded. Check your connection and try again.', 'offline');
  } finally {
    clearTimeout(timer);
  }
}

function canonicalTvGenre(name: string | undefined): string {
  if (!name) return '';
  return TV_GENRE_NAME_MAP[name] || name;
}

function uniqueStrings(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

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

function providersFromWatch(data: any, region: string): Provider[] {
  const entry = data?.results?.[region] || data?.results?.US;
  if (!entry) return [];
  const groups: [ProviderMonetization, any[]][] = [
    ['flatrate', entry.flatrate], ['free', entry.free], ['ads', entry.ads], ['rent', entry.rent], ['buy', entry.buy],
  ];
  const byId = new Map<number, Provider>();
  for (const [type, rows] of groups) {
    for (const p of (rows || []) as any[]) {
      if (!p) continue;
      const existing = byId.get(p.provider_id);
      if (existing) {
        if (!existing.monetization?.includes(type)) existing.monetization = [...(existing.monetization || []), type];
        continue;
      }
      byId.set(p.provider_id, { name: p.provider_name, logoPath: p.logo_path, monetization: [type] });
    }
  }
  return [...byId.values()];
}

function mapTvDetails(d: any, region: string): Movie {
  const date = d.first_air_date || '';
  const creators = uniqueStrings(((d.created_by || []) as any[]).map((c) => c.name));
  const castRowsTv = (d.credits?.cast || []) as any[];
  const castCreditsTv: CastCreditRef[] = castRowsTv
    .filter((c) => c && Number.isFinite(Number(c.id)) && c.name)
    .slice(0, 10)
    .map((c) => ({ id: Number(c.id), name: String(c.name), character: c.character ? String(c.character) : '' }));
  const crewCreditsTv: CrewCreditRef[] = ((d.created_by || []) as any[])
    .filter((c) => c && Number.isFinite(Number(c.id)) && c.name)
    .map((c) => ({ id: Number(c.id), name: String(c.name), job: 'Creator' }));
  const videos = (d.videos?.results || []) as any[];
  const trailer = videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) || videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer') || videos.find((v) => v.site === 'YouTube');
  const watch = d['watch/providers'];
  const providers = providersFromWatch(watch, region);
  const watchEntry = watch?.results?.[region] || watch?.results?.US;
  const watchLink = typeof watchEntry?.link === 'string' && /^https?:\/\//i.test(watchEntry.link) ? watchEntry.link : '';
  const ratings = (d.content_ratings?.results || []) as any[];
  const regionRating = ratings.find((r) => r.iso_3166_1 === region)?.rating;
  const usRating = ratings.find((r) => r.iso_3166_1 === 'US')?.rating;
  const genres = uniqueStrings(((d.genres || []) as any[]).map((g) => canonicalTvGenre(g.name)));
  const episodeRuntime = Array.isArray(d.episode_run_time) && d.episode_run_time.length
    ? Number(d.episode_run_time[0])
    : Number(d.last_episode_to_air?.runtime || 0);
  return {
    id: `tmdb-tv-${d.id}`,
    kind: 'show',
    tmdbId: d.id,
    title: d.name || d.original_name || 'Untitled',
    originalTitle: d.original_name || d.name,
    year: date ? Number(date.slice(0, 4)) : new Date().getFullYear(),
    releaseDate: date,
    runtime: episodeRuntime || 45,
    genres,
    keywords: ((d.keywords?.results || []) as any[]).map((k) => k.name).slice(0, 30),
    overview: d.overview || 'No synopsis is available yet.',
    tagline: d.tagline || '',
    voteAverage: Math.round((d.vote_average || 0) * 10) / 10,
    voteCount: d.vote_count || 0,
    popularity: Math.round((d.popularity || 0) * 10) / 10,
    posterPath: d.poster_path || '',
    backdropPath: d.backdrop_path || '',
    originalLanguage: d.original_language || 'en',
    spokenLanguages: (d.spoken_languages || []).map((l: any) => l.english_name || l.name),
    director: creators[0] || '',
    directors: creators.slice(0, 3),
    cast: castRowsTv.slice(0, 10).map((c) => c.name),
    writers: creators.slice(0, 4),
    castCredits: castCreditsTv,
    crewCredits: crewCreditsTv,
    contentRating: regionRating || usRating || null,
    trailerKey: trailer?.key || '',
    providers: providers.length ? { [region]: providers } : {},
    watchLink: watchLink || undefined,
    providersUpdatedAt: new Date().toISOString(),
    seasons: d.number_of_seasons,
    network: (d.networks || [])[0]?.name || '',
    showStatus: d.status || '',
    source: 'tmdb',
  };
}

function mapDetails(d: any, region: string): Movie {
  const date = d.release_date || '';
  const crew = (d.credits?.crew || []) as any[];
  const directors = [...new Set(crew.filter((c) => c.job === 'Director').map((c) => c.name))].slice(0, 3);
  const writers = [...new Set(crew.filter((c) => ['Writer', 'Screenplay', 'Story'].includes(c.job)).map((c) => c.name))].slice(0, 4);
  const castRows = (d.credits?.cast || []) as any[];
  const castCredits: CastCreditRef[] = castRows
    .filter((c) => c && Number.isFinite(Number(c.id)) && c.name)
    .slice(0, 10)
    .map((c) => ({ id: Number(c.id), name: String(c.name), character: c.character ? String(c.character) : '' }));
  const crewCredits: CrewCreditRef[] = crew
    .filter((c) => c && Number.isFinite(Number(c.id)) && c.name && ['Director', 'Writer', 'Screenplay', 'Story'].includes(c.job))
    .slice(0, 12)
    .map((c) => ({ id: Number(c.id), name: String(c.name), job: String(c.job) }));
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
    kind: 'movie',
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
    cast: castRows.slice(0, 10).map((c) => c.name),
    writers,
    castCredits,
    crewCredits,
    contentRating: regionRelease?.certification || usRelease?.certification || null,
    trailerKey: trailer?.key || '',
    providers: providers.length ? { [region]: providers } : {},
    watchLink: watchLink || undefined,
    providersUpdatedAt: new Date().toISOString(),
    source: 'tmdb',
  };
}

function mapSummary(s: any, kind: MediaKind = 'movie'): Movie {
  if (kind === 'show') {
    const date = s.first_air_date || '';
    const genres = uniqueStrings(((s.genre_ids || []) as number[]).map((id) => TV_GENRE_BY_ID[id]));
    return {
      id: `tmdb-tv-${s.id}`,
      kind: 'show',
      tmdbId: s.id,
      title: s.name || s.original_name || 'Untitled',
      originalTitle: s.original_name || s.name,
      year: date ? Number(date.slice(0, 4)) : new Date().getFullYear(),
      releaseDate: date,
      runtime: 45,
      genres,
      keywords: [],
      overview: s.overview || 'No synopsis is available yet.',
      voteAverage: Math.round((s.vote_average || 0) * 10) / 10,
      voteCount: s.vote_count || 0,
      popularity: Math.round((s.popularity || 0) * 10) / 10,
      posterPath: s.poster_path || '',
      backdropPath: s.backdrop_path || '',
      originalLanguage: s.original_language || 'en',
      providers: {},
      source: 'tmdb',
    };
  }
  const date = s.release_date || '';
  return {
    id: `tmdb-${s.id}`,
    kind: 'movie',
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
  if (movie.kind === 'show') {
    return (
      !movie.runtime || movie.runtime <= 0 ||
      !movie.genres?.length ||
      !hasRealOverview(movie.overview) ||
      !Array.isArray(movie.cast) ||
      movie.contentRating === undefined ||
      !movie.providersUpdatedAt
    );
  }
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
  const show = isShowId(id);
  const numeric = Number(id.replace(/^tmdb-tv-/, '').replace(/^tmdb-/, ''));
  if (!Number.isFinite(numeric)) throw new Error('Unknown title id.');
  const cacheKey = show ? `tv:${numeric}:${region}` : `movie:${numeric}:${region}`;
  const cached = readCache<Movie>(cacheKey);
  if (cached && !isThinMovie(cached)) return cached;
  try {
    const data = show
      ? await tmdb<any>(`tv/${numeric}`, {
        append_to_response: 'credits,keywords,videos,watch/providers,content_ratings',
      })
      : await tmdb<any>(`movie/${numeric}`, {
        append_to_response: 'credits,keywords,videos,watch/providers,release_dates',
      });
    const movie = show ? mapTvDetails(data, region) : mapDetails(data, region);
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
  total?: number;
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
  const show = movie.kind === 'show';
  const data = await tmdb<any>(`${show ? 'tv' : 'movie'}/${numeric}/watch/providers`);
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
  const cacheKey = `${show ? 'tv' : 'movie'}:${numeric}:${region}`;
  if (readCache<Movie>(cacheKey)) writeCache(cacheKey, updated, DETAIL_TTL);
  return updated;
}

export type BrowseSort = 'popular' | 'rating' | 'newest' | 'oldest';
export type BrowseRuntime = 'short' | 'medium' | 'long';

export interface BrowseOptions {
  sort?: BrowseSort;
  minRating?: number;
  /** Decade filter such as '2020s', '2010s', '2000s' or 'older'. */
  decade?: string;
  runtime?: BrowseRuntime;
  genre?: string;
}

function hasBrowseOptions(options: BrowseOptions | undefined): options is BrowseOptions {
  if (!options) return false;
  return Boolean(options.minRating || options.decade || options.runtime || options.genre || (options.sort && options.sort !== 'popular'));
}

function applyBrowseOptions(params: Record<string, string | number | undefined>, show: boolean, options: BrowseOptions): void {
  const dateField = show ? 'first_air_date' : 'primary_release_date';
  const sort = options.sort || 'popular';
  params.sort_by = sort === 'rating'
    ? 'vote_average.desc'
    : sort === 'newest'
      ? `${dateField}.desc`
      : sort === 'oldest'
        ? `${dateField}.asc`
        : 'popularity.desc';
  if (options.minRating) params['vote_average.gte'] = options.minRating;
  if (sort === 'rating') params['vote_count.gte'] = Math.max(Number(params['vote_count.gte']) || 0, 200);
  else if (options.minRating && !params['vote_count.gte']) params['vote_count.gte'] = 20;
  if (options.decade) {
    if (options.decade === 'older') params[`${dateField}.lte`] = '1999-12-31';
    else {
      const start = Number(options.decade.slice(0, 4));
      if (Number.isFinite(start) && start > 1900) {
        params[`${dateField}.gte`] = `${start}-01-01`;
        params[`${dateField}.lte`] = `${start + 9}-12-31`;
      }
    }
  }
  if (options.runtime && !show) {
    if (options.runtime === 'short') params['with_runtime.lte'] = 95;
    else if (options.runtime === 'medium') { params['with_runtime.gte'] = 96; params['with_runtime.lte'] = 130; }
    else { params['with_runtime.gte'] = 131; }
  }
  const genreId = show ? TV_GENRE_ID_BY_NAME[options.genre || ''] : GENRE_ID_BY_NAME[options.genre || ''];
  if (genreId) params.with_genres = genreId;
}

export async function getBrowseCatalog(mode: MovieSourceMode, region: string, kind: MediaKind = 'movie'): Promise<Movie[]> {
  if (mode === 'demo') return kind === 'show' ? getSeedShows() : getSeedMovies();
  const first = await getBrowsePage(region, 1, kind);
  return first.movies;
}

/** One page of live browse lists (popular, top rated, now playing / on the air) with duplicates removed. With options it uses TMDB discover for the chosen sort and filters. */
export async function getBrowsePage(region: string, page = 1, kind: MediaKind = 'movie', options?: BrowseOptions): Promise<BrowsePage> {
  const safePage = Math.max(1, Math.floor(page));
  const show = kind === 'show';
  const optionKey = hasBrowseOptions(options) ? JSON.stringify(options) : 'default';
  const cacheKey = `browse:${kind}:${region}:${safePage}:${optionKey}`;
  return withStaleCache(cacheKey, async () => {
    if (hasBrowseOptions(options)) {
      const params: Record<string, string | number | undefined> = {
        include_adult: 'false',
        page: safePage,
        region,
      };
      applyBrowseOptions(params, show, options);
      const data = await tmdb<any>(show ? 'discover/tv' : 'discover/movie', params);
      const seen = new Set<string>();
      const movies: Movie[] = [];
      for (const row of (data.results || []) as any[]) {
        const m = mapSummary(row, kind);
        if (!seen.has(m.id) && m.posterPath) { seen.add(m.id); movies.push(m); }
      }
      const out: BrowsePage = {
        movies,
        page: safePage,
        totalPages: Math.max(1, Math.min(500, Number(data.total_pages) || 1)),
      };
      writeCache(cacheKey, out, 1000 * 60 * 60 * 6);
      return out;
    }
    const [popular, top, nowPlaying] = await Promise.all([
      tmdb<any>(show ? 'tv/popular' : 'movie/popular', { page: safePage, region }),
      tmdb<any>(show ? 'tv/top_rated' : 'movie/top_rated', { page: safePage, region }),
      tmdb<any>(show ? 'tv/on_the_air' : 'movie/now_playing', { page: safePage, region }).catch(() => ({ results: [] })),
    ]);
    const seen = new Set<string>();
    const list: Movie[] = [];
    for (const row of [...(popular.results || []), ...(top.results || []), ...(nowPlaying.results || [])]) {
      const m = mapSummary(row, kind);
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

/** Live TMDB discover results limited to the chosen streaming services (and optional genre and filters) in a region. */
export async function getDiscoverByServices(region: string, services: string[], genre: string, page = 1, kind: MediaKind = 'movie', options?: BrowseOptions): Promise<BrowsePage> {
  const safePage = Math.max(1, Math.floor(page));
  const show = kind === 'show';
  const optionKey = hasBrowseOptions(options) ? JSON.stringify(options) : 'default';
  const cacheKey = `discover:${kind}:${region}:${services.map((s) => canonicalServiceKey(s)).sort().join('|')}:${genre}:${safePage}:${optionKey}`;
  return withStaleCache(cacheKey, async () => {
    const providers = await getRegionProviderList(region, kind);
    const ids = providers
      .filter((p) => services.some((name) => (name === FREE_SERVICES_OPTION ? isFreeServiceName(p.provider_name) : providerMatchesService({ name: p.provider_name }, name))))
      .map((p) => p.provider_id);
    if (!ids.length) return { movies: [], page: safePage, totalPages: 1 };
    const freeOnly = services.every((name) => name === FREE_SERVICES_OPTION);
    const params: Record<string, string | number | undefined> = {
      include_adult: 'false',
      page: safePage,
      region,
      watch_region: region,
      with_watch_providers: ids.join('|'),
      with_watch_monetization_types: freeOnly ? 'free|ads' : 'flatrate|free|ads|rent|buy',
      sort_by: 'popularity.desc',
      'vote_count.gte': 20,
    };
    applyBrowseOptions(params, show, { ...(options || {}), genre });
    const data = await tmdb<any>(show ? 'discover/tv' : 'discover/movie', params);
    const seen = new Set<string>();
    const movies: Movie[] = [];
    for (const row of (data.results || []) as any[]) {
      const m = mapSummary(row, kind);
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

export type UpcomingCategory = 'movie' | 'show' | 'anime';
export type UpcomingSort = 'popular' | 'soonest' | 'latest';

/** Upcoming movies, shows or anime with future release or first-air dates. */
export async function getUpcomingPage(region: string, category: UpcomingCategory, page = 1, sort: UpcomingSort = 'popular'): Promise<BrowsePage> {
  const safePage = Math.max(1, Math.floor(page));
  const kind: MediaKind = category === 'movie' ? 'movie' : 'show';
  const cacheKey = `upcoming:v3:${category}:${sort}:${region}:${safePage}`;
  return withStaleCache(cacheKey, async () => {
    const today = new Date().toISOString().slice(0, 10);
    const dateField = category === 'movie' ? 'primary_release_date' : 'first_air_date';
    const sortBy = sort === 'soonest' ? `${dateField}.asc` : sort === 'latest' ? `${dateField}.desc` : 'popularity.desc';
    let data: any;
    if (category === 'movie') {
      // Discover covers every future release, not only the next few weeks.
      // Documentaries (genre 99) are left out.
      data = await tmdb<any>('discover/movie', {
        include_adult: 'false',
        page: safePage,
        region,
        sort_by: sortBy,
        'primary_release_date.gte': today,
        without_genres: '99',
      });
    } else {
      const year = Number(today.slice(0, 4));
      const params: Record<string, string | number | undefined> = {
        include_adult: 'false',
        page: safePage,
        sort_by: sortBy,
        'first_air_date.gte': today,
        'first_air_date.lte': `${year + 1}-12-31`,
        without_genres: '99',
      };
      if (category === 'anime') {
        params.with_genres = 16;
        params.with_original_language = 'ja';
      }
      data = await tmdb<any>('discover/tv', params);
    }
    const seen = new Set<string>();
    const movies: Movie[] = [];
    for (const row of (data.results || []) as any[]) {
      const m = mapSummary(row, kind);
      if (!m.posterPath || seen.has(m.id)) continue;
      if (m.releaseDate && m.releaseDate < today) continue;
      if (m.genres.includes('Documentary')) continue;
      seen.add(m.id);
      movies.push(m);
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

/** Search upcoming movies, shows or anime by title. Past titles and documentaries are left out. */
export async function searchUpcomingPage(query: string, category: UpcomingCategory, page = 1, region = 'US'): Promise<MovieSearchPage> {
  const q = query.trim();
  if (!q) return { results: [], page: 1, totalPages: 1 };
  const safePage = Math.max(1, Math.floor(page));
  const kind: MediaKind = category === 'movie' ? 'movie' : 'show';
  const cacheKey = `upcoming-search:${category}:${q.toLowerCase()}:${safePage}`;
  return withStaleCache(cacheKey, async () => {
    const today = new Date().toISOString().slice(0, 10);
    const year = Number(today.slice(0, 4));
    const data = await tmdb<any>(category === 'movie' ? 'search/movie' : 'search/tv', {
      query: q,
      include_adult: 'false',
      page: safePage,
      region,
    });
    const seen = new Set<string>();
    const movies: Movie[] = [];
    for (const row of (data.results || []) as any[]) {
      const m = mapSummary(row, kind);
      if (!m.posterPath || seen.has(m.id)) continue;
      if (!m.releaseDate || m.releaseDate < today) continue;
      if (category !== 'movie' && m.releaseDate > `${year + 1}-12-31`) continue;
      if (m.genres.includes('Documentary')) continue;
      if (category === 'anime' && (!m.genres.includes('Animation') || m.originalLanguage !== 'ja')) continue;
      seen.add(m.id);
      movies.push(m);
    }
    const out: MovieSearchPage = {
      results: movies,
      page: safePage,
      totalPages: Math.max(1, Math.min(500, Number(data.total_pages) || 1)),
    };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 3);
    return out;
  });
}

export async function getLiveLists(region: string, kind: MediaKind = 'movie'): Promise<{ trending: Movie[]; popular: Movie[]; topRated: Movie[]; upcoming: Movie[] }> {
  const show = kind === 'show';
  const cacheKey = `lists:${kind}:${region}`;
  return withStaleCache(cacheKey, async () => {
    const [trending, popular, topRated, upcoming] = await Promise.all([
      tmdb<any>(show ? 'trending/tv/week' : 'trending/movie/week'),
      tmdb<any>(show ? 'tv/popular' : 'movie/popular', { page: 1, region }),
      tmdb<any>(show ? 'tv/top_rated' : 'movie/top_rated', { page: 1 }),
      tmdb<any>(show ? 'tv/on_the_air' : 'movie/upcoming', { page: 1, region }),
    ]);
    const convert = (rows: any[]) => (rows || []).map((row) => mapSummary(row, kind)).filter((m: Movie) => m.posterPath);
    const out = {
      trending: convert(trending.results),
      popular: convert(popular.results),
      topRated: convert(topRated.results),
      upcoming: show
        ? convert(upcoming.results)
        : convert(upcoming.results).filter((m) => new Date(m.releaseDate).getTime() > Date.now() - 1000 * 60 * 60 * 24),
    };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 4);
    return out;
  });
}

export async function searchMoviesPage(query: string, mode: MovieSourceMode, region: string, page = 1, kind: MediaKind = 'movie'): Promise<MovieSearchPage> {
  const q = query.trim();
  if (!q) return { results: [], page, totalPages: 1 };
  if (mode === 'demo' && kind === 'show') {
    try {
      return await searchTvmazeCatalog(q, page);
    } catch {
      // Fall back to bundled shows when the full TVMaze index cannot load.
    }
  }
  if (mode === 'demo') {
    if (page > 1) return { results: [], page, totalPages: 1 };
    const needle = q.toLowerCase();
    const terms = needle.split(/\s+/).filter(Boolean);
    const results = getSeedItems()
      .filter((m) => mediaKindOf(m) === kind)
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
  const cacheKey = `search:${kind}:${region}:${q.toLowerCase()}:${safePage}`;
  return withStaleCache(cacheKey, async () => {
    const data = await tmdb<any>(kind === 'show' ? 'search/tv' : 'search/movie', { query: q, include_adult: 'false', page: safePage, region });
    const out: MovieSearchPage = {
      results: ((data.results || []) as any[]).map((row) => mapSummary(row, kind)).filter((m) => m.posterPath),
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
      .filter((movie) => movie.kind !== 'show')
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

export async function getRegionProviderList(region: string, kind: MediaKind = 'movie'): Promise<TmdbProviderRow[]> {
  const cacheKey = `providers:${kind}:${region}`;
  return withStaleCache(cacheKey, async () => {
    const data = await tmdb<any>(kind === 'show' ? 'watch/providers/tv' : 'watch/providers/movie', { watch_region: region });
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
export async function getLiveCandidates(filters: NightFilters, region: string, surprise = false, mood?: MoodEntry): Promise<Movie[]> {
  const kind: MediaKind = filters.kind === 'show' ? 'show' : 'movie';
  const show = kind === 'show';
  const ids: number[] = [];
  const moodIds: number[] = [];
  const baseParams: Record<string, string | number | undefined> = show
    ? {
      include_adult: 'false',
      'vote_count.gte': 80,
      'first_air_date.gte': `${filters.yearFrom}-01-01`,
      'first_air_date.lte': `${filters.yearTo}-12-31`,
      include_null_first_air_dates: 'false',
      watch_region: region,
    }
    : {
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
  const genreMap = show ? TV_GENRE_ID_BY_NAME : GENRE_ID_BY_NAME;
  const excludedIds = filters.excludedGenres.map((g) => genreMap[g]).filter(Boolean);
  // Content restrictions exclude strong genres before hydration; tone checks happen in the engine too.
  if (filters.content === 'no_horror' && !filters.excludedGenres.includes('Horror') && genreMap.Horror) excludedIds.push(genreMap.Horror);
  if (filters.content === 'family') {
    for (const g of ['Horror', 'Thriller', 'Crime', 'War']) if (genreMap[g] && !excludedIds.includes(genreMap[g])) excludedIds.push(genreMap[g]);
  }
  if (excludedIds.length) baseParams.without_genres = excludedIds.join(',');

  if (filters.services.length) {
    try {
      const providers = await getRegionProviderList(region, kind);
      const selected = providers
        .filter((p) => filters.services.some((name) => (name === FREE_SERVICES_OPTION ? isFreeServiceName(p.provider_name) : providerMatchesService({ name: p.provider_name }, name))))
        .map((p) => p.provider_id);
      if (selected.length) {
        baseParams.with_watch_providers = selected.join('|');
        const freeOnly = filters.services.every((name) => name === FREE_SERVICES_OPTION);
        baseParams.with_watch_monetization_types = freeOnly ? 'free|ads' : 'flatrate|free|ads|rent|buy';
      }
    } catch {
      // The engine will apply provider names once details are hydrated.
    }
  }

  const endpoint = show ? 'tv' : 'movie';
  const discoverPath = show ? 'discover/tv' : 'discover/movie';
  // Build a mood-first set of ids: topic searches plus genre and hidden-gem discover passes.
  if (mood) {
    const requests: Promise<any>[] = [];
    const searchPath = show ? 'search/tv' : 'search/movie';
    for (const topicId of mood.requiredTopics || []) {
      const topic = MOOD_TOPICS.find((t) => t.id === topicId);
      for (const term of (topic?.searchTerms || []).slice(0, 2)) {
        requests.push(tmdb<any>(searchPath, { query: term, include_adult: 'false', page: 1 }).catch(() => null));
      }
    }
    const wantedGenreIds = (mood.requiredGenres || []).map((name) => genreMap[name]).filter(Boolean);
    if (wantedGenreIds.length) {
      requests.push(tmdb<any>(discoverPath, { ...baseParams, with_genres: wantedGenreIds.join('|'), sort_by: 'popularity.desc', page: 1 }).catch(() => null));
      if (mood.unpopular) {
        requests.push(tmdb<any>(discoverPath, { ...baseParams, with_genres: wantedGenreIds.join('|'), sort_by: 'vote_average.desc', 'vote_count.gte': 120, 'vote_count.lte': 2500, page: 1 }).catch(() => null));
      }
    }
    if (mood.unpopular) {
      requests.push(tmdb<any>(discoverPath, { ...baseParams, sort_by: 'vote_average.desc', 'vote_count.gte': 120, 'vote_count.lte': 2500, page: 1 }).catch(() => null));
      requests.push(tmdb<any>(discoverPath, { ...baseParams, sort_by: 'vote_average.desc', 'vote_count.gte': 120, 'vote_count.lte': 2500, page: 2 }).catch(() => null));
    }
    const extra = await Promise.all(requests);
    for (const response of extra) for (const row of response?.results || []) moodIds.push(row.id);
  }
  try {
    const pages = surprise ? [1, 2, 3] : [1, 2];
    const responses = await Promise.all([
      ...pages.map((page) => tmdb<any>(discoverPath, { ...baseParams, sort_by: surprise ? 'vote_average.desc' : 'popularity.desc', 'vote_count.gte': surprise ? 400 : 80, page })),
      tmdb<any>(discoverPath, { ...baseParams, sort_by: 'vote_average.desc', 'vote_count.gte': 900, page: 1 }),
    ]);
    for (const response of responses) for (const row of response.results || []) ids.push(row.id);
  } catch (error) {
    if (error instanceof MovieServiceError) throw error;
    throw new Error(error instanceof Error ? error.message : 'Could not load titles from TMDB.');
  }

  const unique = [...new Set([...moodIds.slice(0, 36), ...ids])].slice(0, 72);
  const regionCode = region;
  let transientError: unknown = null;
  const settled = await mapLimit(unique, 6, async (id) => {
    try {
      return await fetchLiveMovie(`${endpoint === 'tv' ? 'tmdb-tv' : 'tmdb'}-${id}`, regionCode);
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
    const found = getSeedItems().find((m) => m.id === id);
    if (found) return found;
    if (isTvmazeShowId(id)) return fetchTvmazeShow(id, region);
    throw new Error('This title is not in the demo catalog. Add a TMDB key to load live data.');
  }
  return fetchLiveMovie(id, region);
}

export function moviesProviderNames(movie: Movie, region: string): string[] {
  return (movie.providers?.[region] || []).map((p) => p.name);
}

export async function getQuickPickShows(mode: MovieSourceMode, region: string): Promise<Movie[]> {
  if (mode === 'demo') {
    return [...getSeedShows()].sort((a, b) => b.popularity - a.popularity).slice(0, 18);
  }
  const cacheKey = `quickpick:show:${region}`;
  const cached = readCache<Movie[]>(cacheKey);
  if (cached) return cached;
  try {
    const data = await tmdb<any>('tv/popular', { page: 1 });
    const picks = ((data.results || []) as any[])
      .filter((r) => r.poster_path && r.vote_count > 100)
      .slice(0, 12)
      .map((r) => mapSummary(r, 'show'));
    if (picks.length) {
      writeCache(cacheKey, picks, 1000 * 60 * 60 * 12);
      return picks;
    }
  } catch { /* fall through to the bundled show catalog */ }
  return [...getSeedShows()].sort((a, b) => b.popularity - a.popularity).slice(0, 18);
}

export interface PersonCredit {
  movie: Movie;
  roles: string[];
}

export interface PersonDetails {
  id: number;
  name: string;
  biography: string;
  profilePath: string;
  knownForDepartment: string;
  birthday: string;
  placeOfBirth: string;
  credits: PersonCredit[];
}

/** Loads a TMDB person and their combined movie and show credits. */
export async function getPersonDetails(personId: number, region: string): Promise<PersonDetails> {
  const id = Math.floor(Number(personId));
  if (!Number.isFinite(id) || id <= 0) throw new MovieServiceError('That person could not be found.', 'not_found');
  const cacheKey = `person:${id}:${region}`;
  return withStaleCache(cacheKey, async () => {
    const [person, credits] = await Promise.all([
      tmdb<any>(`person/${id}`),
      tmdb<any>(`person/${id}/combined_credits`),
    ]);
    const entries = new Map<string, PersonCredit>();
    const add = (row: any, kind: 'cast' | 'crew') => {
      if (!row || (row.media_type !== 'movie' && row.media_type !== 'tv')) return;
      const mediaKind: MediaKind = row.media_type === 'tv' ? 'show' : 'movie';
      const movie = mapSummary(row, mediaKind);
      if (!movie.posterPath) return;
      const role = kind === 'cast'
        ? (row.character ? String(row.character) : 'Actor')
        : (row.job ? String(row.job) : 'Crew');
      const existing = entries.get(movie.id);
      if (existing) {
        if (!existing.roles.includes(role)) existing.roles.push(role);
        return;
      }
      entries.set(movie.id, { movie, roles: [role] });
    };
    for (const row of (credits.cast || []) as any[]) add(row, 'cast');
    for (const row of (credits.crew || []) as any[]) add(row, 'crew');
    const list = [...entries.values()].sort((a, b) => b.movie.popularity - a.movie.popularity || b.movie.year - a.movie.year);
    const out: PersonDetails = {
      id,
      name: person.name || 'Unknown person',
      biography: person.biography || '',
      profilePath: person.profile_path || '',
      knownForDepartment: person.known_for_department || '',
      birthday: person.birthday || '',
      placeOfBirth: person.place_of_birth || '',
      credits: list,
    };
    writeCache(cacheKey, out, 1000 * 60 * 60 * 24);
    return out;
  });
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
