import type { EngineWeights, MovieSession } from '../types';
import { DEFAULT_WEIGHTS } from './constants';

/** Effective scoring weights for a session, after mode changes and normalisation. */
export function effectiveWeights(session: MovieSession): EngineWeights {
  const custom = session.weights || {};
  const merged: EngineWeights = {
    session: custom.session ?? DEFAULT_WEIGHTS.session,
    userA: custom.userA ?? DEFAULT_WEIGHTS.userA,
    userB: custom.userB ?? DEFAULT_WEIGHTS.userB,
    couple: custom.couple ?? DEFAULT_WEIGHTS.couple,
    mood: custom.mood ?? DEFAULT_WEIGHTS.mood,
    discovery: custom.discovery ?? DEFAULT_WEIGHTS.discovery,
  };
  if (session.mode === 'solo') {
    // In solo mode there is no second partner or couple history to weigh.
    return {
      session: custom.session ?? 0.3,
      userA: custom.userA ?? 0.38,
      userB: 0,
      couple: 0,
      mood: custom.mood ?? 0.18,
      discovery: custom.discovery ?? 0.14,
    };
  }
  const sum = Object.values(merged).reduce((a, b) => a + b, 0);
  if (sum <= 0 || !Number.isFinite(sum)) return { ...DEFAULT_WEIGHTS };
  return {
    session: merged.session / sum,
    userA: merged.userA / sum,
    userB: merged.userB / sum,
    couple: merged.couple / sum,
    mood: merged.mood / sum,
    discovery: merged.discovery / sum,
  };
}
