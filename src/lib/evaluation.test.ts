import { describe, expect, it } from 'vitest';
import type { ConfidenceComponents, EngineWeights, MovieSession, SessionResult } from '../types';
import { DEFAULT_WEIGHTS, defaultFilters } from './constants';
import { buildEvaluationLog, computeEvaluationReport, formatEvaluationReport, parseEvaluationInput, type EvaluationLog } from './evaluation';

const weights: EngineWeights = { ...DEFAULT_WEIGHTS };

function confidence(overrides: Partial<ConfidenceComponents> = {}): ConfidenceComponents {
  return {
    overall: 0.8, strong: true, profileDepth: 0.6, sessionEvidence: 0.7, mutualFit: 0.8, fairness: 0.8,
    topMargin: 0.5, consistency: 0.5, candidatePool: 0.7, explicitMatch: 0, ...overrides,
  };
}

function result(overrides: Partial<SessionResult> = {}): SessionResult {
  return {
    movieId: 'm-top',
    topPickId: 'm-top',
    fairnessPenalty: 0.12,
    alternatives: ['m-alt'],
    shortlist: ['m-top', 'm-alt'],
    confidence: confidence(),
    reasons: ['Good fit'],
    sharedInterests: [],
    bridge: 'Both tastes meet.',
    individual: { a: { score: 0.7, raw: 0.7, confidence: 0.8, matches: [] }, b: { score: 0.7, raw: 0.7, confidence: 0.8, matches: [] } },
    swipesA: 2,
    swipesB: 2,
    computedAt: 61_000,
    strong: true,
    ...overrides,
  };
}

function makeSession(overrides: Partial<MovieSession> = {}): MovieSession {
  const now = new Date(1_000).toISOString();
  return {
    id: 'session-1',
    code: 'ROOM23',
    hostId: 'user-alex',
    memberIds: ['user-alex', 'user-sam'],
    coupleId: 'couple-1',
    mode: 'couple',
    status: 'confirmed',
    filters: defaultFilters(),
    participants: {},
    swipes: [
      { movieId: 'm-top', userId: 'user-alex', decision: 'like', at: 1_000, sessionId: 'session-1' },
      { movieId: 'm-top', userId: 'user-sam', decision: 'super', at: 2_000, sessionId: 'session-1' },
    ],
    selectedMovieId: 'm-alt',
    result: result(),
    confirmations: ['user-alex', 'user-sam'],
    undoCount: 2,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('buildEvaluationLog', () => {
  it('builds an anonymous log without names, emails, room code or user IDs', () => {
    const session = makeSession({ status: 'confirmed' });
    const log = buildEvaluationLog(session, weights);
    const raw = JSON.stringify(log);

    expect(log.version).toBe(1);
    expect(log.sessionId).toBe('session-1');
    expect(log.memberCount).toBe(2);
    expect(log.topPickId).toBe('m-top');
    expect(log.selectedMovieId).toBe('m-alt');
    expect(log.topPickChosen).toBe(false);
    expect(log.fairnessPenalty).toBe(0.12);
    expect(log.undoCount).toBe(2);
    expect(log.timeToPickMs).toBe(60_000);
    expect(log.swipes.map((swipe) => swipe.viewer)).toEqual(['a', 'b']);
    expect(log.weights).toEqual(weights);
    expect(raw).not.toContain('user-alex');
    expect(raw).not.toContain('user-sam');
    expect(raw).not.toContain('ROOM23');
    expect(raw).not.toContain('Alex');
    expect(raw).not.toContain('Sam');
  });

  it('records top-pick selection and solo timings', () => {
    const solo = makeSession({
      id: 'session-solo',
      mode: 'solo',
      memberIds: ['user-alex'],
      coupleId: null,
      selectedMovieId: 'm-top',
      swipes: [{ movieId: 'm-top', userId: 'user-alex', decision: 'like', at: 10_000, sessionId: 'session-solo' }],
      result: result({ movieId: 'm-top', topPickId: 'm-top', computedAt: 70_000 }),
    });
    const log = buildEvaluationLog(solo, weights);
    expect(log.memberCount).toBe(1);
    expect(log.topPickChosen).toBe(true);
    expect(log.timeToPickMs).toBe(60_000);
    expect(log.swipes).toEqual([{ viewer: 'a', movieId: 'm-top', decision: 'like', at: 10_000 }]);
  });
});

function log(overrides: Partial<EvaluationLog> = {}): EvaluationLog {
  return {
    version: 1,
    sessionId: 's',
    recordedAt: '2026-12-23T00:00:00.000Z',
    mode: 'couple',
    status: 'confirmed',
    memberCount: 2,
    topPickId: 'm-top',
    selectedMovieId: 'm-top',
    topPickChosen: true,
    strong: true,
    confidence: confidence(),
    weights,
    swipes: [
      { viewer: 'a', movieId: 'm-top', decision: 'like', at: 1000 },
      { viewer: 'b', movieId: 'm-top', decision: 'super', at: 2000 },
    ],
    swipeCount: 2,
    undoCount: 0,
    timeToPickMs: 120_000,
    fairnessPenalty: 0.1,
    ...overrides,
  };
}

describe('computeEvaluationReport', () => {
  it('measures top-pick like, both-like, mutual-match, undo and time to pick', () => {
    const logs: EvaluationLog[] = [
      log({
        sessionId: 's1', mode: 'couple', strong: true, topPickId: 'm1', selectedMovieId: 'm1', topPickChosen: true,
        swipes: [
          { viewer: 'a', movieId: 'm1', decision: 'like', at: 1000 },
          { viewer: 'b', movieId: 'm1', decision: 'super', at: 2000 },
          { viewer: 'a', movieId: 'm2', decision: 'like', at: 3000 },
          { viewer: 'b', movieId: 'm2', decision: 'like', at: 4000 },
        ],
        swipeCount: 4, undoCount: 1, timeToPickMs: 120_000, fairnessPenalty: 0.1,
      }),
      log({
        sessionId: 's2', mode: 'couple', strong: true, topPickId: 'm2', selectedMovieId: 'm2', topPickChosen: true,
        swipes: [
          { viewer: 'a', movieId: 'm2', decision: 'like', at: 1000 },
          { viewer: 'b', movieId: 'm2', decision: 'like', at: 2000 },
        ],
        swipeCount: 2, undoCount: 0, timeToPickMs: 240_000, fairnessPenalty: 0.2,
      }),
      log({
        sessionId: 's3', mode: 'couple', strong: false, topPickId: 'm3', selectedMovieId: 'm4', topPickChosen: false,
        swipes: [
          { viewer: 'a', movieId: 'm3', decision: 'pass', at: 1000 },
          { viewer: 'b', movieId: 'm3', decision: 'pass', at: 2000 },
        ],
        swipeCount: 2, undoCount: 0, timeToPickMs: 480_000, fairnessPenalty: 0,
      }),
      log({
        sessionId: 's4', mode: 'solo', memberCount: 1, strong: false, topPickId: 'm5', selectedMovieId: 'm5', topPickChosen: true,
        swipes: [{ viewer: 'a', movieId: 'm5', decision: 'like', at: 1000 }],
        swipeCount: 1, undoCount: 0, timeToPickMs: 60_000, fairnessPenalty: undefined,
      }),
    ];
    const ratings = [
      { sessionId: 's1', movieId: 'm1', ratings: [5, 4] },
      { sessionId: 's2', movieId: 'm2', ratings: [4, 2] },
      { sessionId: 's3', movieId: 'm4', ratings: [3, 3] },
      { sessionId: 's4', movieId: 'm5', ratings: [5] },
    ];

    const report = computeEvaluationReport(logs, ratings);
    expect(report.sessions).toBe(4);
    expect(report.topPickChosen).toEqual({ count: 3, total: 4, rate: 0.75 });
    expect(report.topPickLike).toEqual({ count: 3, total: 3, rate: 1 });
    expect(report.bothLike).toEqual({ count: 1, total: 3, rate: 1 / 3 });
    expect(report.mutualMatch).toEqual({ count: 2, total: 3, rate: 2 / 3 });
    expect(report.undo).toMatchObject({ undos: 1, swipes: 9, actions: 10 });
    expect(report.undo.rate).toBeCloseTo(0.1, 6);
    expect(report.timeToPick).toEqual({ samples: 4, medianMs: 180_000, meanMs: 225_000 });
    expect(report.fairness.samples).toBe(3);
    expect(report.fairness.averagePenalty).toBeCloseTo(0.1, 6);
    expect(report.confidence.strong.sessions).toBe(2);
    expect(report.confidence.strong.topPickLike).toMatchObject({ count: 2, total: 2 });
    expect(report.confidence.strong.bothLike).toMatchObject({ count: 1, total: 2 });
    expect(report.confidence.closeCall.sessions).toBe(2);
    expect(report.confidence.closeCall.topPickLike).toMatchObject({ count: 1, total: 1 });
    expect(report.confidence.closeCall.mutualMatch).toEqual({ count: 0, total: 1, rate: 0 });
    expect(report.modes.couple.sessions).toBe(3);
    expect(report.modes.solo.sessions).toBe(1);
  });

  it('reports empty rates safely and formats a readable summary', () => {
    const empty = computeEvaluationReport([], []);
    expect(empty.sessions).toBe(0);
    expect(empty.topPickLike.rate).toBeNull();
    expect(empty.bothLike.rate).toBeNull();
    expect(empty.mutualMatch.rate).toBeNull();
    expect(empty.undo.rate).toBeNull();
    expect(empty.timeToPick.medianMs).toBeNull();
    const text = formatEvaluationReport(empty);
    expect(text).toContain('Sessions: 0');
    expect(text).toContain('Top pick like rate');
    expect(text).toContain('n/a');
  });
});

describe('parseEvaluationInput', () => {
  it('reads logs and ratings from a data export, including solo ratings from the profile', () => {
    const coupleLog = log({ sessionId: 's-couple', selectedMovieId: 'm2', topPickId: 'm2' });
    const soloLog = log({
      sessionId: 's-solo', mode: 'solo', memberCount: 1, selectedMovieId: 'm3', topPickId: 'm3',
      swipes: [{ viewer: 'a', movieId: 'm3', decision: 'like', at: 1000 }], swipeCount: 1,
    });
    const input = {
      sessions: [
        { id: 's-couple', memberIds: ['alex', 'sam'], evaluationLog: coupleLog },
        { id: 's-solo', memberIds: ['alex'], evaluationLog: soloLog },
        { id: 's-none', memberIds: ['alex', 'sam'] },
      ],
      couple: {
        jointWatched: [
          { movieId: 'm2', watchedAt: '2026-12-23T00:00:00.000Z', sessionId: 's-couple', ratingA: 5, ratingB: 4 },
        ],
      },
      profile: { id: 'alex', taste: { rated: { m3: 4.5 } } },
    };
    const parsed = parseEvaluationInput(input);
    expect(parsed.logs).toHaveLength(2);
    expect(parsed.ratings).toEqual(expect.arrayContaining([
      { sessionId: 's-couple', movieId: 'm2', ratings: [5, 4] },
      { sessionId: 's-solo', movieId: 'm3', ratings: [4.5] },
    ]));
  });

  it('ignores malformed logs in a raw array', () => {
    const parsed = parseEvaluationInput([log({ sessionId: 'ok' }), { version: 2, sessionId: 'bad' }, null]);
    expect(parsed.logs.map((item) => item.sessionId)).toEqual(['ok']);
  });
});
