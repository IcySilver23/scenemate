import type {
  ConfidenceComponents,
  Couple,
  EngineWeights,
  JointWatch,
  MovieSession,
  SessionMode,
  SessionStatus,
  SwipeRecord,
  UserProfile,
} from '../types';

export const EVALUATION_LOG_VERSION = 1;

export type EvaluationViewer = 'a' | 'b';
export type EvaluationSwipeDecision = SwipeRecord['decision'];

export interface EvaluationSwipe {
  /** Member role in this room, not a user ID. First member is a, second member is b. */
  viewer: EvaluationViewer;
  movieId: string;
  decision: EvaluationSwipeDecision;
  at: number;
}

/** Anonymous session snapshot used to measure recommendation quality. */
export interface EvaluationLog {
  version: 1;
  sessionId: string;
  recordedAt: string;
  mode: SessionMode;
  status: SessionStatus;
  memberCount: number;
  topPickId?: string;
  selectedMovieId?: string;
  topPickChosen: boolean;
  confidence?: ConfidenceComponents;
  strong?: boolean;
  weights: EngineWeights;
  fairnessPenalty?: number;
  swipes: EvaluationSwipe[];
  swipeCount: number;
  undoCount: number;
  firstSwipeAt?: number;
  timeToPickMs?: number;
}

export interface EvaluationRating {
  sessionId: string;
  movieId: string;
  /** Post-watch star ratings for the picked film: one for solo, up to two for a couple. */
  ratings: number[];
}

export interface RateCount {
  count: number;
  total: number;
  rate: number | null;
}

export interface EvaluationBand {
  sessions: number;
  topPickLike: RateCount;
  bothLike: RateCount;
  mutualMatch: RateCount;
  undoRate: number | null;
}

export interface EvaluationReport {
  sessions: number;
  topPickChosen: RateCount;
  topPickLike: RateCount;
  bothLike: RateCount;
  mutualMatch: RateCount;
  undo: { undos: number; swipes: number; actions: number; rate: number | null };
  timeToPick: { samples: number; medianMs: number | null; meanMs: number | null };
  fairness: { samples: number; averagePenalty: number | null };
  confidence: { strong: EvaluationBand; closeCall: EvaluationBand };
  modes: Record<string, EvaluationBand>;
}

const LIKE_DECISIONS = new Set<EvaluationSwipeDecision>(['like', 'super']);

function rate(count: number, total: number): number | null {
  return total > 0 ? count / total : null;
}

function toRateCount(count: number, total: number): RateCount {
  return { count, total, rate: rate(count, total) };
}

/**
 * Builds an anonymous log from a movie night that has reached a pick.
 * Names, emails, room codes and user IDs are never included.
 */
export function buildEvaluationLog(session: MovieSession, weights: EngineWeights): EvaluationLog {
  const viewerFor = (userId?: string): EvaluationViewer | null => {
    if (!userId) return null;
    const index = session.memberIds.indexOf(userId);
    if (index === 0) return 'a';
    if (index === 1) return 'b';
    return null;
  };

  const swipes: EvaluationSwipe[] = session.swipes
    .flatMap((swipe) => {
      const viewer = viewerFor(swipe.userId);
      if (!viewer) return [];
      return [{ viewer, movieId: swipe.movieId, decision: swipe.decision, at: swipe.at }];
    })
    .sort((a, b) => a.at - b.at || a.movieId.localeCompare(b.movieId) || a.viewer.localeCompare(b.viewer));

  const firstSwipeAt = swipes.length ? Math.min(...swipes.map((swipe) => swipe.at)) : undefined;
  const pickComputedAt = session.result?.computedAt;
  const timeToPickMs = firstSwipeAt !== undefined && pickComputedAt !== undefined && pickComputedAt >= firstSwipeAt
    ? pickComputedAt - firstSwipeAt
    : undefined;
  const topPickId = session.result?.topPickId || session.result?.movieId;
  const selectedMovieId = session.selectedMovieId || session.result?.movieId;

  return {
    version: EVALUATION_LOG_VERSION,
    sessionId: session.id,
    recordedAt: new Date().toISOString(),
    mode: session.mode,
    status: session.status,
    memberCount: session.memberIds.length,
    ...(topPickId ? { topPickId } : {}),
    ...(selectedMovieId ? { selectedMovieId } : {}),
    topPickChosen: Boolean(topPickId && selectedMovieId && topPickId === selectedMovieId),
    ...(session.result?.confidence ? { confidence: session.result.confidence } : {}),
    ...(session.result?.confidence ? { strong: session.result.confidence.strong } : {}),
    weights: { ...weights },
    ...(session.result?.fairnessPenalty !== undefined ? { fairnessPenalty: session.result.fairnessPenalty } : {}),
    swipes,
    swipeCount: swipes.length,
    undoCount: Math.max(0, Math.floor(session.undoCount || 0)),
    ...(firstSwipeAt !== undefined ? { firstSwipeAt } : {}),
    ...(timeToPickMs !== undefined ? { timeToPickMs } : {}),
  };
}

interface DimensionResult {
  topPickLiked: number;
  topPickRated: number;
  bothLiked: number;
  bothRated: number;
  mutualMatched: number;
  mutualSessions: number;
  undos: number;
  swipeActions: number;
}

function addLogToDimension(log: EvaluationLog, ratingByKey: Map<string, EvaluationRating>, out: DimensionResult): void {
  const selectedId = log.selectedMovieId || log.topPickId;
  const ratings = selectedId ? ratingByKey.get(`${log.sessionId}:${selectedId}`)?.ratings || [] : [];

  // Top-pick like rate uses the chosen engine top pick and post-watch ratings (4–5 stars).
  if (log.topPickChosen && log.topPickId === selectedId && ratings.length > 0) {
    out.topPickRated += 1;
    if (ratings.some((rating) => rating >= 4)) out.topPickLiked += 1;
  }

  // Both-like rate uses the picked film when both partners rated it (4–5 stars each).
  if (log.memberCount > 1 && selectedId && ratings.length >= 2) {
    out.bothRated += 1;
    if (ratings.filter((rating) => rating >= 4).length >= 2) out.bothLiked += 1;
  }

  // Mutual-match rate uses explicit two-person sessions where both liked the same film while swiping.
  if (log.memberCount > 1) {
    out.mutualSessions += 1;
    const likedByViewer = new Map<string, Set<EvaluationViewer>>();
    for (const swipe of log.swipes) {
      if (!LIKE_DECISIONS.has(swipe.decision)) continue;
      const viewers = likedByViewer.get(swipe.movieId) || new Set<EvaluationViewer>();
      viewers.add(swipe.viewer);
      likedByViewer.set(swipe.movieId, viewers);
    }
    if ([...likedByViewer.values()].some((viewers) => viewers.size >= 2)) out.mutualMatched += 1;
  }

  out.undos += log.undoCount;
  out.swipeActions += log.swipeCount + log.undoCount;
}

function toBand(dimension: DimensionResult): EvaluationBand {
  return {
    sessions: 0,
    topPickLike: toRateCount(dimension.topPickLiked, dimension.topPickRated),
    bothLike: toRateCount(dimension.bothLiked, dimension.bothRated),
    mutualMatch: toRateCount(dimension.mutualMatched, dimension.mutualSessions),
    undoRate: rate(dimension.undos, dimension.swipeActions),
  };
}

function emptyDimension(): DimensionResult {
  return {
    topPickLiked: 0, topPickRated: 0, bothLiked: 0, bothRated: 0,
    mutualMatched: 0, mutualSessions: 0, undos: 0, swipeActions: 0,
  };
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Computes the Phase 5 evaluation metrics from consented logs and post-watch ratings. */
export function computeEvaluationReport(logs: EvaluationLog[], ratings: EvaluationRating[] = []): EvaluationReport {
  const validLogs = logs.filter((log) => Boolean(log) && log.version === EVALUATION_LOG_VERSION && typeof log.sessionId === 'string');
  const ratingByKey = new Map<string, EvaluationRating>();
  for (const entry of ratings) {
    if (!entry || typeof entry.sessionId !== 'string' || typeof entry.movieId !== 'string') continue;
    const values = entry.ratings.filter((value) => typeof value === 'number' && Number.isFinite(value));
    if (!values.length) continue;
    const key = `${entry.sessionId}:${entry.movieId}`;
    // Keep both partner ratings even when they have the same value.
    if (!ratingByKey.has(key)) ratingByKey.set(key, { sessionId: entry.sessionId, movieId: entry.movieId, ratings: values });
  }

  const all = emptyDimension();
  const strong = emptyDimension();
  const closeCall = emptyDimension();
  const modeDimensions = new Map<string, DimensionResult>();
  let topPickSessions = 0;
  let topPickChosen = 0;
  let fairnessSamples = 0;
  let fairnessTotal = 0;
  const times: number[] = [];

  for (const log of validLogs) {
    addLogToDimension(log, ratingByKey, all);
    const band = log.strong ? strong : closeCall;
    addLogToDimension(log, ratingByKey, band);
    let mode = modeDimensions.get(log.mode);
    if (!mode) { mode = emptyDimension(); modeDimensions.set(log.mode, mode); }
    addLogToDimension(log, ratingByKey, mode);

    if (log.topPickId) {
      topPickSessions += 1;
      if (log.topPickChosen) topPickChosen += 1;
    }
    if (typeof log.timeToPickMs === 'number' && Number.isFinite(log.timeToPickMs) && log.timeToPickMs >= 0) {
      times.push(log.timeToPickMs);
    }
    if (typeof log.fairnessPenalty === 'number' && Number.isFinite(log.fairnessPenalty)) {
      fairnessSamples += 1;
      fairnessTotal += log.fairnessPenalty;
    }
  }

  const strongBand = toBand(strong);
  strongBand.sessions = validLogs.filter((log) => Boolean(log.strong)).length;
  const closeBand = toBand(closeCall);
  closeBand.sessions = validLogs.filter((log) => !log.strong).length;
  const modes: Record<string, EvaluationBand> = {};
  for (const [modeName, dimension] of modeDimensions) {
    const band = toBand(dimension);
    band.sessions = validLogs.filter((log) => log.mode === modeName).length;
    modes[modeName] = band;
  }

  return {
    sessions: validLogs.length,
    topPickChosen: toRateCount(topPickChosen, topPickSessions),
    topPickLike: toRateCount(all.topPickLiked, all.topPickRated),
    bothLike: toRateCount(all.bothLiked, all.bothRated),
    mutualMatch: toRateCount(all.mutualMatched, all.mutualSessions),
    undo: { undos: all.undos, swipes: validLogs.reduce((sum, log) => sum + log.swipeCount, 0), actions: all.swipeActions, rate: rate(all.undos, all.swipeActions) },
    timeToPick: {
      samples: times.length,
      medianMs: median(times),
      meanMs: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    },
    fairness: {
      samples: fairnessSamples,
      averagePenalty: fairnessSamples ? fairnessTotal / fairnessSamples : null,
    },
    confidence: { strong: strongBand, closeCall: closeBand },
    modes,
  };
}

function isEvaluationLog(value: unknown): value is EvaluationLog {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<EvaluationLog>;
  return candidate.version === EVALUATION_LOG_VERSION
    && typeof candidate.sessionId === 'string'
    && Array.isArray(candidate.swipes)
    && typeof candidate.memberCount === 'number';
}

function collectRatings(target: Map<string, number[]>, sessionId: string | undefined, movieId: string | undefined, values: (number | undefined)[]) {
  if (!sessionId || !movieId) return;
  const clean = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (!clean.length) return;
  const key = `${sessionId}:${movieId}`;
  if (!target.has(key)) target.set(key, clean);
}

function collectExportRatings(input: Record<string, unknown>, target: Map<string, number[]>): void {
  const couples: unknown[] = [];
  if (input.couple && typeof input.couple === 'object') couples.push(input.couple);
  if (Array.isArray(input.couples)) couples.push(...input.couples);
  for (const rawCouple of couples) {
    if (!rawCouple || typeof rawCouple !== 'object') continue;
    const jointWatched = (rawCouple as Partial<Couple>).jointWatched;
    if (!Array.isArray(jointWatched)) continue;
    for (const rawEntry of jointWatched) {
      const entry = rawEntry as Partial<JointWatch>;
      collectRatings(target, entry.sessionId, entry.movieId, [entry.ratingA, entry.ratingB]);
    }
  }

  const sessions = Array.isArray(input.sessions) ? input.sessions : [];
  const profiles: UserProfile[] = [];
  if (input.profile && typeof input.profile === 'object') profiles.push(input.profile as UserProfile);
  if (Array.isArray(input.profiles)) profiles.push(...(input.profiles as UserProfile[]));
  for (const rawSession of sessions) {
    if (!rawSession || typeof rawSession !== 'object') continue;
    const session = rawSession as Partial<MovieSession>;
    const log = session.evaluationLog;
    if (!log || !isEvaluationLog(log) || log.memberCount !== 1) continue;
    const selectedId = log.selectedMovieId || log.topPickId;
    const memberId = Array.isArray(session.memberIds) ? session.memberIds[0] : undefined;
    const profile = profiles.find((item) => item && item.id === memberId) || (input.profile as UserProfile | undefined);
    const rating = selectedId ? profile?.taste?.rated?.[selectedId] : undefined;
    collectRatings(target, log.sessionId, selectedId, [rating]);
  }
}

/**
 * Accepts an array of logs, a SessionMate data export, or a snapshot with profiles, sessions and couples.
 * Returns only valid evaluation logs and the ratings used for post-watch outcomes.
 */
export function parseEvaluationInput(input: unknown): { logs: EvaluationLog[]; ratings: EvaluationRating[] } {
  const logs: EvaluationLog[] = [];
  const ratingMap = new Map<string, number[]>();

  if (Array.isArray(input)) {
    for (const item of input) {
      if (isEvaluationLog(item)) logs.push(item);
      else if (item && typeof item === 'object' && isEvaluationLog((item as { evaluationLog?: unknown }).evaluationLog)) {
        logs.push((item as { evaluationLog: EvaluationLog }).evaluationLog);
      }
    }
  } else if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (Array.isArray(obj.logs)) {
      for (const item of obj.logs) if (isEvaluationLog(item)) logs.push(item);
    }
    if (Array.isArray(obj.ratings)) {
      for (const raw of obj.ratings) {
        if (!raw || typeof raw !== 'object') continue;
        const entry = raw as Partial<EvaluationRating>;
        if (typeof entry.sessionId !== 'string' || typeof entry.movieId !== 'string' || !Array.isArray(entry.ratings)) continue;
        collectRatings(ratingMap, entry.sessionId, entry.movieId, entry.ratings);
      }
    }
    if (Array.isArray(obj.sessions)) {
      for (const raw of obj.sessions) {
        if (!raw || typeof raw !== 'object') continue;
        const candidate = raw as Partial<MovieSession>;
        if (isEvaluationLog(candidate.evaluationLog)) logs.push(candidate.evaluationLog);
      }
    }
    collectExportRatings(obj, ratingMap);
  }

  const ratings: EvaluationRating[] = [...ratingMap.entries()].map(([key, values]) => {
    const split = key.indexOf(':');
    return { sessionId: key.slice(0, split), movieId: key.slice(split + 1), ratings: values };
  });
  return { logs, ratings };
}

function formatPercent(rateValue: number | null): string {
  return rateValue === null ? 'n/a' : `${(rateValue * 100).toFixed(1)}%`;
}

function formatRateCount(label: string, value: RateCount): string {
  return `${label}: ${formatPercent(value.rate)} (${value.count}/${value.total})`;
}

function formatBand(label: string, band: EvaluationBand): string {
  return [
    `  ${label} (${band.sessions} sessions)`,
    `    ${formatRateCount('Top pick liked', band.topPickLike)}`,
    `    ${formatRateCount('Both liked', band.bothLike)}`,
    `    ${formatRateCount('Mutual match', band.mutualMatch)}`,
    `    Undo rate: ${formatPercent(band.undoRate)}`,
  ].join('\n');
}

export function formatEvaluationReport(report: EvaluationReport): string {
  const lines = [
    'SceneMate session evaluation report',
    `Sessions: ${report.sessions}`,
    formatRateCount('Top pick chosen', report.topPickChosen),
    formatRateCount('Top pick like rate (chosen top pick rated 4+ by at least one partner)', report.topPickLike),
    formatRateCount('Both-like rate (picked film rated 4+ by both partners)', report.bothLike),
    formatRateCount('Mutual-match rate (two-person sessions with a shared like/super like)', report.mutualMatch),
    `Undo rate: ${formatPercent(report.undo.rate)} (${report.undo.undos} undos / ${report.undo.actions} swipe actions; ${report.undo.swipes} final swipes)`,
    `Time to pick: median ${report.timeToPick.medianMs === null ? 'n/a' : `${(report.timeToPick.medianMs / 60000).toFixed(1)} min`}, mean ${report.timeToPick.meanMs === null ? 'n/a' : `${(report.timeToPick.meanMs / 60000).toFixed(1)} min`} (${report.timeToPick.samples} sessions)`,
    `Fairness penalty: average ${report.fairness.averagePenalty === null ? 'n/a' : report.fairness.averagePenalty.toFixed(3)} (${report.fairness.samples} sessions)`,
    'Confidence bands:',
    formatBand('Strong pick', report.confidence.strong),
    formatBand('Close call', report.confidence.closeCall),
  ];
  const modeNames = Object.keys(report.modes);
  if (modeNames.length) {
    lines.push('Modes:');
    for (const name of modeNames) lines.push(formatBand(name, report.modes[name]));
  }
  return lines.join('\n');
}
