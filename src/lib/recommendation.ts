import type {
  CandidateScore,
  Couple,
  CoupleModel,
  EngineWeights,
  JointWatch,
  MoodEntry,
  Movie,
  MovieSession,
  NightFilters,
  ScoreParts,
  SessionModel,
  SessionResult,
  SwipeRecord,
  TasteProfile,
  UserFit,
  UserModel,
  UserProfile,
  ConfidenceComponents,
  RejectReason,
} from '../types';
import {
  DEFAULT_MAX_SWIPES,
  DEFAULT_MIN_SWIPES,
  STRONG_CONFIDENCE,
  featureLabel,
  defaultFilters,
} from './constants';
import { effectiveWeights } from './weights';
import { providersMatchServices } from './services';
import {
  affinityDot,
  clearFeatureCache,
  cosine,
  featureContributions,
  getMovieFeatures,
  meanVector,
  type MovieFeatures,
} from './features';
import { matchesMoodTopic, moodFeatures, moodLabel, moodRequirementGroups, moodTopicLabel, movieMatchesMoodGroup } from './moodParser';

export { clearFeatureCache };
export { effectiveWeights } from './weights';

export interface MovieMap {
  [id: string]: Movie;
}

export interface RankParams {
  movies: Movie[];
  session: MovieSession;
  profileA: UserProfile;
  profileB: UserProfile;
  couple: Couple | null;
  catalog: MovieMap;
}

export interface RankOutput {
  ranked: CandidateScore[];
  models: { userA: UserModel; userB: UserModel; couple: CoupleModel; session: SessionModel };
  weights: EngineWeights;
  eligibleCount: number;
  excludedByFilter: number;
  /** True when the partners' hard moods conflict, so picks fit either request. */
  moodConflictFallback?: boolean;
}

const LONG_TERM_SWIPE_WEIGHTS: Record<SwipeRecord['decision'], number> = {
  super: 0.95, like: 0.55, save: 0.3, maybe: 0.05, pass: -0.35, never: -1.15, watched: 0.02, in_progress: 0.02,
};
const SESSION_SWIPE_WEIGHTS: Record<SwipeRecord['decision'], number> = {
  super: 1.1, like: 0.72, save: 0.4, maybe: 0.08, pass: -0.48, never: -1.2, watched: 0, in_progress: 0,
};
const POSITIVE_DECISIONS = new Set(['like', 'super']);
const NEGATIVE_DECISIONS = new Set(['pass', 'never']);

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function addFeatureVector(target: Record<string, number>, features: MovieFeatures, weight: number): void {
  for (const [key, value] of Object.entries(features.features)) {
    target[key] = (target[key] || 0) + weight * value;
  }
}

function normalizeAffinity(raw: Record<string, number>, damp = 0.55): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Math.abs(value) > 0.001) out[key] = Math.tanh(value * damp);
  }
  return out;
}

function resolveMovie(catalog: MovieMap, id: string): Movie | undefined {
  return catalog[id];
}

function movieFeatures(catalog: MovieMap, id: string): MovieFeatures | undefined {
  const movie = resolveMovie(catalog, id);
  return movie ? getMovieFeatures(movie) : undefined;
}

/** Applies an optional rejection reason to a feature bag. */
function addReasonPenalty(raw: Record<string, number>, reason: RejectReason | undefined, movie: MovieFeatures, weight: number): void {
  if (!reason) return;
  const apply = (keys: string[], amount: number) => {
    for (const key of keys) if (movie.features[key] !== undefined) raw[key] = (raw[key] || 0) + amount * weight;
  };
  switch (reason) {
    case 'too_long':
      apply(['length:long'], -0.85);
      break;
    case 'too_slow':
      apply(['pace:slow', 'theme:slowburn'], -0.65);
      break;
    case 'too_scary':
      apply(['genre:Horror', 'theme:scary', 'tone:scary'], -0.95);
      break;
    case 'genre':
      apply([`genre:${movie.primaryGenre}`], -0.95);
      break;
    case 'wrong_mood': {
      const themeKeys = Object.keys(movie.features).filter((k) => k.startsWith('theme:'));
      apply(themeKeys, -0.16);
      break;
    }
    case 'premise':
    case 'other':
      apply(Object.keys(movie.features).filter((k) => k.startsWith('theme:')), -0.22);
      break;
    case 'seen':
      break;
  }
}

function featuresFor(movie: Movie): MovieFeatures {
  return getMovieFeatures(movie);
}

export function buildUserModel(profile: UserProfile | null | undefined, catalog: MovieMap): UserModel {
  const raw: Record<string, number> = {};
  const posVectors: { vector: number[]; weight: number }[] = [];
  const negVectors: { vector: number[]; weight: number }[] = [];
  if (!profile) {
    return { affinity: {}, positiveCentroid: [], negativeCentroid: [], confidence: 0, evidence: 0, topFeatures: [] };
  }
  const taste: TasteProfile = profile.taste;
  let evidence = 0;

  const addMovieSignal = (movieId: string, weight: number) => {
    const movie = resolveMovie(catalog, movieId);
    if (!movie || !weight) return;
    const f = featuresFor(movie);
    addFeatureVector(raw, f, weight);
    if (weight > 0) posVectors.push({ vector: f.embedding, weight });
    else negVectors.push({ vector: f.embedding, weight: -weight });
  };

  // 1. Explicit onboarding answers.
  taste.favoriteGenres.forEach((g) => { raw[`genre:${g}`] = (raw[`genre:${g}`] || 0) + 1.15; });
  evidence += taste.favoriteGenres.length * 0.5;

  for (const theme of taste.favoriteThemes) {
    raw[`theme:${theme}`] = (raw[`theme:${theme}`] || 0) + 1.05;
  }
  evidence += taste.favoriteThemes.length * 0.55;

  const EMOTION_FEATURE: Record<string, string> = {
    emotional: 'theme:emotional', funny: 'theme:funny', tense: 'theme:tense', romantic: 'theme:romantic',
    scary: 'theme:scary', hopeful: 'theme:comfort', adventurous: 'theme:adventurous', thoughtful: 'theme:existential',
  };
  for (const emotion of taste.emotions) {
    const feature = EMOTION_FEATURE[emotion] || `theme:${emotion}`;
    raw[feature] = (raw[feature] || 0) + 0.65;
  }
  evidence += taste.emotions.length * 0.3;

  if (taste.pacing !== 'any') {
    raw[`pace:${taste.pacing}`] = (raw[`pace:${taste.pacing}`] || 0) + 0.85;
    evidence += 0.8;
  }
  if (taste.lengthPref !== 'any') {
    raw[`length:${taste.lengthPref}`] = (raw[`length:${taste.lengthPref}`] || 0) + 0.55;
    evidence += 0.4;
  }
  taste.decades.forEach((decade) => { raw[`era:${decade}`] = (raw[`era:${decade}`] || 0) + 0.6; });
  evidence += taste.decades.length * 0.25;
  taste.languages.forEach((lang) => { raw[`lang:${lang}`] = (raw[`lang:${lang}`] || 0) + 0.8; });
  evidence += taste.languages.length * 0.35;

  if (taste.animation === 'love') { raw['format:animation'] = (raw['format:animation'] || 0) + 0.95; raw['genre:Animation'] = (raw['genre:Animation'] || 0) + 0.6; evidence += 0.4; }
  if (taste.animation === 'avoid') { raw['format:animation'] = (raw['format:animation'] || 0) - 0.85; raw['genre:Animation'] = (raw['genre:Animation'] || 0) - 0.55; evidence += 0.4; }
  if (taste.anime === 'love') { raw['format:anime'] = (raw['format:anime'] || 0) + 0.95; evidence += 0.35; }
  if (taste.anime === 'avoid') { raw['format:anime'] = (raw['format:anime'] || 0) - 0.85; evidence += 0.35; }

  const horrorShift = (taste.horrorTolerance - 2) * 0.42;
  raw['genre:Horror'] = (raw['genre:Horror'] || 0) + horrorShift;
  raw['theme:scary'] = (raw['theme:scary'] || 0) + horrorShift * 0.8;
  raw['tone:scary'] = (raw['tone:scary'] || 0) + horrorShift * 0.7;
  if (taste.horrorTolerance === 0) raw['genre:Horror'] = (raw['genre:Horror'] || 0) - 0.35;
  evidence += 0.5;

  const expShift = (taste.experimental - 2) * 0.3;
  ['theme:surreal', 'theme:nonlinear', 'theme:existential', 'style:indie'].forEach((k) => { raw[k] = (raw[k] || 0) + expShift; });
  evidence += 0.45;

  const indieShift = (taste.indieAffinity - 50) / 50;
  raw['style:indie'] = (raw['style:indie'] || 0) + indieShift * 0.75;
  raw['style:mainstream'] = (raw['style:mainstream'] || 0) - indieShift * 0.75;
  evidence += 0.45;

  [...taste.favoriteDirectors, ...taste.favoriteActors, ...taste.favoritePeople].forEach((name) => {
    if (name) raw[`person:${name}`] = (raw[`person:${name}`] || 0) + 0.95;
  });
  evidence += new Set([...taste.favoriteDirectors, ...taste.favoriteActors, ...taste.favoritePeople]).size * 0.3;

  // 2. Ratings, favorites and explicit dislikes.
  for (const [movieId, rating] of Object.entries(taste.rated)) {
    const delta = (rating - 3) * 0.62;
    if (rating >= 4) evidence += 1;
    else if (rating <= 2) evidence += 1;
    else evidence += 0.35;
    addMovieSignal(movieId, delta);
    if (rating >= 4) evidence += 0.25;
  }
  taste.favoriteMovies.forEach((id) => {
    addMovieSignal(id, 0.95);
    evidence += 1.2;
  });
  taste.dislikedMovies.forEach((id) => {
    addMovieSignal(id, -1.35);
    evidence += 0.9;
  });

  // 3. Historical swipe decisions, including permanent rejection reasons.
  for (const swipe of taste.swipeHistory || []) {
    const movie = resolveMovie(catalog, swipe.movieId);
    if (!movie) continue;
    const f = featuresFor(movie);
    let weight = LONG_TERM_SWIPE_WEIGHTS[swipe.decision] ?? 0;
    if (swipe.decision === 'pass' && swipe.scope === 'session') weight = -0.14;
    addFeatureVector(raw, f, weight);
    if (weight > 0) posVectors.push({ vector: f.embedding, weight });
    if (weight < 0) negVectors.push({ vector: f.embedding, weight: -weight });
    if (swipe.decision === 'pass' && swipe.scope === 'permanent') addReasonPenalty(raw, swipe.reason, f, 0.7);
    if (swipe.decision === 'never') addReasonPenalty(raw, swipe.reason, f, 0.6);
    evidence += swipe.decision === 'watched' || swipe.decision === 'in_progress' ? 0.05 : swipe.decision === 'maybe' ? 0.2 : 0.6;
  }

  if (profile.onboardingComplete) evidence += 0.8;

  const posCentroid = meanVector(posVectors.flatMap(({ vector, weight }) => repeatVector(vector, Math.min(2.5, weight))));
  const negCentroid = meanVector(negVectors.flatMap(({ vector, weight }) => repeatVector(vector, Math.min(2.5, weight))));
  const affinity = normalizeAffinity(raw, 0.55);
  const topFeatures = Object.entries(affinity)
    .filter(([, v]) => v > 0.08)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([feature, value]) => ({ feature, value }));

  return {
    affinity,
    positiveCentroid: posCentroid,
    negativeCentroid: negCentroid,
    confidence: clamp(1 - Math.exp(-evidence / 11)),
    evidence,
    topFeatures,
  };
}

/** Weighted mean of vectors. Repeating a vector is a cheap way to keep weights in one flat array. */
function repeatVector(vector: number[], weight: number): number[][] {
  const out: number[][] = [];
  const whole = Math.floor(weight);
  for (let i = 0; i < whole; i++) out.push(vector);
  if (weight - whole > 0.01) out.push(vector.map((v) => v * (weight - whole)));
  return out;
}

export function buildCoupleModel(profileA: UserProfile, profileB: UserProfile, couple: Couple | null, catalog: MovieMap, prebuilt?: { userA: UserModel; userB: UserModel }): CoupleModel {
  const userA = prebuilt?.userA ?? buildUserModel(profileA, catalog);
  const userB = prebuilt?.userB ?? buildUserModel(profileB, catalog);
  const raw: Record<string, number> = {};
  const pos: { vector: number[]; weight: number }[] = [];
  const neg: { vector: number[]; weight: number }[] = [];

  // The merged individual tastes are the prior for the couple model.
  const keys = new Set([...Object.keys(userA.affinity), ...Object.keys(userB.affinity)]);
  for (const key of keys) raw[key] = 0.5 * (userA.affinity[key] || 0) + 0.5 * (userB.affinity[key] || 0);

  let jointEvidence = 0;
  const jointLiked: string[] = [];
  const jointDisliked: string[] = [];
  const addJointMovie = (movieId: string, weight: number) => {
    const movie = resolveMovie(catalog, movieId);
    if (!movie) return;
    const f = featuresFor(movie);
    addFeatureVector(raw, f, weight);
    if (weight > 0) pos.push({ vector: f.embedding, weight });
    if (weight < 0) neg.push({ vector: f.embedding, weight: -weight });
    if (weight > 0 && !jointLiked.includes(movieId)) jointLiked.push(movieId);
    if (weight < 0 && !jointDisliked.includes(movieId)) jointDisliked.push(movieId);
  };

  if (couple) {
    for (const entry of couple.jointWatched || []) {
      const a = entry.ratingA;
      const b = entry.ratingB;
      if (a !== undefined && b !== undefined) {
        jointEvidence += 1.6;
        if (a <= 2 || b <= 2) {
          addJointMovie(entry.movieId, -0.85);
        } else if (a >= 4 && b >= 4) {
          addJointMovie(entry.movieId, 0.7 + ((a + b) / 10) * 0.45);
        } else if (a >= 3 && b >= 3) {
          addJointMovie(entry.movieId, 0.3);
        } else {
          addJointMovie(entry.movieId, -0.2);
        }
      } else {
        // Watched together but not rated yet: weak shared signal.
        addJointMovie(entry.movieId, 0.12);
        jointEvidence += 0.25;
      }
    }
    for (const movieId of couple.sharedWatchlist || []) {
      addJointMovie(movieId, 0.22);
      jointEvidence += 0.18;
    }
    for (const success of couple.successful || []) {
      addJointMovie(success.movieId, 0.25);
      jointEvidence += 0.4;
    }
  }

  // Movies both already call favorites are a strong shared signal.
  const favoritesB = new Set(profileB.taste.favoriteMovies);
  for (const id of profileA.taste.favoriteMovies) {
    if (favoritesB.has(id)) {
      addJointMovie(id, 0.55);
      jointEvidence += 0.8;
    }
  }

  const jointCount = (couple?.jointWatched?.length || 0) + (couple?.successful?.length || 0) + (couple?.sharedWatchlist?.length || 0);
  const confidence = clamp(1 - Math.exp(-(jointEvidence * 1.15 + Math.min(userA.evidence, userB.evidence) * 0.16) / 4.5));
  const posCentroid = pos.length ? meanVector(pos.flatMap(({ vector, weight }) => repeatVector(vector, Math.min(2, weight)))) : [];
  const negCentroid = neg.length ? meanVector(neg.flatMap(({ vector, weight }) => repeatVector(vector, Math.min(2, weight)))) : [];

  return {
    affinity: normalizeAffinity(raw, 0.5),
    positiveCentroid: posCentroid,
    negativeCentroid: negCentroid,
    confidence,
    jointLikedIds: jointLiked,
    jointDislikedIds: jointDisliked,
  };
}

export function participantIds(session: MovieSession): string[] {
  if (session.mode === 'solo') return [session.memberIds[0]];
  return session.memberIds;
}

export function buildSessionModel(session: MovieSession, catalog: MovieMap): SessionModel {
  const raw: Record<string, number> = {};
  const pos: { vector: number[]; weight: number }[] = [];
  const neg: { vector: number[]; weight: number }[] = [];
  const swipes = [...(session.swipes || [])].sort((a, b) => a.at - b.at);
  const n = swipes.length;
  const swipesByUser: Record<string, number> = {};
  const likedIdsByUser: Record<string, string[]> = {};
  const liked: Record<string, Set<string>> = {};
  const passed: Record<string, Set<string>> = {};

  swipes.forEach((swipe, index) => {
    const movie = resolveMovie(catalog, swipe.movieId);
    const uid = swipe.userId || session.hostId || 'unknown';
    swipesByUser[uid] = (swipesByUser[uid] || 0) + 1;
    if (!liked[uid]) liked[uid] = new Set();
    if (!passed[uid]) passed[uid] = new Set();
    if (POSITIVE_DECISIONS.has(swipe.decision)) {
      liked[uid].add(swipe.movieId);
      likedIdsByUser[uid] = [...liked[uid]];
    }
    if (NEGATIVE_DECISIONS.has(swipe.decision)) passed[uid].add(swipe.movieId);
    if (!movie) return;
    const f = featuresFor(movie);
    // More recent decisions count a little more, so the queue adapts quickly.
    const recency = 0.68 + 0.32 * ((index + 1) / Math.max(1, n));
    const weight = (SESSION_SWIPE_WEIGHTS[swipe.decision] ?? 0) * recency;
    addFeatureVector(raw, f, weight);
    if (weight > 0) pos.push({ vector: f.embedding, weight });
    if (weight < 0) neg.push({ vector: f.embedding, weight: -weight });
    if (swipe.decision === 'pass' || swipe.decision === 'never') {
      addReasonPenalty(raw, swipe.reason, f, 1);
    }
  });

  const ids = participantIds(session);
  const usersWithSwipes = Object.keys(swipesByUser);
  const explicitBothLikedIds = ids.length > 1 && usersWithSwipes.length > 1 && ids.every((id) => liked[id])
    ? [...liked[ids[0]]].filter((movieId) => liked[ids[1]]?.has(movieId))
    : [];
  const passedByBothIds = ids.length > 1 && usersWithSwipes.length > 1
    ? [...(passed[ids[0]] || [])].filter((movieId) => passed[ids[1]]?.has(movieId))
    : [];

  const decisive = swipes.filter((s) => s.decision === 'like' || s.decision === 'super' || s.decision === 'pass' || s.decision === 'never');
  const positives = decisive.filter((s) => s.decision === 'like' || s.decision === 'super').length;
  const likeRate = decisive.length ? clamp(positives / decisive.length) : 0;

  return {
    affinity: normalizeAffinity(raw, 0.6),
    positiveCentroid: pos.length ? meanVector(pos.flatMap(({ vector, weight }) => repeatVector(vector, Math.min(2, weight)))) : [],
    negativeCentroid: neg.length ? meanVector(neg.flatMap(({ vector, weight }) => repeatVector(vector, Math.min(2, weight)))) : [],
    confidence: clamp(1 - Math.exp(-n / 16)),
    swipes: n,
    likeRate,
    explicitBothLikedIds,
    passedByBothIds,
    swipesByUser,
    likedIdsByUser,
  };
}

function contentSignal(user: UserModel, f: MovieFeatures): number {
  const affinitySignal = affinityDot(user.affinity, f.features);
  const posCos = user.positiveCentroid.length ? cosine(f.embedding, user.positiveCentroid) : 0;
  const negCos = user.negativeCentroid.length ? cosine(f.embedding, user.negativeCentroid) : 0;
  const semantic = 0.62 * Math.tanh(affinitySignal * 1.7) + 0.38 * Math.tanh((posCos * 1.5 - negCos * 1.05) * 1.35);
  return semantic;
}

export function fitUser(user: UserModel, movie: Movie, features?: MovieFeatures): UserFit {
  const f = features ?? featuresFor(movie);
  const signal = contentSignal(user, f);
  const qualityFit = 0.24 + 0.55 * f.qualityPrior;
  const score = user.confidence < 0.02
    ? qualityFit
    : clamp(qualityFit + user.confidence * signal * 0.58, 0.03, 0.985);
  const matches = featureContributions(user.affinity, f.features, 4);
  return { score, raw: signal, confidence: user.confidence, matches };
}

export function coupleFit(model: CoupleModel, movie: Movie, features: MovieFeatures, tasteA: number, tasteB: number): number {
  const f = features;
  const prior = (tasteA + tasteB) / 2;
  if (model.confidence < 0.02) return prior;
  const affinitySignal = affinityDot(model.affinity, f.features);
  const posCos = model.positiveCentroid.length ? cosine(f.embedding, model.positiveCentroid) : 0;
  const negCos = model.negativeCentroid.length ? cosine(f.embedding, model.negativeCentroid) : 0;
  const signal = 0.58 * Math.tanh(affinitySignal * 1.7) + 0.42 * Math.tanh((posCos * 1.5 - negCos * 1.1) * 1.4);
  return clamp(0.5 + 0.5 * signal, 0.03, 0.98) * model.confidence + prior * (1 - model.confidence);
}

export function combineMoods(session: MovieSession): MoodEntry {
  const entries = Object.values(session.participants || {})
    .map((p) => p.mood)
    .filter((m): m is MoodEntry => Boolean(m && (
      m.text || (m.tags || []).length || (m.requiredTopics || []).length || (m.requiredGenres || []).length || m.nonEnglish
    )));
  const tags = [...new Set(entries.flatMap((m) => m.tags || []))];
  const runtimeCaps = entries.map((m) => m.maxRuntime).filter((v): v is number => typeof v === 'number');
  const excludedGenres = [...new Set(entries.flatMap((m) => m.excludedGenres || []))];
  const requiredGenres = [...new Set(entries.flatMap((m) => m.requiredGenres || []))];
  const requiredTopics = [...new Set(entries.flatMap((m) => m.requiredTopics || []))];
  const unpopular = entries.some((m) => m.unpopular);
  const nonEnglish = entries.some((m) => m.nonEnglish);
  // Keep each partner's hard requests as its own set, so both must be met (AND).
  const requirementGroups = entries
    .map((m) => ({
      ...(m.requiredTopics?.length ? { requiredTopics: [...m.requiredTopics] } : {}),
      ...(m.requiredGenres?.length ? { requiredGenres: [...m.requiredGenres] } : {}),
      ...(m.nonEnglish ? { nonEnglish: true } : {}),
    }))
    .filter((g) => (g.requiredTopics?.length || 0) > 0 || (g.requiredGenres?.length || 0) > 0 || g.nonEnglish);
  return {
    text: entries.map((m) => m.text).filter(Boolean).join(' · '),
    tags,
    ...(runtimeCaps.length ? { maxRuntime: Math.min(...runtimeCaps) } : {}),
    ...(excludedGenres.length ? { excludedGenres } : {}),
    ...(requiredGenres.length ? { requiredGenres } : {}),
    ...(requiredTopics.length ? { requiredTopics } : {}),
    ...(unpopular ? { unpopular } : {}),
    ...(nonEnglish ? { nonEnglish } : {}),
    ...(requirementGroups.length ? { requirementGroups } : {}),
  };
}

/** True when a title fits the "not popular but just as good" request. */
function hiddenGem(movie: Movie, maxPopularity: number): boolean {
  return movie.popularity <= maxPopularity && movie.voteAverage >= 6.8;
}

export function moodFit(movie: Movie, features: MovieFeatures, session: MovieSession): { score: number; matchedTags: string[] } {
  const mood = combineMoods(session);
  const moodFeatureList = moodFeatures(mood.tags);
  const preferred = session.filters.preferredGenres || [];
  const requirementGroups = moodRequirementGroups(mood);
  const hasRequirements = requirementGroups.length > 0;
  if (!moodFeatureList.length && !preferred.length && !mood.maxRuntime && !hasRequirements && !mood.unpopular) {
    return { score: 0.55, matchedTags: [] };
  }

  let score = 0.5;
  const matchedTags: string[] = [];
  for (const tag of mood.tags) {
    const infoFeatures = moodFeatures([tag]);
    if (infoFeatures.some((feat) => (features.features[feat] || 0) > 0.25)) {
      matchedTags.push(tag);
      score += 0.105;
    }
  }
  if (moodFeatureList.length) {
    const total = moodFeatureList.reduce((sum, feat) => sum + (features.features[feat] || 0), 0);
    if (total === 0) score -= 0.085;
  }
  if (hasRequirements) {
    const matchedGroups = requirementGroups.filter((group) => movieMatchesMoodGroup(group, movie));
    // A title that fits every partner's request is best. In a conflict fallback,
    // a title that fits either request gets the same bonus for fairness.
    if (matchedGroups.length === requirementGroups.length) score += 0.34;
    else if (matchedGroups.length > 0) score += 0.16;
    else score -= 0.4;
    const topicHits = matchedGroups.flatMap((group) => group.requiredTopics || []).filter((topic) => matchesMoodTopic(topic, movie));
    const genreHits = matchedGroups.flatMap((group) => group.requiredGenres || []).filter((genre) => movie.genres.includes(genre));
    score += Math.min(0.2, (topicHits.length + genreHits.length) * 0.12);
  }
  if (mood.unpopular) {
    const pop = clamp(movie.popularity / 110);
    const quality = clamp((movie.voteAverage - 5.5) / 4);
    score += 0.24 * (1 - pop) + 0.22 * quality;
  }
  if (preferred.length) {
    const hits = preferred.filter((g) => movie.genres.includes(g)).length;
    score += Math.min(0.22, hits * 0.105);
    if (hits === 0) score -= 0.045;
  }
  if (mood.maxRuntime) score += movie.runtime <= mood.maxRuntime ? 0.07 : -0.16;
  return { score: clamp(score, 0.04, 0.97), matchedTags: [...new Set(matchedTags)] };
}

function hashUnit(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export function discoveryFit(movie: Movie, features: MovieFeatures, session: MovieSession, seenByA: Set<string>, seenByB: Set<string>): number {
  const unseenA = !seenByA.has(movie.id);
  const unseenB = !seenByB.has(movie.id);
  const novelty = unseenA && unseenB ? 1 : unseenA || unseenB ? 0.62 : 0.22;
  const popNorm = clamp(movie.popularity / 140);
  const exploration = clamp(session.filters.exploration ?? 0.12, 0, 1);
  const jitter = hashUnit(`${session.id}:${movie.id}:${session.swipes.length}`);
  const base = 0.44 + 0.24 * novelty + 0.13 * (1 - popNorm) + exploration * 0.38 * (jitter - 0.35);
  return clamp(base);
}

export function providerNames(movie: Movie, region: string): string[] {
  return (movie.providers?.[region] || movie.providers?.US || []).map((p) => p.name);
}

export interface FilterContext {
  region: string;
  watchedA?: Set<string>;
  watchedB?: Set<string>;
  jointWatched?: Set<string>;
  neverIds?: Set<string>;
  mood?: MoodEntry;
  /** Conflict fallback: accept a title that meets either partner's hard mood. */
  relaxMoodGroups?: boolean;
}

export function passesHardFilters(movie: Movie, filters: NightFilters, region: string, context?: Partial<FilterContext>): boolean {
  const f = featuresFor(movie);
  const wantedKind = filters.kind === 'show' ? 'show' : 'movie';
  if ((movie.kind === 'show' ? 'show' : 'movie') !== wantedKind) return false;
  if (movie.runtime > filters.maxRuntime) return false;
  if (movie.year < filters.yearFrom || movie.year > filters.yearTo) return false;
  if (filters.excludedGenres.some((g) => movie.genres.includes(g))) return false;
  if (filters.language && filters.language !== 'any') {
    if (filters.language === 'other') {
      if (movie.originalLanguage === 'en') return false;
    } else if (movie.originalLanguage !== filters.language) return false;
  }
  if (filters.services.length) {
    const providers = movie.providers?.[region] || movie.providers?.US || [];
    if (!providersMatchServices(providers, filters.services)) return false;
  }
  if (filters.content === 'no_horror') {
    if (movie.genres.includes('Horror') || f.signals.scary >= 0.5) return false;
  }
  if (filters.content === 'family') {
    if (movie.genres.some((g) => ['Horror', 'Thriller', 'Crime', 'War'].includes(g))) return false;
    if (f.signals.scary >= 0.35 || f.signals.violence >= 0.62 || f.signals.dark >= 0.72) return false;
  }
  if (!filters.allowRewatches) {
    const watched = new Set<string>([...(context?.watchedA || []), ...(context?.watchedB || []), ...(context?.jointWatched || [])]);
    if (watched.has(movie.id)) return false;
  }
  if (context?.neverIds?.has(movie.id)) return false;
  if (context?.mood && !movieMatchesMoodGroupSet(context.mood, movie, context.relaxMoodGroups)) return false;
  return true;
}

function movieMatchesMoodGroupSet(mood: MoodEntry, movie: Movie, anyGroup?: boolean): boolean {
  const groups = moodRequirementGroups(mood);
  if (!groups.length) return true;
  return anyGroup
    ? groups.some((group) => movieMatchesMoodGroup(group, movie))
    : groups.every((group) => movieMatchesMoodGroup(group, movie));
}

export function buildFilterContext(session: MovieSession, profileA: UserProfile, profileB: UserProfile, couple: Couple | null): FilterContext {
  const neverIds = new Set<string>();
  for (const p of [profileA, profileB]) {
    for (const swipe of p.taste.swipeHistory || []) if (swipe.decision === 'never') neverIds.add(swipe.movieId);
    for (const id of p.taste.dislikedMovies || []) neverIds.add(id);
  }
  return {
    region: profileA.region || 'US',
    watchedA: new Set(profileA.taste.watched || []),
    watchedB: new Set(profileB.taste.watched || []),
    jointWatched: new Set((couple?.jointWatched || []).map((j) => j.movieId)),
    neverIds,
    mood: combineMoods(session),
  };
}


function scoreOne(
  movie: Movie,
  session: MovieSession,
  profileA: UserProfile,
  profileB: UserProfile,
  models: RankOutput['models'],
  weights: EngineWeights,
  seen: { a: Set<string>; b: Set<string> },
): CandidateScore {
  const f = featuresFor(movie);
  const fitA = fitUser(models.userA, movie, f);
  const fitB = session.mode === 'solo' ? fitA : fitUser(models.userB, movie, f);
  const coupleScore = session.mode === 'solo' ? fitA.score : coupleFit(models.couple, movie, f, fitA.score, fitB.score);

  // Session behavior score.
  const sModel = models.session;
  let sessionScore = 0.5;
  if (sModel.swipes > 0) {
    const aSig = affinityDot(sModel.affinity, f.features);
    const posCos = sModel.positiveCentroid.length ? cosine(f.embedding, sModel.positiveCentroid) : 0;
    const negCos = sModel.negativeCentroid.length ? cosine(f.embedding, sModel.negativeCentroid) : 0;
    const sig = 0.6 * Math.tanh(aSig * 1.8) + 0.4 * Math.tanh((posCos * 1.5 - negCos * 1.1) * 1.5);
    sessionScore = clamp(0.5 + 0.5 * sig, 0.03, 0.98);
  }

  const mood = moodFit(movie, f, session);
  const discovery = discoveryFit(movie, f, session, seen.a, seen.b);

  const parts: ScoreParts = {
    session: sessionScore,
    tasteA: fitA.score,
    tasteB: fitB.score,
    couple: coupleScore,
    mood: mood.score,
    discovery,
  };

  let base = weights.session * parts.session + weights.userA * parts.tasteA + weights.userB * parts.tasteB
    + weights.couple * parts.couple + weights.mood * parts.mood + weights.discovery * parts.discovery;

  // Fairness: never let one partner's enthusiasm hide the other's strong dislike.
  let fairnessPenalty = 0;
  if (session.mode !== 'solo') {
    const low = Math.min(fitA.score, fitB.score);
    if (low < 0.48) fairnessPenalty = 0.4 * Math.pow((0.48 - low) / 0.48, 0.9);
    const explicitDislike = profileA.taste.dislikedMovies.includes(movie.id) || (profileA.taste.rated[movie.id] ?? 3) <= 1.5
      || profileB.taste.dislikedMovies.includes(movie.id) || (profileB.taste.rated[movie.id] ?? 3) <= 1.5;
    if (explicitDislike) fairnessPenalty += 0.16;
  }

  // Explicit consensus: if both partners already liked this exact film tonight, surface it.
  let consensusBoost = 0;
  if (sModel.explicitBothLikedIds.includes(movie.id)) {
    const both = session.swipes.filter((s) => s.movieId === movie.id && (s.decision === 'like' || s.decision === 'super'));
    consensusBoost = both.some((s) => s.decision === 'super') ? 0.105 : 0.075;
  }

  const score = clamp(base - fairnessPenalty + consensusBoost, 0, 1);

  // Shared features that both individual models respond to.
  const shared: { label: string; value: number }[] = [];
  for (const [key, value] of Object.entries(f.features)) {
    if (value <= 0.2) continue;
    const a = models.userA.affinity[key] || 0;
    const b = session.mode === 'solo' ? a : models.userB.affinity[key] || 0;
    if (a > 0.12 && b > 0.12) shared.push({ label: featureLabel(key), value: Math.min(a, b) * value });
  }
  const topSharedFeatures = [...new Set(shared.sort((a, b) => b.value - a.value).map((s) => s.label))].slice(0, 5);

  const depth = session.mode === 'solo'
    ? models.userA.confidence
    : 0.5 * (models.userA.confidence + models.userB.confidence);
  const confidence = clamp(
    (session.mode === 'solo' ? 0.55 : 0.34) * depth
    + 0.16 * models.couple.confidence
    + 0.25 * sModel.confidence
    + 0.25 * Math.sqrt(Math.max(0, fitA.score * fitB.score)),
  );

  return {
    movieId: movie.id,
    score,
    baseScore: base,
    parts,
    tasteA: fitA.score,
    tasteB: fitB.score,
    fairnessPenalty,
    confidence,
    topSharedFeatures,
    individual: { a: fitA, b: fitB },
  };
}

/** MMR-style diversity pass stops the top of the queue collapsing into one genre or franchise. */
function diversify(candidates: CandidateScore[], catalog: MovieMap, session: MovieSession): CandidateScore[] {
  if (candidates.length <= 2) return candidates;
  const strength = clamp(0.55 + session.swipes.length / 50, 0.55, 0.95);
  const pool = [...candidates].sort((a, b) => b.score - a.score || a.movieId.localeCompare(b.movieId));
  const selected: CandidateScore[] = [];
  const genresPicked: Record<string, number> = {};
  const directorPicked: Record<string, number> = {};
  const limit = Math.min(pool.length, 40);

  while (selected.length < limit && pool.length) {
    let bestIndex = 0;
    let bestAdjusted = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      const movie = catalog[c.movieId];
      if (!movie) continue;
      const f = getMovieFeatures(movie);
      let penalty = 0;
      let maxSim = 0;
      for (const chosen of selected.slice(0, 12)) {
        const cm = catalog[chosen.movieId];
        if (!cm) continue;
        maxSim = Math.max(maxSim, cosine(f.embedding, getMovieFeatures(cm).embedding));
      }
      penalty += strength * 0.1 * maxSim;
      const sameGenre = Math.min(3, genresPicked[f.primaryGenre] || 0);
      penalty += strength * 0.035 * sameGenre;
      const director = movie.directors?.[0] || movie.director || '';
      if (director && (directorPicked[director] || 0) >= 1) penalty += strength * 0.05;
      const adjusted = c.score - penalty;
      if (adjusted > bestAdjusted + 1e-9) {
        bestAdjusted = adjusted;
        bestIndex = i;
      }
    }
    const [picked] = pool.splice(bestIndex, 1);
    const pm = catalog[picked.movieId];
    if (pm) {
      const pf = getMovieFeatures(pm);
      genresPicked[pf.primaryGenre] = (genresPicked[pf.primaryGenre] || 0) + 1;
      const director = pm.directors?.[0] || pm.director || '';
      if (director) directorPicked[director] = (directorPicked[director] || 0) + 1;
    }
    // Keep the final score honest: the adjusted score includes the diversity penalty.
    picked.score = clamp(bestAdjusted, 0, 1);
    selected.push(picked);
  }
  // Append the rest in their original order so nothing eligible is lost.
  return [...selected, ...pool];
}

export function rankMovies(params: RankParams): RankOutput {
  const { movies, session, profileA, profileB, couple, catalog } = params;
  const userA = buildUserModel(profileA, catalog);
  const userB = session.mode === 'solo' ? userA : buildUserModel(profileB, catalog);
  const coupleModel = buildCoupleModel(profileA, profileB, couple, catalog, { userA, userB });
  const sessionModel = buildSessionModel(session, catalog);
  const models = { userA, userB, couple: coupleModel, session: sessionModel };
  const weights = effectiveWeights(session);
  const ctx = buildFilterContext(session, profileA, profileB, couple);
  const filters = { ...defaultFilters(), ...session.filters };
  const seenA = new Set([...(profileA.taste.watched || []), ...Object.keys(profileA.taste.rated || {}), ...(profileA.taste.favoriteMovies || [])]);
  const seenB = new Set([...(profileB.taste.watched || []), ...Object.keys(profileB.taste.rated || {}), ...(profileB.taste.favoriteMovies || [])]);
  const seen = { a: seenA, b: seenB };

  const mood = ctx.mood || combineMoods(session);
  let eligibleMovies: Movie[] = [];
  let filtered = 0;
  for (const movie of movies) {
    if (!passesHardFilters(movie, filters, ctx.region, ctx)) {
      filtered += 1;
      continue;
    }
    eligibleMovies.push(movie);
  }
  // Fair fallback: if no title can meet every partner's hard mood, allow titles
  // that meet either request. The result page tells both partners why.
  let moodConflictFallback = false;
  const moodGroups = moodRequirementGroups(mood);
  if (!eligibleMovies.length && moodGroups.length > 1) {
    const relaxedCtx = { ...ctx, relaxMoodGroups: true };
    let relaxedFiltered = 0;
    const relaxed: Movie[] = [];
    for (const movie of movies) {
      if (!passesHardFilters(movie, filters, ctx.region, relaxedCtx)) {
        relaxedFiltered += 1;
        continue;
      }
      relaxed.push(movie);
    }
    if (relaxed.length) {
      eligibleMovies = relaxed;
      filtered = relaxedFiltered;
      moodConflictFallback = true;
    }
  }
  let candidates: CandidateScore[] = eligibleMovies.map((movie) => scoreOne(movie, session, profileA, profileB, models, weights, seen));
  // "Not popular but just as good": keep the well-rated lesser-known titles when there are enough.
  if (mood.unpopular && candidates.length) {
    const gems = candidates.filter((c) => {
      const movie = catalog[c.movieId];
      return movie ? hiddenGem(movie, 55) : false;
    });
    const softer = candidates.filter((c) => {
      const movie = catalog[c.movieId];
      return movie ? hiddenGem(movie, 110) : false;
    });
    if (gems.length >= 3) {
      filtered += candidates.length - gems.length;
      candidates = gems;
    } else if (softer.length) {
      filtered += candidates.length - softer.length;
      candidates = softer;
    }
  }
  const ranked = diversify(candidates, catalog, session);
  return { ranked, models, weights, eligibleCount: ranked.length, excludedByFilter: filtered, ...(moodConflictFallback ? { moodConflictFallback } : {}) };
}

export function confidenceFromRanking(output: RankOutput, session: MovieSession, profileA: UserProfile, profileB: UserProfile): { confidence: ConfidenceComponents; top: CandidateScore | null; second: CandidateScore | null } {
  const { ranked, models } = output;
  const top = ranked[0] || null;
  const second = ranked[1] || null;
  const sessionModel = models.session;
  const solo = session.mode === 'solo';
  const counts = session.memberIds.map((id) => sessionModel.swipesByUser[id] || 0);
  const profileDepth = solo ? models.userA.confidence : 0.5 * (models.userA.confidence + models.userB.confidence);
  const sessionEvidence = solo
    ? 1 - Math.exp(-(counts[0] || 0) / 10)
    : session.memberIds.reduce((sum, id) => sum + (1 - Math.exp(-(sessionModel.swipesByUser[id] || 0) / 12)), 0) / Math.max(1, session.memberIds.length);

  if (!top) {
    return {
      top: null,
      second: null,
      confidence: {
        overall: 0, strong: false, profileDepth, sessionEvidence, mutualFit: 0, fairness: 0,
        topMargin: 0, consistency: clamp(sessionModel.likeRate * 1.25), candidatePool: 0, explicitMatch: 0,
      },
    };
  }

  const mutualFit = clamp((top.score - 0.3) / 0.5);
  const fairness = solo ? clamp(top.tasteA) : clamp(Math.sqrt(Math.max(0, top.tasteA * top.tasteB)));
  const marginRaw = top.score - (second?.score ?? 0);
  const topMargin = 1 - Math.exp(-Math.max(0, marginRaw) / 0.065);
  const consistency = clamp(sessionModel.likeRate * 1.25);
  const candidatePool = clamp(ranked.length / 8);
  const explicitMatch = sessionModel.explicitBothLikedIds.includes(top.movieId) ? 1 : 0;
  // Strong confidence requires at least some positive signal tonight. A room where
  // almost everything was passed is not a slam dunk just because profiles are deep.
  const hasPositiveSignal = explicitMatch === 1 || sessionModel.likeRate >= 0.15;
  const overall = clamp(
    (0.18 * profileDepth + 0.18 * sessionEvidence + 0.24 * mutualFit + 0.10 * fairness
      + 0.10 * topMargin + 0.10 * consistency + 0.05 * candidatePool + 0.05 * explicitMatch)
    * (hasPositiveSignal ? 1 : 0.55),
  );
  return {
    top,
    second,
    confidence: {
      overall, strong: overall >= STRONG_CONFIDENCE, profileDepth, sessionEvidence, mutualFit, fairness,
      topMargin, consistency, candidatePool, explicitMatch,
    },
  };
}

function humanList(items: string[], max = 2): string {
  const list = items.slice(0, max);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

function bridgeText(movie: Movie, profileA: UserProfile, profileB: UserProfile, models: RankOutput['models'], film: MovieFeatures): string {
  if (models.userA.confidence < 0.08 || models.userB.confidence < 0.08) {
    return 'There is not enough taste data yet, so this pick leans on overall quality and tonight’s signals.';
  }
  const active = Object.entries(film.features).filter(([, v]) => v > 0.2);
  const aRanked = active.map(([k, v]) => ({ key: k, value: (models.userA.affinity[k] || 0) * v })).sort((a, b) => b.value - a.value);
  const bRanked = active.map(([k, v]) => ({ key: k, value: (models.userB.affinity[k] || 0) * v })).sort((a, b) => b.value - a.value);
  const aTop = aRanked.find((x) => x.value > 0.1);
  const bTop = bRanked.find((x) => x.value > 0.1);
  const shared = active.map(([k, v]) => ({ key: k, value: Math.min(models.userA.affinity[k] || 0, models.userB.affinity[k] || 0) * v })).filter((x) => x.value > 0.1).sort((a, b) => b.value - a.value);
  const nameA = profileA.displayName?.split(' ')[0] || 'Partner one';
  const nameB = profileB.displayName?.split(' ')[0] || 'Partner two';
  if (shared.length && (!aTop || !bTop || shared[0].value >= 0.65 * Math.min(aTop.value, bTop.value))) {
    return `It speaks to something you both respond to: ${featureLabel(shared[0].key)}.`;
  }
  if (aTop && bTop && aTop.key !== bTop.key && aTop.value > 0 && bTop.value > 0) {
    return `It bridges ${nameA}’s love of ${featureLabel(aTop.key)} with ${nameB}’s love of ${featureLabel(bTop.key)} — ${movie.title} has both.`;
  }
  if (shared.length) return `It finds common ground in ${featureLabel(shared[0].key)} while stretching slightly toward each of your tastes.`;
  return `It balances ${nameA} and ${nameB}’s different tastes without asking either of you to compromise much.`;
}

export interface SessionResultOutput {
  result: SessionResult | null;
  output: RankOutput;
  confidence: ConfidenceComponents | null;
}

export function buildSessionResult(params: RankParams): SessionResultOutput {
  const output = rankMovies(params);
  const { session, profileA, profileB, couple, catalog } = params;
  const { confidence, top, second } = confidenceFromRanking(output, session, profileA, profileB);
  if (!top || !confidence) return { result: null, output, confidence: null };

  const movie = catalog[top.movieId];
  const film = featuresFor(movie);
  const solo = session.mode === 'solo';
  const alternatives = output.ranked.slice(1, 3).map((c) => c.movieId);
  const shortlist = output.ranked.slice(0, 6).map((c) => c.movieId);
  const reasons: string[] = [];

  if (confidence.explicitMatch) reasons.push(`You both liked ${movie.title} tonight. That is the clearest signal two people can give.`);
  const sMatch = top.parts.session;
  if (output.models.session.swipes >= 3 && sMatch >= 0.58) {
    const topSessionFeatures = Object.entries(output.models.session.affinity)
      .filter(([k, v]) => v > 0.12 && (film.features[k] || 0) > 0.2 && /^(theme|genre|pace|format|tone):/.test(k))
      .sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => featureLabel(k));
    reasons.push(topSessionFeatures.length
      ? `It follows what you have both been leaning toward tonight: ${humanList(topSessionFeatures)}.`
      : 'It fits the direction your swipes have taken tonight.');
  }
  if (top.topSharedFeatures.length >= 2) {
    reasons.push(`You both respond to ${humanList(top.topSharedFeatures, 2)}.`);
  } else if (top.topSharedFeatures.length === 1 && top.parts.tasteA > 0.55 && top.parts.tasteB > 0.55) {
    reasons.push(`You both respond to ${top.topSharedFeatures[0]}.`);
  }
  const people = [...(movie.directors || (movie.director ? [movie.director] : [])), ...(movie.cast || []).slice(0, 5)];
  const bothFavoritePeople = solo ? [] : [...new Set([...profileA.taste.favoriteDirectors, ...profileA.taste.favoriteActors, ...profileA.taste.favoritePeople])].filter((p) => [...profileB.taste.favoriteDirectors, ...profileB.taste.favoriteActors, ...profileB.taste.favoritePeople].includes(p));
  const commonPerson = people.find((p) => bothFavoritePeople.includes(p));
  if (commonPerson) reasons.push(`${commonPerson} is on both of your favorite-people lists.`);
  const mood = combineMoods(session);
  const matched = mood.tags.filter((tag) => moodFeatures([tag]).some((feat) => (film.features[feat] || 0) > 0.25)).map(moodLabel);
  const topicMatched = (mood.requiredTopics || []).filter((topic) => matchesMoodTopic(topic, movie)).map(moodTopicLabel);
  const genreMatched = (mood.requiredGenres || []).filter((genre) => movie.genres.includes(genre));
  const nonEnglishMatched = mood.nonEnglish && movie.originalLanguage && movie.originalLanguage !== 'en' ? ['Non-English'] : [];
  const moodCues = [...topicMatched, ...genreMatched, ...nonEnglishMatched, ...matched];
  if (output.moodConflictFallback) reasons.push('Your mood notes ask for different things, so no title fits both. This pick fits one of your requests. Swipe to show which way you both lean.');
  else if (moodCues.length) reasons.push(`It matches tonight’s mood: ${humanList([...new Set(moodCues)], 3)}.`);
  if (mood.unpopular && hiddenGem(movie, 55)) reasons.push('It is a lesser-known pick with strong ratings, not the usual mainstream title.');
  if (!solo && output.models.couple.confidence > 0.18 && top.parts.couple > 0.56) {
    const jointMatches = output.models.couple.jointLikedIds.filter((id) => id !== movie.id).map((id) => catalog[id]?.title).filter(Boolean);
    if (jointMatches.length) reasons.push(`It sits close to titles you enjoyed together, like ${humanList(jointMatches, 2)}.`);
  }
  if (confidence.mutualFit > 0.7 && !confidence.explicitMatch) reasons.push('Our models predict a strong fit for both of you, so neither person is settling.');
  else if (top.fairnessPenalty < 0.015 && !solo && confidence.fairness > 0.7 && !confidence.explicitMatch) reasons.push('Both of you are predicted to enjoy this — it is not a compromise pick.');
  if (top.topSharedFeatures.length === 0 && confidence.profileDepth < 0.4) reasons.push('Your profiles are still warming up, so this also leans on strong audience ratings.');
  if (reasons.length < 3 && movie.voteAverage >= 7.3) reasons.push(`Audiences rate it ${movie.voteAverage.toFixed(1)}/10 from ${Math.round(movie.voteCount).toLocaleString()} votes.`);
  if (reasons.length < 3) reasons.push(`It is a ${movie.genres.slice(0, 2).join(' / ')} pick that fits your available time at ${movie.runtime} minutes.`);

  const sharedInterests = [...new Set([
    ...top.topSharedFeatures,
    ...(solo ? [] : movie.genres.filter((g) => profileA.taste.favoriteGenres.includes(g) && profileB.taste.favoriteGenres.includes(g))),
    ...(commonPerson ? [commonPerson] : []),
    ...(matched.length ? [`Tonight’s mood: ${matched[0]}`] : []),
  ])].slice(0, 5);

  const result: SessionResult = {
    movieId: top.movieId,
    topPickId: top.movieId,
    fairnessPenalty: top.fairnessPenalty,
    alternatives,
    shortlist,
    confidence,
    reasons: [...new Set(reasons)].slice(0, 5),
    sharedInterests,
    bridge: bridgeText(movie, profileA, profileB, output.models, film),
    individual: { a: top.individual.a, b: top.individual.b },
    swipesA: output.models.session.swipesByUser[profileA.id] || 0,
    swipesB: solo ? output.models.session.swipesByUser[profileA.id] || 0 : output.models.session.swipesByUser[profileB.id] || 0,
    computedAt: Date.now(),
    strong: confidence.strong,
  };

  return { result, output, confidence };
}

/** Extra swipes each person must make after pressing Continue swiping before a new decision can happen. */
export const REOPEN_EXTRA_SWIPES = 4;

export interface CompletionDecision {
  status: 'ready' | 'needs_choice' | null;
  result: SessionResult | null;
  output: RankOutput;
  message: string;
}

/**
 * Decides whether a session has enough signal to finish.
 * Auto-finishes once both people pass the minimum swipe count and confidence is strong,
 * or earlier when both explicitly liked the same candidate. Asks for help at the cap.
 */
export function evaluateCompletion(params: RankParams, options?: { maxSwipes?: number }): CompletionDecision {
  const maxSwipes = options?.maxSwipes ?? DEFAULT_MAX_SWIPES;
  const { session } = params;
  const built = buildSessionResult(params);
  const output = built.output;
  const result = built.result;
  const solo = session.mode === 'solo';
  const participants = participantIds(session);
  const counts = participants.map((id) => output.models.session.swipesByUser[id] || 0);
  const minSwipes = solo ? Math.min(8, DEFAULT_MIN_SWIPES) : DEFAULT_MIN_SWIPES;
  const maxSwipesForMode = solo ? Math.min(15, maxSwipes) : maxSwipes;
  const reopenedAt = typeof session.reopenedAtSwipes === 'number' && session.reopenedAtSwipes >= 0
    ? session.reopenedAtSwipes
    : null;
  // After Continue swiping, every person must add fresh swipes before the room can finish again.
  const reopenedEnough = reopenedAt === null
    || participants.every((id) => session.swipes.slice(reopenedAt).filter((swipe) => swipe.userId === id).length >= REOPEN_EXTRA_SWIPES);

  if (!result) {
    return {
      status: reopenedEnough && counts.some((c) => c >= maxSwipesForMode) ? 'needs_choice' : null,
      result: null,
      output,
      message: 'No eligible movies remain. Relax a filter or widen the catalog.',
    };
  }

  const allAtMinimum = counts.every((c) => c >= minSwipes);
  const bothExploring = counts.every((c) => c >= 5);
  const explicitFastFinish = bothExploring && result.confidence.explicitMatch === 1 && result.strong;
  const allAtCap = counts.every((c) => c >= maxSwipesForMode);

  if (reopenedEnough && (allAtMinimum || explicitFastFinish) && result.confidence.strong) {
    return { status: 'ready', result, output, message: 'Both tastes and tonight’s swipes line up.' };
  }
  if (reopenedEnough && allAtCap) {
    return {
      status: 'needs_choice',
      result,
      output,
      message: result.strong
        ? 'We have a pick, but one more look from you both will help.'
        : 'We have a shortlist, but no single film is a clear winner yet.',
    };
  }
  return { status: null, result, output, message: '' };
}

export function remainingForUser(ranked: CandidateScore[], session: MovieSession, userId: string): CandidateScore[] {
  const seen = new Set(session.swipes.filter((s) => s.userId === userId).map((s) => s.movieId));
  return ranked.filter((c) => !seen.has(c.movieId));
}

export function summaryOfScoring(weights: EngineWeights): string {
  return Object.entries(weights).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(' · ');
}

/** Exposed for tests and for the post-movie feedback loop. */
export function isJointlyLiked(entry: JointWatch): boolean {
  return entry.ratingA !== undefined && entry.ratingB !== undefined && entry.ratingA >= 3.5 && entry.ratingB >= 3.5;
}
