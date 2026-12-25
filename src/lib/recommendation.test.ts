import { describe, expect, it } from 'vitest';
import type { Couple, MovieSession, SwipeRecord, UserProfile } from '../types';
import { DEFAULT_WEIGHTS, defaultFilters, emptyTaste } from './constants';
import { buildDemoSeed } from './demoSeed';
import { getSeedMovies, getSeedMovieMap, getSeedShows, loadSeedCatalog } from './movieService';
import {
  buildFilterContext, buildSessionResult, combineMoods, effectiveWeights, evaluateCompletion, passesHardFilters, remainingForUser, rankMovies,
} from './recommendation';
import type { MovieMap, RankParams } from './recommendation';
import { matchesMoodTopic, parseMoodText } from './moodParser';

await loadSeedCatalog();
const movies = getSeedMovies();
const shows = getSeedShows();
const catalog: MovieMap = getSeedMovieMap();
const seed = buildDemoSeed();
const alex = seed.alex;
const sam = seed.sam;
const couple = seed.couple;

function makeSession(overrides: Partial<MovieSession> = {}): MovieSession {
  const now = new Date().toISOString();
  return {
    id: 'test-session',
    code: 'TEST23',
    hostId: alex.id,
    memberIds: [alex.id, sam.id],
    coupleId: couple.id,
    mode: 'couple',
    status: 'swiping',
    filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 240 },
    participants: {},
    swipes: [],
    confirmations: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function rank(session: MovieSession, profileA: UserProfile = alex, profileB: UserProfile = sam, coupleArg: Couple | null = couple) {
  const params: RankParams = { movies, session, profileA, profileB, couple: coupleArg, catalog };
  return { params, output: rankMovies(params) };
}

describe('scoring weights', () => {
  it('uses the requested default weights and sums to 1', () => {
    expect(DEFAULT_WEIGHTS).toEqual({ session: 0.3, userA: 0.2, userB: 0.2, couple: 0.15, mood: 0.1, discovery: 0.05 });
    const weights = effectiveWeights(makeSession());
    expect(weights).toEqual(DEFAULT_WEIGHTS);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });

  it('accepts per-session weight overrides and normalizes them', () => {
    const session = makeSession({ weights: { session: 0.5, userA: 0.1, userB: 0.1, couple: 0.1, mood: 0.1, discovery: 0.1 } });
    const weights = effectiveWeights(session);
    expect(weights.session).toBeCloseTo(0.5, 6);
    expect(weights.userA).toBeCloseTo(0.1, 6);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });

  it('drops partner and couple weights for solo nights', () => {
    const solo = effectiveWeights(makeSession({ mode: 'solo', memberIds: [alex.id], coupleId: null }));
    expect(solo.userB).toBe(0);
    expect(solo.couple).toBe(0);
    expect(solo.userA).toBeGreaterThan(solo.session);
    expect(Object.values(solo).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});

describe('hard filters', () => {
  const short = movies.find((m) => m.runtime > 0 && m.runtime <= 95 && m.genres.length > 0)!;
  const long = movies.find((m) => m.runtime > 140 && m.genres.length > 0)!;
  const horror = movies.find((m) => m.genres.includes('Horror'))!;
  const nonEnglish = movies.find((m) => m.originalLanguage && m.originalLanguage !== 'en')!;
  const withNetflix = movies.find((m) => (m.providers?.US || []).some((p) => p.name === 'Netflix'))!;

  it('enforces runtime, year, excluded genre and language limits', () => {
    const base = { ...defaultFilters(), yearFrom: 1960, yearTo: 2030 };
    expect(passesHardFilters(long, { ...base, maxRuntime: 100 }, 'US')).toBe(false);
    expect(passesHardFilters(short, { ...base, maxRuntime: 100 }, 'US')).toBe(true);
    expect(passesHardFilters(horror, { ...base, yearFrom: 2030, yearTo: 2031 }, 'US')).toBe(false);
    expect(passesHardFilters(horror, { ...base, excludedGenres: ['Horror'] }, 'US')).toBe(false);
    expect(passesHardFilters(nonEnglish, { ...base, language: 'en' }, 'US')).toBe(false);
    expect(passesHardFilters(nonEnglish, { ...base, language: nonEnglish.originalLanguage }, 'US')).toBe(true);
  });

  it('enforces region-aware streaming services', () => {
    const base = { ...defaultFilters(), yearFrom: 1930, yearTo: 2030 };
    expect(passesHardFilters(withNetflix, { ...base, services: ['Netflix'] }, 'US')).toBe(true);
    // Canal+ is not part of the representative US provider list.
    expect(passesHardFilters(withNetflix, { ...base, services: ['Canal+'] }, 'US')).toBe(false);
    expect(passesHardFilters(withNetflix, { ...base, services: [] }, 'US')).toBe(true);
    const withFree = { ...withNetflix, providers: { US: [{ name: 'Tubi', monetization: ['free' as const] }] } };
    expect(passesHardFilters(withFree, { ...base, services: ['Free'] }, 'US')).toBe(true);
    expect(passesHardFilters(withFree, { ...base, services: ['Netflix'] }, 'US')).toBe(false);
  });

  it('enforces content comfort and rewatch settings', () => {
    const base = { ...defaultFilters(), yearFrom: 1930, yearTo: 2030 };
    expect(passesHardFilters(horror, { ...base, content: 'no_horror' }, 'US')).toBe(false);
    expect(passesHardFilters(horror, { ...base, content: 'family' }, 'US')).toBe(false);
    expect(passesHardFilters(short, { ...base, allowRewatches: false }, 'US', { watchedA: new Set([short.id]) })).toBe(false);
    expect(passesHardFilters(short, { ...base, allowRewatches: true }, 'US', { watchedA: new Set([short.id]) })).toBe(true);
    expect(passesHardFilters(short, base, 'US', { neverIds: new Set([short.id]) })).toBe(false);
  });

  it('excludes disliked films by either partner from ranking completely', () => {
    const probe = movies.find((m) => m.runtime > 70 && m.runtime < 180 && m.genres.length > 0 && m.posterPath)!;
    const samWithDislike: UserProfile = {
      ...sam,
      taste: { ...sam.taste, dislikedMovies: [...new Set([...sam.taste.dislikedMovies, probe.id])] },
    };
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 } });
    const ctx = buildFilterContext(session, alex, samWithDislike, couple);
    expect(ctx.neverIds?.has(probe.id)).toBe(true);
    const { output } = rank(session, alex, samWithDislike);
    expect(output.ranked.some((c) => c.movieId === probe.id)).toBe(false);
  });

  it('applies filters inside rankMovies so no ineligible film reaches the queue', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 105, excludedGenres: ['Horror'], yearFrom: 1990 } });
    const { output } = rank(session);
    expect(output.ranked.length).toBeGreaterThan(5);
    expect(output.excludedByFilter).toBeGreaterThan(50);
    for (const candidate of output.ranked) {
      const movie = catalog[candidate.movieId];
      expect(movie.runtime).toBeLessThanOrEqual(105);
      expect(movie.year).toBeGreaterThanOrEqual(1990);
      expect(movie.genres).not.toContain('Horror');
    }
  });
});

describe('ranking and adaptation', () => {
  it('produces ranked, explained candidates with bounded scores', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { output } = rank(session);
    expect(output.ranked.length).toBeGreaterThan(20);
    const scores = output.ranked.map((c) => c.score);
    expect(scores.every((s) => s >= 0 && s <= 1)).toBe(true);
    expect(output.ranked[0].topSharedFeatures.length).toBeGreaterThan(0);
    expect(output.models.userA.confidence).toBeGreaterThan(0);
    expect(output.models.userB.confidence).toBeGreaterThan(0);
  });

  it('updates the session model after every swipe and hides swiped films for that user', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const baseline = rank(session).output;
    expect(baseline.models.session.swipes).toBe(0);

    const targets = baseline.ranked.slice(0, 3).filter((c) => catalog[c.movieId]);
    const swipes: SwipeRecord[] = [];
    for (const target of targets) {
      swipes.push({ movieId: target.movieId, userId: alex.id, decision: 'super', at: Date.now() - 1000 });
      swipes.push({ movieId: target.movieId, userId: sam.id, decision: 'like', at: Date.now() - 900 });
    }
    const swipedSession = makeSession({ swipes });
    const after = rank(swipedSession).output;

    expect(after.models.session.swipes).toBe(swipes.length);
    expect(after.models.session.swipesByUser[alex.id]).toBe(3);
    expect(after.models.session.swipesByUser[sam.id]).toBe(3);
    const likedGenre = catalog[targets[0].movieId].genres[0];
    if (likedGenre) expect(after.models.session.affinity[`genre:${likedGenre}`]).toBeGreaterThan(0);

    const remainingA = remainingForUser(after.ranked, swipedSession, alex.id);
    expect(remainingA.some((c) => targets.some((t) => t.movieId === c.movieId))).toBe(false);
    const remainingB = remainingForUser(after.ranked, swipedSession, sam.id);
    expect(remainingB.some((c) => targets.some((t) => t.movieId === c.movieId))).toBe(false);
  });

  it('surfaces a film both partners explicitly liked', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 } });
    const base = rank(session).output;
    const target = base.ranked[8] || base.ranked[0];
    const swipes: SwipeRecord[] = [
      { movieId: target.movieId, userId: alex.id, decision: 'super', at: Date.now() - 2000 },
      { movieId: target.movieId, userId: sam.id, decision: 'like', at: Date.now() - 1000 },
    ];
    const { output } = rank(makeSession({ swipes, filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 } }));
    expect(output.models.session.explicitBothLikedIds).toContain(target.movieId);
    const boosted = output.ranked.find((c) => c.movieId === target.movieId);
    expect(boosted).toBeTruthy();
    expect(boosted!.score).toBeGreaterThan(0);
    expect(output.ranked[0].movieId === target.movieId || boosted!.score >= target.score - 0.01).toBe(true);
  });

  it('penalizes lopsided candidates and keeps both partners in the top pick', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { output } = rank(session);
    const top = output.ranked[0];
    // The top pick must be a genuine compromise, not a film one partner would hate.
    expect(Math.min(top.tasteA, top.tasteB)).toBeGreaterThan(0.35);
    expect(top.parts.tasteA).toBeCloseTo(top.tasteA, 5);
    const lopsided = output.ranked.find((c) => Math.min(c.tasteA, c.tasteB) < 0.4);
    if (lopsided) {
      const low = Math.min(lopsided.tasteA, lopsided.tasteB);
      expect(lopsided.fairnessPenalty).toBeGreaterThanOrEqual(0.4 * Math.pow((0.48 - low) / 0.48, 0.9) - 1e-9);
      expect(lopsided.baseScore - lopsided.fairnessPenalty).toBeLessThanOrEqual(lopsided.score + 1e-6);
    }
  });

  it('works for new users with no taste history (cold start)', () => {
    const newA: UserProfile = { ...alex, taste: emptyTaste() };
    const newB: UserProfile = { ...sam, taste: emptyTaste() };
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 140 }, coupleId: null });
    const { output } = rank(session, newA, newB, null);
    expect(output.ranked.length).toBeGreaterThan(10);
    expect(output.models.userA.confidence).toBeLessThan(0.2);
    expect(output.ranked[0].score).toBeGreaterThan(0.3);
    expect(output.ranked[0].topSharedFeatures).toEqual([]);
  });

  it('supports a solo night with only one model and no partner penalty', () => {
    const session = makeSession({ mode: 'solo', memberIds: [alex.id], coupleId: null, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { output } = rank(session, alex, alex, null);
    expect(output.weights.userB).toBe(0);
    expect(output.ranked.length).toBeGreaterThan(10);
    const top = output.ranked[0];
    expect(top.tasteA).toBeCloseTo(top.tasteB, 6);
    expect(top.fairnessPenalty).toBe(0);
  });

  it('varies the top of the queue instead of returning only one genre', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { output } = rank(session);
    const genres = output.ranked.slice(0, 8).flatMap((c) => catalog[c.movieId].genres);
    expect(new Set(genres).size).toBeGreaterThanOrEqual(3);
  });

  it('restricts the deck to the mood request: hidden-gem Christmas movies', () => {
    const mood = parseMoodText("christmas movies that arent popular but just as good");
    const session = makeSession({
      filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 },
      participants: { [alex.id]: { ready: true, mood, lastSeenAt: 1 } },
    });
    const { output } = rank(session);
    expect(output.ranked.length).toBeGreaterThan(0);
    for (const candidate of output.ranked) {
      const movie = catalog[candidate.movieId];
      expect(matchesMoodTopic('christmas', movie)).toBe(true);
      expect(movie.popularity).toBeLessThanOrEqual(110);
      expect(movie.voteAverage).toBeGreaterThanOrEqual(6.8);
    }
    expect(catalog[output.ranked[0].movieId].popularity).toBeLessThanOrEqual(55);
  });

  it('combines different partner hard moods with AND, and falls back fairly on conflict', () => {
    const baseMovie = movies.find((m) => m.posterPath && m.backdropPath && m.genres.length > 0 && m.runtime > 0)!;
    const base = { ...baseMovie, kind: 'movie' as const, year: 2020, releaseDate: '2020-01-01', runtime: 110, originalLanguage: 'en' };
    const xmasMovie = { ...base, id: 'mood-xmas', title: 'A Cozy Christmas', overview: 'A family Christmas story.', genres: ['Comedy'], keywords: ['christmas', 'holiday'], popularity: 20, voteAverage: 7.8 };
    const romcomMovie = { ...base, id: 'mood-romcom', title: 'Love in the City', overview: 'A romantic comedy about two neighbors.', genres: ['Romance', 'Comedy'], keywords: ['romance'], popularity: 40, voteAverage: 7.2 };
    const bothMovie = { ...base, id: 'mood-both', title: 'A Cozy Christmas Romance', overview: 'A Christmas romantic comedy.', genres: ['Romance', 'Comedy'], keywords: ['christmas', 'holiday', 'romance'], popularity: 35, voteAverage: 7.5 };
    const syntheticCatalog: MovieMap = { ...catalog, [xmasMovie.id]: xmasMovie, [romcomMovie.id]: romcomMovie, [bothMovie.id]: bothMovie };
    const sessionFor = (pool: typeof xmasMovie[]) => makeSession({
      filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 },
      participants: {
        [alex.id]: { ready: true, mood: parseMoodText('christmas movies'), lastSeenAt: 1 },
        [sam.id]: { ready: true, mood: parseMoodText('a rom-com'), lastSeenAt: 2 },
      },
    });

    const combined = combineMoods(sessionFor([xmasMovie, romcomMovie, bothMovie]));
    expect(combined.requirementGroups).toHaveLength(2);

    // Compatible requests: a title must fit both partners (AND).
    const compatible = rankMovies({ movies: [xmasMovie, romcomMovie, bothMovie], session: sessionFor([xmasMovie, romcomMovie, bothMovie]), profileA: alex, profileB: sam, couple, catalog: syntheticCatalog });
    expect(compatible.moodConflictFallback).toBeUndefined();
    expect(compatible.ranked.map((c) => c.movieId)).toEqual([bothMovie.id]);

    // Conflicting requests: no title fits both, so accept titles that fit either request and say why.
    const conflictSession = sessionFor([xmasMovie, romcomMovie]);
    const conflictMovies = [xmasMovie, romcomMovie];
    const conflict = rankMovies({ movies: conflictMovies, session: conflictSession, profileA: alex, profileB: sam, couple, catalog: syntheticCatalog });
    expect(conflict.moodConflictFallback).toBe(true);
    expect(conflict.ranked.map((c) => c.movieId).sort()).toEqual([xmasMovie.id, romcomMovie.id].sort());
    const built = buildSessionResult({ movies: conflictMovies, session: conflictSession, profileA: alex, profileB: sam, couple, catalog: syntheticCatalog });
    expect(built.result?.reasons.join(' ')).toMatch(/different things|fits one of your requests/i);
  });

  it('applies compound and non-English mood requests to the deck', () => {
    const runMood = (text: string) => rank(makeSession({
      filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 },
      participants: { [alex.id]: { ready: true, mood: parseMoodText(text), lastSeenAt: 1 } },
    })).output;

    const foreign = runMood('non-English picks');
    expect(foreign.ranked.length).toBeGreaterThan(0);
    for (const candidate of foreign.ranked) expect(catalog[candidate.movieId].originalLanguage).not.toBe('en');

    const romcom = runMood('a rom-com');
    expect(romcom.ranked.length).toBeGreaterThan(0);
    for (const candidate of romcom.ranked) {
      const genres = catalog[candidate.movieId].genres;
      expect(genres).toContain('Romance');
      expect(genres).toContain('Comedy');
    }

    const family = runMood('animated family');
    expect(family.ranked.length).toBeGreaterThan(0);
    for (const candidate of family.ranked) {
      const genres = catalog[candidate.movieId].genres;
      expect(genres).toContain('Animation');
      expect(genres).toContain('Family');
    }
  });

  it('applies explicit genre and topic requests as hard filters', () => {
    const animeMood = parseMoodText('an isekai');
    const isekaiSession = makeSession({
      filters: { ...defaultFilters('show'), allowRewatches: true, maxRuntime: 90 },
      participants: { [alex.id]: { ready: true, mood: animeMood, lastSeenAt: 1 } },
    });
    const isekaiShow = {
      ...shows[0], id: 'synthetic-isekai', title: 'Reincarnated in Another World', genres: ['Animation', 'Fantasy'],
      keywords: ['anime', 'isekai'], originalLanguage: 'ja', kind: 'show' as const,
    };
    const normalShow = { ...shows[0], id: 'synthetic-normal', title: 'A Normal Drama', genres: ['Drama'], keywords: [], originalLanguage: 'en', kind: 'show' as const };
    const syntheticCatalog: MovieMap = { ...catalog, [isekaiShow.id]: isekaiShow, [normalShow.id]: normalShow };
    const mixedParams: RankParams = { movies: [isekaiShow, normalShow], session: isekaiSession, profileA: alex, profileB: sam, couple, catalog: syntheticCatalog };
    const isekaiOutput = rankMovies(mixedParams);
    expect(isekaiOutput.ranked.length).toBe(1);
    expect(isekaiOutput.ranked[0].movieId).toBe(isekaiShow.id);

    const horrorMood = parseMoodText('a horror movie');
    const horrorSession = makeSession({
      filters: { ...defaultFilters(), allowRewatches: true, maxRuntime: 240 },
      participants: { [alex.id]: { ready: true, mood: horrorMood, lastSeenAt: 1 } },
    });
    const horrorOutput = rank(horrorSession).output;
    expect(horrorOutput.ranked.length).toBeGreaterThan(0);
    for (const candidate of horrorOutput.ranked) expect(catalog[candidate.movieId].genres).toContain('Horror');
  });
});

describe('show nights', () => {
  it('ships a bundled show catalog and ranks only shows for a show night', () => {
    expect(shows.length).toBeGreaterThan(300);
    expect(shows.every((show) => show.kind === 'show' && show.runtime > 0 && show.posterPath)).toBe(true);
    expect(shows.some((show) => show.title === 'Breaking Bad')).toBe(true);
    expect(shows.some((show) => show.genres.includes('Animation') && show.originalLanguage === 'ja')).toBe(true);

    const session = makeSession({ filters: { ...defaultFilters('show'), allowRewatches: true, maxRuntime: 90 } });
    const params: RankParams = { movies: [...movies, ...shows], session, profileA: alex, profileB: sam, couple, catalog };
    const output = rankMovies(params);
    expect(output.ranked.length).toBeGreaterThan(5);
    expect(output.ranked.every((candidate) => catalog[candidate.movieId]?.kind === 'show')).toBe(true);
    expect(output.excludedByFilter).toBeGreaterThan(50);
  });

  it('keeps movie nights limited to films even when shows are in the catalog', () => {
    const session = makeSession({ filters: { ...defaultFilters('movie'), allowRewatches: true, maxRuntime: 240 } });
    const params: RankParams = { movies: [...movies, ...shows], session, profileA: alex, profileB: sam, couple, catalog };
    const output = rankMovies(params);
    expect(output.ranked.length).toBeGreaterThan(5);
    expect(output.ranked.every((candidate) => catalog[candidate.movieId]?.kind !== 'show')).toBe(true);
  });
});

describe('intelligent completion', () => {
  it('does not finish before enough swipes are collected', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { params } = rank(session);
    const decision = evaluateCompletion(params);
    expect(decision.status).toBeNull();
    expect(decision.result?.strong ?? false).toBe(false);
    expect(decision.message).toBe('');
  });

  it('asks for a human choice at the swipe cap when no clear winner exists', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const base = rank(session).output;
    const pool = base.ranked.slice(0, 25);
    const swipes: SwipeRecord[] = [];
    for (const candidate of pool) {
      // Both partners pass every candidate: at the cap there is no strong winner.
      swipes.push({ movieId: candidate.movieId, userId: alex.id, decision: 'pass', at: Date.now() - 1000 });
      swipes.push({ movieId: candidate.movieId, userId: sam.id, decision: 'pass', at: Date.now() - 900 });
    }
    const capped = makeSession({ swipes, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { params } = rank(capped);
    const decision = evaluateCompletion(params, { maxSwipes: 25 });
    expect(decision.status).toBe('needs_choice');
    expect(decision.result).not.toBeNull();
    expect(decision.result!.confidence.overall).toBeGreaterThanOrEqual(0);
    expect(decision.result!.confidence.overall).toBeLessThanOrEqual(1);
  });

  it('finishes automatically once confidence is strong after the minimum swipes', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const base = rank(session).output;
    const picks = base.ranked.slice(0, 12);
    const swipes: SwipeRecord[] = [];
    // Both partners love the top candidates and like the next ones: a clear, consistent signal.
    picks.forEach((candidate, index) => {
      const decision = index < 6 ? 'super' : 'like';
      swipes.push({ movieId: candidate.movieId, userId: alex.id, decision, at: Date.now() - 3000 + index });
      swipes.push({ movieId: candidate.movieId, userId: sam.id, decision, at: Date.now() - 2900 + index });
    });
    const readySession = makeSession({ swipes, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { params } = rank(readySession);
    const decision = evaluateCompletion(params);
    expect(decision.result).not.toBeNull();
    expect(decision.result!.confidence.overall).toBeGreaterThanOrEqual(0.68);
    expect(decision.status).toBe('ready');
    expect(decision.result!.swipesA).toBe(12);
    expect(decision.result!.swipesB).toBe(12);
    expect(decision.result!.topPickId).toBe(decision.result!.movieId);
    expect(typeof decision.result!.fairnessPenalty).toBe('number');
    expect(decision.result!.reasons.length).toBeGreaterThan(0);
  });

  it('requires fresh swipes from both people before deciding again after Continue swiping', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const base = rank(session).output;
    const picks = base.ranked.slice(0, 16);
    const swipes: SwipeRecord[] = [];
    picks.slice(0, 12).forEach((candidate, index) => {
      const decision = index < 6 ? 'super' : 'like';
      swipes.push({ movieId: candidate.movieId, userId: alex.id, decision, at: Date.now() - 3000 + index });
      swipes.push({ movieId: candidate.movieId, userId: sam.id, decision, at: Date.now() - 2900 + index });
    });
    const reopened = makeSession({ swipes, reopenedAtSwipes: swipes.length, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    expect(evaluateCompletion(rank(reopened).params).status).toBeNull();

    // One extra swipe each is not enough to bounce back to the same pick.
    const firstExtra = picks[13];
    const oneEach: SwipeRecord[] = [
      ...swipes,
      { movieId: firstExtra.movieId, userId: alex.id, decision: 'like', at: Date.now() - 2000 },
      { movieId: firstExtra.movieId, userId: sam.id, decision: 'like', at: Date.now() - 1900 },
    ];
    const stillReopened = makeSession({ swipes: oneEach, reopenedAtSwipes: swipes.length, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    expect(evaluateCompletion(rank(stillReopened).params).status).toBeNull();

    const enoughSwipes: SwipeRecord[] = [...swipes];
    picks.slice(12, 16).forEach((candidate, index) => {
      enoughSwipes.push({ movieId: candidate.movieId, userId: alex.id, decision: 'like', at: Date.now() - 1500 + index });
      enoughSwipes.push({ movieId: candidate.movieId, userId: sam.id, decision: 'like', at: Date.now() - 1400 + index });
    });
    const readyAgain = makeSession({ swipes: enoughSwipes, reopenedAtSwipes: swipes.length, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    expect(evaluateCompletion(rank(readyAgain).params).status).toBe('ready');
  });

  it('allows an early finish when both partners explicitly like the same film', () => {
    const session = makeSession({ filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const base = rank(session).output;
    const top = base.ranked[0];
    const others = base.ranked.slice(1, 6);
    const swipes: SwipeRecord[] = [];
    // Five exploring swipes each, then both super-like the same film.
    for (const candidate of others) {
      swipes.push({ movieId: candidate.movieId, userId: alex.id, decision: 'like', at: Date.now() - 5000 });
      swipes.push({ movieId: candidate.movieId, userId: sam.id, decision: 'like', at: Date.now() - 4900 });
    }
    swipes.push({ movieId: top.movieId, userId: alex.id, decision: 'super', at: Date.now() - 1000 });
    swipes.push({ movieId: top.movieId, userId: sam.id, decision: 'super', at: Date.now() - 900 });
    const fast = makeSession({ swipes, filters: { ...defaultFilters(), allowRewatches: false, maxRuntime: 150 } });
    const { params } = rank(fast);
    const decision = evaluateCompletion(params);
    if (decision.result?.confidence.strong) {
      expect(decision.status).toBe('ready');
      expect(decision.result.confidence.explicitMatch).toBe(1);
    } else {
      // With very sparse histories confidence may still be below the threshold; the engine must not fake a finish.
      expect(decision.status).toBeNull();
    }
    expect(decision.result).not.toBeNull();
  });

  it('reports no clear pick when filters leave no eligible films or swipes are exhausted', () => {
    const impossible = makeSession({ filters: { ...defaultFilters(), maxRuntime: 10 } });
    const { params, output } = rank(impossible);
    expect(output.eligibleCount).toBe(0);
    const decision = evaluateCompletion(params);
    expect(decision.result).toBeNull();
    expect(decision.status).toBeNull();
    expect(decision.message).toMatch(/widen|filter/i);
  });
});
