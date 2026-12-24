import { describe, expect, it } from 'vitest';
import type { Movie, TasteProfile } from '../types';
import { emptyTaste } from './constants';
import {
  LETTERBOXD_UNDO_MS, buildImportedTaste, clearUndoSnapshot, convertLetterboxdRating, evaluateFilmMatch, hasMissingLetterboxdReviews, loadUndoSnapshot, mergeCandidates,
  normalizeTitle, parseCsv, parseLetterboxdFiles, readLetterboxdZipFile, readZipEntries, saveUndoSnapshot, shouldRetryWithoutYear,
  type FilmMatch, type LetterboxdFilm, type ParsedLetterboxd, type StorageLike,
} from './letterboxd';

function movie(id: string, title: string, year: number, popularity = 50): Movie {
  return { id, title, year, popularity } as Movie;
}

function keyOf(name: string, year?: number) {
  return `${normalizeTitle(name)}|${year ?? ''}`;
}

function taste(overrides: Partial<TasteProfile> = {}): TasteProfile {
  return { ...emptyTaste(), ...overrides };
}

function memoryStorage(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = value; },
    removeItem: (key) => { delete data[key]; },
  };
}

function buildStoredZip(files: Record<string, string>): ArrayBuffer {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([name, text]) => ({ nameBytes: encoder.encode(name), data: encoder.encode(text) }));
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const local = new Uint8Array(30 + entry.nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, entry.nameBytes.length, true);
    local.set(entry.nameBytes, 30);
    parts.push(local, entry.data);

    const cd = new Uint8Array(46 + entry.nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, entry.nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(entry.nameBytes, 46);
    central.push(cd);
    offset += local.length + entry.data.length;
  }
  const centralOffset = offset;
  const centralSize = central.reduce((sum, entry) => sum + entry.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralOffset, true);
  const out = new Uint8Array(centralOffset + centralSize + 22);
  let pos = 0;
  for (const part of [...parts, ...central, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out.buffer;
}

describe('CSV parsing', () => {
  it('handles BOM, quoted commas, escaped quotes and quoted newlines', () => {
    const rows = parseCsv('\uFEFFName,Year,Review\n"Hello, ""World""","1999","Line one\nLine two"\nSimple,2001,Ok\n');
    expect(rows).toEqual([
      ['Name', 'Year', 'Review'],
      ['Hello, "World"', '1999', 'Line one\nLine two'],
      ['Simple', '2001', 'Ok'],
    ]);
  });

  it('converts Letterboxd ratings and rejects invalid values', () => {
    expect(convertLetterboxdRating(4.5)).toBe(4.5);
    expect(convertLetterboxdRating(5)).toBe(5);
    expect(convertLetterboxdRating(0.5)).toBe(0.5);
    expect(convertLetterboxdRating(7)).toBe(5);
    expect(convertLetterboxdRating(0.1)).toBe(0.5);
    expect(convertLetterboxdRating(0)).toBe(0);
    expect(convertLetterboxdRating(-2)).toBe(0);
    expect(convertLetterboxdRating(Number.NaN)).toBe(0);
    expect(normalizeTitle('Amélie & Co.')).toBe('amelie and co');
  });
});

describe('Letterboxd file parsing', () => {
  it('reads ratings, watched, watchlist, diary and reviews; diary ratings are not ratings', () => {
    const parsed = parseLetterboxdFiles({
      'ratings.csv': 'Date,Name,Year,Letterboxd URI,Rating\n2024-01-01,Inception,2010,https://x,3\n2024-02-01,Inception,2010,https://x,4.5\n2024-02-02,Parasite,2019,https://x,\n',
      'watched.csv': 'Date,Name,Year,Letterboxd URI\n2024-01-01,Inception,2010,https://x\n2024-01-02,Whiplash,2014,https://x\n',
      'watchlist.csv': 'Date,Name,Year,Letterboxd URI\n2024-03-01,Whiplash,2014,https://x\n2024-03-01,Dune,2021,https://x\n',
      'diary.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch\n2024-04-01,Arrival,2016,https://x,4,Yes\n',
      'reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Review,Watched Date\n2023-12-01,Inception,2010,https://x,4,Old take,2023-12-01\n2024-01-01,Inception,2010,https://x,4.5,Great,2024-01-02\n2024-04-01,Arrival,2016,https://x,5,Good,2024-04-03\n',
      'profile.csv': 'Username\nSomeone\n',
    });
    expect(parsed.films.map((f) => f.name).sort()).toEqual(['Arrival', 'Dune', 'Inception', 'Parasite', 'Whiplash']);
    // Duplicate rating for Inception keeps the last valid one; empty rating skipped.
    expect(parsed.ratings).toEqual([{ key: keyOf('Inception', 2010), rating: 4.5 }]);
    expect(parsed.watchedKeys).toContain(keyOf('Arrival', 2016));
    expect(parsed.watchedKeys).toContain(keyOf('Inception', 2010));
    expect(parsed.watchedKeys).toContain(keyOf('Whiplash', 2014));
    expect([...parsed.watchlistKeys].sort()).toEqual([keyOf('Dune', 2021), keyOf('Whiplash', 2014)].sort());
    expect(parsed.diary).toEqual([{ key: keyOf('Arrival', 2016), date: '2024-04-01', rating: 4, rewatch: true }]);
    // Duplicate reviews for one film keep the newest one.
    expect(parsed.reviews).toEqual([
      { key: keyOf('Inception', 2010), date: '2024-01-02', text: 'Great' },
      { key: keyOf('Arrival', 2016), date: '2024-04-03', text: 'Good' },
    ]);
    expect(parsed.reviewCount).toBe(2);
  });

  it('ignores nested Letterboxd folders such as deleted, likes and orphaned', () => {
    const rootReviews = 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2024-01-01,Inception,2010,https://x,4.5,No,Great,,\n';
    const parsed = parseLetterboxdFiles({
      'reviews.csv': rootReviews,
      'deleted/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n',
      'likes/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2024-02-01,Other,2020,https://x,4,No,Liked,,\n',
      'orphaned/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n',
      'letterboxd-export/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2024-03-01,Wrapped,2021,https://x,4,No,Old wrapper,,\n',
    });
    expect(parsed.reviewCount).toBe(1);
    expect(parsed.reviews).toEqual([{ key: keyOf('Inception', 2010), date: '2024-01-01', text: 'Great' }]);
  });

  it('works when optional files are missing', () => {
    const parsed = parseLetterboxdFiles({ 'watched.csv': 'Date,Name,Year\n2024-01-01,Heat,1995\n' });
    expect(parsed.films).toHaveLength(1);
    expect(parsed.ratings).toEqual([]);
    expect(parsed.watchlistKeys).toEqual([]);
    expect(parsed.reviews).toEqual([]);
    expect(parsed.reviewCount).toBe(0);
  });

  it('rejects files that are not Letterboxd exports', () => {
    expect(() => parseLetterboxdFiles({})).toThrow(/Letterboxd export/);
    expect(() => parseLetterboxdFiles({ 'random.csv': 'a,b\n1,2\n' })).toThrow(/Letterboxd export/);
  });
});

describe('ZIP reading', () => {
  it('reads stored entries and Letterboxd CSV files from a ZIP blob', async () => {
    const buffer = buildStoredZip({
      'ratings.csv': 'Name,Year,Rating\nHeat,1995,5\n',
      'nested/notes.txt': 'ignore me',
    });
    const entries = await readZipEntries(buffer);
    expect(entries.map((e) => e.name)).toEqual(['ratings.csv', 'nested/notes.txt']);
    const files = await readLetterboxdZipFile(new Blob([buffer]));
    expect(Object.keys(files)).toEqual(['ratings.csv']);
    const parsed = parseLetterboxdFiles(files);
    expect(parsed.ratings).toEqual([{ key: keyOf('Heat', 1995), rating: 5 }]);
  });

  it('reads the root reviews.csv and ignores nested export folders', async () => {
    const buffer = buildStoredZip({
      'deleted/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n',
      'reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2024-01-01,Inception,2010,https://x,4.5,No,Great,,\n',
      'likes/reviews.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2024-02-01,Other,2020,https://x,4,No,Liked,,\n',
    });
    const files = await readLetterboxdZipFile(new Blob([buffer]));
    expect(Object.keys(files)).toEqual(['reviews.csv']);
    const parsed = parseLetterboxdFiles(files);
    expect(parsed.reviewCount).toBe(1);
    expect(parsed.reviews[0].text).toBe('Great');
  });

  it('rejects files that are not ZIP archives', async () => {
    await expect(readZipEntries(new TextEncoder().encode('not a zip').buffer)).rejects.toThrow(/ZIP/);
  });
});

describe('film matching', () => {
  it('confirms an exact title with the same or next year', () => {
    const film: LetterboxdFilm = { key: keyOf('Dune', 2021), name: 'Dune', year: 2021 };
    const candidates = [movie('1', 'Dune', 1984), movie('2', 'Dune', 2021), movie('3', 'Dune: Part Two', 2024)];
    const match = evaluateFilmMatch(film, candidates);
    expect(match.status).toBe('matched');
    expect(match.movie?.id).toBe('2');
  });

  it('asks for a pick when the exact title has a different year', () => {
    const film: LetterboxdFilm = { key: keyOf('Dune', 2021), name: 'Dune', year: 2021 };
    const match = evaluateFilmMatch(film, [movie('1', 'Dune', 1984)]);
    expect(match.status).toBe('ambiguous');
    expect(match.candidates.map((m) => m.id)).toEqual(['1']);
  });

  it('asks for a pick for a close title and skips unrelated titles', () => {
    const close = evaluateFilmMatch({ key: keyOf('Dune', 2021), name: 'Dune', year: 2021 }, [movie('4', 'Dune: Part Two', 2024)]);
    expect(close.status).toBe('ambiguous');
    const none = evaluateFilmMatch({ key: keyOf('Dune', 2021), name: 'Dune', year: 2021 }, [movie('5', 'Completely Different', 2000)]);
    expect(none.status).toBe('unmatched');
    const empty = evaluateFilmMatch({ key: keyOf('Dune', 2021), name: 'Dune', year: 2021 }, []);
    expect(empty.status).toBe('unmatched');
  });

  it('prefers the exact year among equal titles', () => {
    const film: LetterboxdFilm = { key: keyOf('The Thing', 1982), name: 'The Thing', year: 1982 };
    const candidates = [movie('a', 'The Thing', 2011, 90), movie('b', 'The Thing', 1982, 20)];
    const match: FilmMatch = evaluateFilmMatch(film, candidates);
    expect(match.status).toBe('matched');
    expect(match.movie?.id).toBe('b');
  });

  it('shows only exact-title films in the pick list when they exist', () => {
    const film: LetterboxdFilm = { key: keyOf('Dune', 2015), name: 'Dune', year: 2015 };
    const candidates = [
      movie('fr', "Au large d'une vie", 2015, 80),
      movie('part-two', 'Dune: Part Two', 2024, 95),
      movie('dune-1984', 'Dune', 1984, 20),
      movie('the-dune', 'The Dune', 2014, 70),
      movie('dune-2021', 'Dune', 2021, 60),
    ];
    const match = evaluateFilmMatch(film, candidates);
    expect(match.status).toBe('ambiguous');
    expect(match.candidates.map((m) => m.id)).toEqual(['dune-2021', 'dune-1984']);
    expect(match.candidates.map((m) => m.title)).not.toContain('Dune: Part Two');
    expect(match.candidates.map((m) => m.title)).not.toContain("Au large d'une vie");
  });

  it('retries without the year when TMDB year results are unrelated', () => {
    const film: LetterboxdFilm = { key: keyOf('Dune', 2015), name: 'Dune', year: 2015 };
    // "d'une" collapses to "dune" in normalizeTitle, so these look close to the matcher.
    const yearCandidates = [movie('fr', "Au large d'une vie", 2015, 10)];
    expect(evaluateFilmMatch(film, yearCandidates).status).toBe('ambiguous');
    expect(shouldRetryWithoutYear(film, yearCandidates)).toBe(true);

    const broad = [
      movie('dune-2021', 'Dune', 2021, 90),
      movie('part-two', 'Dune: Part Two', 2024, 95),
      movie('dune-1984', 'Dune', 1984, 20),
    ];
    const merged = mergeCandidates(yearCandidates, broad);
    expect(merged.map((m) => m.id)).toEqual(['fr', 'dune-2021', 'part-two', 'dune-1984']);

    const match = evaluateFilmMatch(film, merged);
    expect(match.status).toBe('ambiguous');
    expect(match.candidates.map((m) => m.id)).toEqual(['dune-2021', 'dune-1984']);
  });

  it('does not retry without the year after a confident year match', () => {
    const film: LetterboxdFilm = { key: keyOf('Inception', 2010), name: 'Inception', year: 2010 };
    expect(shouldRetryWithoutYear(film, [movie('inception', 'Inception', 2010)])).toBe(false);
    expect(shouldRetryWithoutYear(film, [])).toBe(true);
    expect(shouldRetryWithoutYear({ key: keyOf('Dune'), name: 'Dune' }, [])).toBe(false);
  });

  it('merges candidate lists without duplicate movie IDs', () => {
    const a = movie('a', 'Dune', 2021);
    const b = movie('b', 'Dune', 1984);
    const c = movie('c', 'Dune: Part Two', 2024);
    expect(mergeCandidates([a, b], [b, c]).map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('building the imported taste profile', () => {
  const inception = movie('1', 'Inception', 2010);
  const parasite = movie('2', 'Parasite', 2019);
  const dune = movie('3', 'Dune', 2021);
  const arrival = movie('4', 'Arrival', 2016);
  const parsed: ParsedLetterboxd = {
    films: [inception, parasite, dune, arrival].map((m) => ({ key: keyOf(m.title, m.year), name: m.title, year: m.year })),
    ratings: [
      { key: keyOf('Inception', 2010), rating: 4.5 },
      { key: keyOf('Parasite', 2019), rating: 3 },
    ],
    watchedKeys: [keyOf('Inception', 2010), keyOf('Arrival', 2016)],
    watchlistKeys: [keyOf('Arrival', 2016), keyOf('Dune', 2021)],
    diary: [{ key: keyOf('Arrival', 2016), date: '2024-04-01', rating: 5, rewatch: false }],
    reviews: [
      { key: keyOf('Inception', 2010), date: '2024-01-02', text: 'Great' },
      { key: keyOf('Arrival', 2016), date: '2024-04-03', text: 'Good' },
    ],
    reviewCount: 2,
  };
  const selected: Record<string, Movie> = {
    [keyOf('Inception', 2010)]: inception,
    [keyOf('Parasite', 2019)]: parasite,
    [keyOf('Dune', 2021)]: dune,
    [keyOf('Arrival', 2016)]: arrival,
  };

  it('merges by default and never overwrites existing ratings without confirmation', () => {
    const current = taste({
      rated: { '1': 2, '9': 4 },
      reviews: { '1': { text: 'My own take', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' } },
      watched: ['1', '9'],
      watchlist: ['9'],
      favoriteMovies: ['9'],
      favoriteGenres: ['Drama'],
    });
    const { taste: next, summary } = buildImportedTaste(current, parsed, selected, { mode: 'merge', overwriteRatings: false });
    expect(next.rated['1']).toBe(2);
    expect(next.rated['9']).toBe(4);
    expect(next.rated['2']).toBe(3);
    expect(summary.ratingsApplied).toBe(1);
    expect(summary.ratingsKept).toBe(1);
    expect(next.favoriteMovies).toContain('9');
    expect(next.favoriteMovies).not.toContain('1');
    expect(next.watched).toEqual(expect.arrayContaining(['9', '1', '4']));
    expect(summary.watchedAdded).toBe(2);
    // Arrival is watched, so it is not added to the watchlist. Dune is added.
    expect(next.watchlist).toEqual(expect.arrayContaining(['9', '3']));
    expect(next.watchlist).not.toContain('4');
    expect(summary.watchlistAdded).toBe(1);
    expect(summary.favoritesAdded).toBe(0);
    expect(summary.diarySaved).toBe(1);
    expect(summary.reviewsStored).toBe(1);
    expect(summary.reviewsKept).toBe(1);
    expect(next.reviews?.['1'].text).toBe('My own take');
    expect(next.reviews?.['4']).toEqual({
      text: 'Good',
      createdAt: '2024-04-03T12:00:00.000Z',
      updatedAt: '2024-04-03T12:00:00.000Z',
    });
    expect(next.letterboxd?.reviewCount).toBe(2);
    expect(next.letterboxd?.diary).toEqual([{ movieId: '4', date: '2024-04-01', rating: 5, rewatch: false }]);
    expect(next.favoriteGenres).toEqual(['Drama']);
    // The input taste is not changed.
    expect(current.rated).toEqual({ '1': 2, '9': 4 });
    expect(current.reviews?.['1'].text).toBe('My own take');
    expect(current.reviews?.['4']).toBeUndefined();
  });

  it('overwrites existing ratings when confirmed and suggests favorites from 4.5+ ratings', () => {
    const current = taste({ rated: { '1': 2 }, favoriteMovies: [] });
    const { taste: next, summary } = buildImportedTaste(current, parsed, selected, { mode: 'merge', overwriteRatings: true });
    expect(next.rated['1']).toBe(4.5);
    expect(next.rated['2']).toBe(3);
    expect(next.favoriteMovies).toContain('1');
    expect(summary.ratingsApplied).toBe(2);
    expect(summary.ratingsKept).toBe(0);
    expect(summary.favoritesAdded).toBe(1);
    expect(summary.reviewsStored).toBe(2);
    expect(summary.reviewsKept).toBe(0);
    expect(next.reviews?.['1'].text).toBe('Great');
    expect(next.reviews?.['4'].text).toBe('Good');
  });

  it('replaces film data in replace mode but keeps profile preferences', () => {
    const current = taste({
      rated: { '9': 5 },
      watched: ['9'],
      watchlist: ['9'],
      favoriteMovies: ['9'],
      dislikedMovies: ['8'],
      reviews: { '9': { text: 'Old own review', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' } },
      favoriteGenres: ['Comedy'],
      horrorTolerance: 3,
    });
    const { taste: next, summary } = buildImportedTaste(current, parsed, selected, { mode: 'replace', overwriteRatings: false });
    expect(next.rated).toEqual({ '1': 4.5, '2': 3 });
    expect(next.watched).toEqual(expect.arrayContaining(['1', '2', '4']));
    expect(next.watched).not.toContain('9');
    expect(next.watchlist).toEqual(['3']);
    expect(next.favoriteMovies).toEqual(['1']);
    expect(next.dislikedMovies).toEqual([]);
    expect(next.reviews?.['9']).toBeUndefined();
    expect(next.reviews?.['1'].text).toBe('Great');
    expect(next.reviews?.['4'].text).toBe('Good');
    expect(next.favoriteGenres).toEqual(['Comedy']);
    expect(next.horrorTolerance).toBe(3);
    expect(summary.watchedAdded).toBe(3);
    expect(summary.favoritesAdded).toBe(1);
  });

  it('adds review text automatically when re-importing a legacy import', () => {
    const current = taste({
      letterboxd: { importedAt: '2024-01-01T00:00:00.000Z', diary: [], reviewCount: 2 },
      rated: { '1': 4.5 },
      reviews: {},
    });
    expect(hasMissingLetterboxdReviews(current)).toBe(true);
    const { taste: next, summary } = buildImportedTaste(current, parsed, selected, { mode: 'merge', overwriteRatings: false });
    expect(summary.reviewsStored).toBe(2);
    expect(next.reviews?.['1'].text).toBe('Great');
    expect(next.reviews?.['4'].text).toBe('Good');
    expect(next.letterboxd?.reviewsSaved).toBe(true);
    expect(hasMissingLetterboxdReviews(next)).toBe(false);
    // A fresh import saved as current no longer needs another re-import.
    expect(hasMissingLetterboxdReviews({ ...next, reviews: {} })).toBe(false);
  });

  it('skips unmatched films', () => {
    const current = taste();
    const { taste: next, summary } = buildImportedTaste(current, parsed, { [keyOf('Inception', 2010)]: inception }, { mode: 'merge', overwriteRatings: false });
    expect(next.rated).toEqual({ '1': 4.5 });
    expect(next.watched).toEqual(['1']);
    expect(next.watchlist).toEqual([]);
    expect(summary.matchedFilms).toBe(1);
    expect(summary.filmsTotal).toBe(4);
    expect(summary.reviewsStored).toBe(1);
    expect(next.reviews?.['1'].text).toBe('Great');
  });
});

describe('undo snapshot', () => {
  it('saves, loads and clears a snapshot with a 24 hour expiry', () => {
    const storage = memoryStorage();
    const before = taste({ rated: { '1': 4 }, favoriteGenres: ['Drama'] });
    const beforeNow = Date.now();
    const snap = saveUndoSnapshot('user-1', before, storage);
    expect(snap.expiresAt - beforeNow).toBeGreaterThanOrEqual(LETTERBOXD_UNDO_MS - 1000);
    expect(snap.expiresAt - beforeNow).toBeLessThanOrEqual(LETTERBOXD_UNDO_MS + 1000);

    const loaded = loadUndoSnapshot('user-1', storage);
    expect(loaded?.taste.rated).toEqual({ '1': 4 });
    expect(loaded?.taste.favoriteGenres).toEqual(['Drama']);
    expect(loadUndoSnapshot('user-2', storage)).toBeNull();

    clearUndoSnapshot('user-1', storage);
    expect(loadUndoSnapshot('user-1', storage)).toBeNull();
  });

  it('ignores and removes expired snapshots', () => {
    const storage = memoryStorage();
    storage.setItem('scenemate.letterboxd.undo.v1.guest', JSON.stringify({
      taste: taste({ rated: { '1': 5 } }),
      importedAt: new Date(Date.now() - 2 * LETTERBOXD_UNDO_MS).toISOString(),
      expiresAt: Date.now() - 1000,
    }));
    expect(loadUndoSnapshot(undefined, storage)).toBeNull();
    expect(storage.getItem('scenemate.letterboxd.undo.v1.guest')).toBeNull();
  });
});
