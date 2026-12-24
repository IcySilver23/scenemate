import type { ImportedDiaryEntry, Movie, TasteProfile } from '../types';
import { emptyTaste, normalizeTaste } from './constants';
import { MAX_REVIEW_LENGTH } from './preferences';

export const LETTERBOXD_UNDO_MS = 24 * 60 * 60 * 1000;
const KNOWN_FILES = ['ratings.csv', 'watched.csv', 'watchlist.csv', 'diary.csv', 'reviews.csv'] as const;
type KnownFile = (typeof KNOWN_FILES)[number];
// Letterboxd exports include folders such as deleted/, likes/ and orphaned/ with their own CSV files.
// Only the root files, or files inside one top-level export folder, belong to the main import.
const IGNORED_EXPORT_DIRS = new Set(['deleted', 'likes', 'orphaned', 'lists', 'comments']);

function letterboxdCsvEntry(path: string): { base: KnownFile; depth: number } | null {
  const parts = path.split(/[\\/]/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return null;
  const base = parts[parts.length - 1].toLowerCase() as KnownFile;
  if (!(KNOWN_FILES as readonly string[]).includes(base)) return null;
  if (parts.length > 2) return null;
  if (parts.length === 2 && IGNORED_EXPORT_DIRS.has(parts[0].toLowerCase())) return null;
  return { base, depth: parts.length };
}

export interface LetterboxdFilm {
  key: string;
  name: string;
  year?: number;
}

export interface LetterboxdRating {
  key: string;
  rating: number;
}

export interface ParsedLetterboxdReview {
  key: string;
  date: string;
  text: string;
}

export interface ParsedLetterboxd {
  films: LetterboxdFilm[];
  ratings: LetterboxdRating[];
  watchedKeys: string[];
  watchlistKeys: string[];
  diary: { key: string; date: string; rating?: number; rewatch: boolean }[];
  reviews: ParsedLetterboxdReview[];
  reviewCount: number;
}

export interface FilmMatch {
  film: LetterboxdFilm;
  status: 'matched' | 'ambiguous' | 'unmatched';
  movie?: Movie;
  candidates: Movie[];
}

export interface ImportSummary {
  filmsTotal: number;
  matchedFilms: number;
  ratingsApplied: number;
  ratingsKept: number;
  watchedAdded: number;
  watchlistAdded: number;
  favoritesAdded: number;
  diarySaved: number;
  reviewsStored: number;
  reviewsKept: number;
}

export interface UndoSnapshot {
  taste: TasteProfile;
  importedAt: string;
  expiresAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Converts a Letterboxd 0.5–5 rating to the SceneMate scale. Returns 0 for invalid input. */
export function convertLetterboxdRating(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const clamped = Math.max(0.5, Math.min(5, value));
  return Math.round(clamped * 2) / 2;
}

/** Minimal RFC 4180 CSV parser: quoted commas, doubled quotes and quoted newlines. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function csvRecords(text: string): Record<string, string>[] {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((row) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => { if (h) rec[h] = (row[i] ?? '').trim(); });
    return rec;
  });
}

function hasNameHeader(text: string): boolean {
  const rows = parseCsv(text);
  if (!rows.length) return false;
  return rows[0].some((h) => h.trim().toLowerCase() === 'name');
}

function parseYear(raw: string | undefined): number | undefined {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1870 && value <= 2100 ? Math.round(value) : undefined;
}

function filmFromRecord(rec: Record<string, string>): LetterboxdFilm | null {
  const name = (rec.name || '').trim();
  if (!name) return null;
  const year = parseYear(rec.year);
  return { key: `${normalizeTitle(name)}|${year ?? ''}`, name, year };
}

/** Parses the text of Letterboxd export CSV files into films, ratings, watchlist and diary data. */
export function parseLetterboxdFiles(files: Record<string, string>): ParsedLetterboxd {
  const found: Partial<Record<KnownFile, { text: string; depth: number }>> = {};
  for (const [path, text] of Object.entries(files)) {
    const entry = letterboxdCsvEntry(path);
    if (!entry) continue;
    const existing = found[entry.base];
    if (!existing || entry.depth < existing.depth) found[entry.base] = { text, depth: entry.depth };
  }
  const known: Partial<Record<KnownFile, string>> = {};
  for (const base of KNOWN_FILES) {
    if (found[base]) known[base] = found[base]!.text;
  }
  const present = Object.keys(known) as KnownFile[];
  if (!present.length || !present.some((name) => hasNameHeader(known[name] || ''))) {
    throw new Error('This ZIP does not look like a Letterboxd export. It needs ratings.csv, watched.csv, watchlist.csv, diary.csv or reviews.csv with a Name column.');
  }

  const filmMap = new Map<string, LetterboxdFilm>();
  const addFilm = (film: LetterboxdFilm) => { if (!filmMap.has(film.key)) filmMap.set(film.key, film); };

  const ratings = new Map<string, number>();
  if (known['ratings.csv']) {
    for (const rec of csvRecords(known['ratings.csv'])) {
      const film = filmFromRecord(rec);
      if (!film) continue;
      addFilm(film);
      const rating = convertLetterboxdRating(Number(rec.rating));
      if (rating) ratings.set(film.key, rating);
    }
  }

  const watched = new Set<string>();
  if (known['watched.csv']) {
    for (const rec of csvRecords(known['watched.csv'])) {
      const film = filmFromRecord(rec);
      if (!film) continue;
      addFilm(film);
      watched.add(film.key);
    }
  }

  const watchlist = new Set<string>();
  if (known['watchlist.csv']) {
    for (const rec of csvRecords(known['watchlist.csv'])) {
      const film = filmFromRecord(rec);
      if (!film) continue;
      addFilm(film);
      watchlist.add(film.key);
    }
  }

  const diary: ParsedLetterboxd['diary'] = [];
  if (known['diary.csv']) {
    for (const rec of csvRecords(known['diary.csv'])) {
      const film = filmFromRecord(rec);
      if (!film) continue;
      addFilm(film);
      watched.add(film.key);
      const diaryRating = convertLetterboxdRating(Number(rec.rating));
      diary.push({
        key: film.key,
        date: rec.date || '',
        rating: diaryRating || undefined,
        rewatch: /^(yes|true|1)$/i.test(rec.rewatch || ''),
      });
    }
  }

  // Letterboxd can export several reviews for one film. Keep the newest review for each film.
  const reviewsByKey = new Map<string, ParsedLetterboxdReview>();
  if (known['reviews.csv']) {
    for (const rec of csvRecords(known['reviews.csv'])) {
      const film = filmFromRecord(rec);
      const text = (rec.review || '').trim();
      if (!film || !text) continue;
      addFilm(film);
      const rawDate = rec['watched date'] || rec.date || '';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
      const existing = reviewsByKey.get(film.key);
      if (!existing || date >= existing.date) {
        reviewsByKey.set(film.key, { key: film.key, date, text: text.slice(0, MAX_REVIEW_LENGTH) });
      }
    }
  }
  const reviews = [...reviewsByKey.values()];
  const reviewCount = reviews.length;

  return {
    films: [...filmMap.values()],
    ratings: [...ratings.entries()].map(([key, rating]) => ({ key, rating })),
    watchedKeys: [...watched],
    watchlistKeys: [...watchlist],
    diary,
    reviews,
    reviewCount,
  };
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot unzip files. Use a current browser or unzip the export and import it there.');
  }
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/** Reads file entries from a standard ZIP archive (stored or deflated). ZIP64 is not supported. */
export async function readZipEntries(buffer: ArrayBuffer): Promise<{ name: string; data: Uint8Array }[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 22) throw new Error('This file is not a valid ZIP archive.');

  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minPos; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This file is not a valid ZIP archive.');

  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries: { name: string; data: Uint8Array }[] = [];

  for (let n = 0; n < count; n += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('This ZIP archive is damaged or uses an unsupported format.');
    }
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error('This ZIP archive is damaged or uses an unsupported format.');
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    let data: Uint8Array;
    if (method === 0) data = compressed;
    else if (method === 8) data = await inflateRaw(compressed);
    else throw new Error(`Unsupported ZIP compression method (${method}).`);
    entries.push({ name, data });
  }
  return entries;
}

/** Reads a Letterboxd export ZIP file into the text of its known CSV files. */
export async function readLetterboxdZipFile(file: Blob): Promise<Record<string, string>> {
  const entries = await readZipEntries(await file.arrayBuffer());
  const decoder = new TextDecoder('utf-8');
  const files: Record<string, string> = {};
  const found: Partial<Record<KnownFile, { text: string; depth: number }>> = {};
  for (const entry of entries) {
    const info = letterboxdCsvEntry(entry.name);
    if (!info) continue;
    const text = decoder.decode(entry.data);
    const existing = found[info.base];
    if (!existing || info.depth < existing.depth) found[info.base] = { text, depth: info.depth };
  }
  for (const base of KNOWN_FILES) {
    if (found[base]) files[base] = found[base]!.text;
  }
  return files;
}

function titleScore(target: string, name: string): number {
  if (name === target) return 100;
  if (name.startsWith(target) || target.startsWith(name)) return 55;
  if (name.includes(target) || target.includes(name)) return 35;
  const a = new Set(target.split(' ').filter(Boolean));
  const b = new Set(name.split(' ').filter(Boolean));
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const token of a) if (b.has(token)) common += 1;
  const union = a.size + b.size - common;
  return Math.round((common / union) * 30);
}

/** Orders TMDB candidate movies for one Letterboxd film by title closeness and release year. */
export function rankFilmCandidates(film: LetterboxdFilm, candidates: Movie[]): Movie[] {
  const target = normalizeTitle(film.name);
  const score = (movie: Movie) => {
    let s = titleScore(target, normalizeTitle(movie.title));
    if (film.year && movie.year) {
      const diff = Math.abs(movie.year - film.year);
      if (diff === 0) s += 40;
      else if (diff === 1) s += 25;
      else if (diff === 2) s += 10;
      else s -= 10;
    }
    return s;
  };
  return [...candidates].sort((a, b) => score(b) - score(a) || b.popularity - a.popularity);
}

/** Decides whether a film is a confident match, needs a user choice, or was not found. */
export function evaluateFilmMatch(film: LetterboxdFilm, candidates: Movie[]): FilmMatch {
  const target = normalizeTitle(film.name);
  const ranked = rankFilmCandidates(film, candidates).slice(0, 5);
  const exact = ranked.filter((m) => normalizeTitle(m.title) === target);
  const yearOk = (m: Movie) => !film.year || !m.year || Math.abs(m.year - film.year) <= 1;
  const confident = exact.find(yearOk);
  if (confident) return { film, status: 'matched', movie: confident, candidates: ranked };

  const close = ranked.filter((m) => {
    const name = normalizeTitle(m.title);
    return name === target || name.includes(target) || target.includes(name) || titleScore(target, name) >= 15;
  });
  // When the exact title exists with another year, show only those films as picks.
  // This hides unrelated titles that normalize to the same letters (for example "d'une" -> "dune").
  const choices = exact.length ? exact : close;
  if (choices.length) return { film, status: 'ambiguous', candidates: choices };
  return { film, status: 'unmatched', candidates: [] };
}

/** True when a film has a year and its year-filtered candidates are not a confident match. */
export function shouldRetryWithoutYear(film: LetterboxdFilm, yearCandidates: Movie[]): boolean {
  return Boolean(film.year) && evaluateFilmMatch(film, yearCandidates).status !== 'matched';
}

/** Joins a year search and a broad title search without duplicate movie IDs. */
export function mergeCandidates(primary: Movie[], extra: Movie[]): Movie[] {
  const seen = new Set(primary.map((movie) => movie.id));
  const merged = [...primary];
  for (const movie of extra) {
    if (seen.has(movie.id)) continue;
    seen.add(movie.id);
    merged.push(movie);
  }
  return merged;
}

export interface BuildImportOptions {
  mode: 'merge' | 'replace';
  overwriteRatings: boolean;
}

/** Builds the next taste profile from a Letterboxd import. Does not change the current taste object. */
export function buildImportedTaste(
  current: TasteProfile,
  parsed: ParsedLetterboxd,
  selectedFilms: Record<string, Movie>,
  options: BuildImportOptions,
): { taste: TasteProfile; summary: ImportSummary } {
  const base: TasteProfile = options.mode === 'replace'
    ? {
        ...current,
        rated: {},
        reviews: {},
        watched: [],
        watchlist: [],
        favoriteMovies: [],
        dislikedMovies: [],
        letterboxd: undefined,
      }
    : {
        ...normalizeTaste(current),
        rated: { ...current.rated },
        reviews: { ...(current.reviews ?? {}) },
        watched: [...current.watched],
        watchlist: [...current.watchlist],
        favoriteMovies: [...current.favoriteMovies],
        dislikedMovies: [...current.dislikedMovies],
      };

  const summary: ImportSummary = {
    filmsTotal: parsed.films.length,
    matchedFilms: 0,
    ratingsApplied: 0,
    ratingsKept: 0,
    watchedAdded: 0,
    watchlistAdded: 0,
    favoritesAdded: 0,
    diarySaved: 0,
    reviewsStored: 0,
    reviewsKept: 0,
  };
  summary.matchedFilms = parsed.films.filter((film) => selectedFilms[film.key]).length;

  const addUnique = (list: string[], id: string) => {
    if (list.includes(id)) return false;
    list.push(id);
    return true;
  };

  const ratedIds = new Set<string>();
  const seenRatings = new Set<string>();
  for (const entry of parsed.ratings) {
    const movie = selectedFilms[entry.key];
    if (!movie || seenRatings.has(movie.id)) continue;
    seenRatings.add(movie.id);
    ratedIds.add(movie.id);
    const existing = base.rated[movie.id];
    if (options.mode === 'merge' && existing !== undefined && !options.overwriteRatings) {
      summary.ratingsKept += 1;
      continue;
    }
    base.rated[movie.id] = convertLetterboxdRating(entry.rating);
    summary.ratingsApplied += 1;
    if (entry.rating >= 4.5 && addUnique(base.favoriteMovies, movie.id)) summary.favoritesAdded += 1;
  }

  const watchedKeys = new Set<string>([
    ...parsed.watchedKeys,
    ...parsed.diary.map((entry) => entry.key),
    ...parsed.ratings.map((entry) => entry.key),
    ...parsed.reviews.map((entry) => entry.key),
  ]);
  const watchedIds = new Set<string>();
  for (const key of watchedKeys) {
    const movie = selectedFilms[key];
    if (!movie) continue;
    watchedIds.add(movie.id);
    if (addUnique(base.watched, movie.id)) summary.watchedAdded += 1;
  }

  for (const key of parsed.watchlistKeys) {
    const movie = selectedFilms[key];
    if (!movie || watchedIds.has(movie.id) || ratedIds.has(movie.id)) continue;
    if (addUnique(base.watchlist, movie.id)) summary.watchlistAdded += 1;
  }

  const nowIso = new Date().toISOString();
  const reviewedMovieIds = new Set<string>();
  const reviews = { ...(base.reviews ?? {}) };
  for (const entry of parsed.reviews) {
    const movie = selectedFilms[entry.key];
    if (!movie || reviewedMovieIds.has(movie.id)) continue;
    reviewedMovieIds.add(movie.id);
    const existing = reviews[movie.id];
    if (options.mode === 'merge' && existing && !options.overwriteRatings) {
      summary.reviewsKept += 1;
      continue;
    }
    const parsedDate = entry.date ? new Date(`${entry.date}T12:00:00.000Z`) : null;
    const stamp = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : nowIso;
    reviews[movie.id] = { text: entry.text.slice(0, MAX_REVIEW_LENGTH), createdAt: stamp, updatedAt: stamp };
    summary.reviewsStored += 1;
  }
  base.reviews = reviews;

  const diary: ImportedDiaryEntry[] = [];
  for (const entry of parsed.diary) {
    const movie = selectedFilms[entry.key];
    if (!movie) continue;
    diary.push({ movieId: movie.id, date: entry.date, rating: entry.rating, rewatch: entry.rewatch });
  }
  summary.diarySaved = diary.length;
  if (diary.length > 0 || parsed.reviewCount > 0) {
    const reviewsSaved = parsed.reviews.some((entry) => {
      const movie = selectedFilms[entry.key];
      return Boolean(movie && reviewedMovieIds.has(movie.id));
    });
    base.letterboxd = { importedAt: new Date().toISOString(), diary, reviewCount: parsed.reviewCount, reviewsSaved };
  }

  return { taste: normalizeTaste(base), summary };
}

/** True when an older import recorded reviews in Letterboxd but did not save the review text. */
export function hasMissingLetterboxdReviews(taste: TasteProfile): boolean {
  const meta = taste.letterboxd;
  if (!meta || !meta.reviewCount || meta.reviewsSaved) return false;
  return Object.keys(taste.reviews ?? {}).length === 0;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const undoKey = (userId: string | undefined) => `scenemate.letterboxd.undo.v1.${userId || 'guest'}`;

export function saveUndoSnapshot(userId: string | undefined, taste: TasteProfile, storage: StorageLike | null = defaultStorage()): UndoSnapshot {
  const now = Date.now();
  const snapshot: UndoSnapshot = {
    taste: normalizeTaste(taste),
    importedAt: new Date(now).toISOString(),
    expiresAt: now + LETTERBOXD_UNDO_MS,
  };
  try {
    storage?.setItem(undoKey(userId), JSON.stringify(snapshot));
  } catch {
    // Storage may be full or blocked. The in-memory undo in the import panel still works.
  }
  return snapshot;
}

export function loadUndoSnapshot(userId: string | undefined, storage: StorageLike | null = defaultStorage()): UndoSnapshot | null {
  try {
    const raw = storage?.getItem(undoKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UndoSnapshot>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now() || !parsed.taste) {
      storage?.removeItem(undoKey(userId));
      return null;
    }
    return {
      taste: normalizeTaste(parsed.taste),
      importedAt: typeof parsed.importedAt === 'string' ? parsed.importedAt : new Date(parsed.expiresAt - LETTERBOXD_UNDO_MS).toISOString(),
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function clearUndoSnapshot(userId: string | undefined, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(undoKey(userId));
  } catch {
    // Ignore blocked storage.
  }
}
