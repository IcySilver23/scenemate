import { describe, expect, it } from 'vitest';
import { browserTimeZone, formatScheduledDate, isFutureSchedule, MAX_SCHEDULE_TIMER_DELAY_MS, nextScheduledSession, normalizeTimeZone, resolveTimeZone, scheduleTimerDelay } from './schedule';
import { defaultFilters } from './constants';
import type { MovieSession } from '../types';

function session(id: string, overrides: Partial<MovieSession>): MovieSession {
  const now = new Date().toISOString();
  return {
    id, code: id.slice(0, 6).toUpperCase(), hostId: 'alex', memberIds: ['alex'], coupleId: null, mode: 'couple', status: 'lobby',
    filters: { ...defaultFilters(), allowRewatches: false }, participants: {}, swipes: [], confirmations: [],
    createdAt: now, updatedAt: now, ...overrides,
  };
}

describe('schedule helpers', () => {
  it('formats one instant in two time zones', () => {
    const iso = '2026-12-26T20:00:00.000Z';
    const ny = formatScheduledDate(iso, 'America/New_York');
    const london = formatScheduledDate(iso, 'Europe/London');
    expect(ny).toContain('Dec 26');
    expect(ny).toContain('3:00');
    expect(ny).toMatch(/PM/);
    expect(london).toContain('Dec 26');
    expect(london).toContain('8:00');
    expect(london).toMatch(/PM/);
    expect(ny).not.toBe(london);
    expect(formatScheduledDate('not-a-date', 'UTC')).toBe('');
  });

  it('validates time zones and falls back safely', () => {
    expect(normalizeTimeZone('Europe/Paris')).toBe('Europe/Paris');
    expect(normalizeTimeZone('Not/AZone')).toBeNull();
    expect(normalizeTimeZone('')).toBeNull();
    expect(resolveTimeZone('Not/AZone', 'America/Chicago', 'Europe/London')).toBe('America/Chicago');
    expect(resolveTimeZone(undefined, null, 'Europe/London')).toBe('Europe/London');
    expect(resolveTimeZone(undefined, null, 'Bad/Zone')).toBe(browserTimeZone());
  });

  it('picks only the earliest future scheduled lobby', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    expect(isFutureSchedule('2026-12-21T12:00:00.000Z', now)).toBe(true);
    expect(isFutureSchedule('2026-12-20T12:00:00.000Z', now)).toBe(false);
    expect(isFutureSchedule('bad', now)).toBe(false);

    const sessions = [
      session('past000', { scheduledFor: '2026-12-19T12:00:00.000Z' }),
      session('later001', { scheduledFor: '2026-12-23T12:00:00.000Z' }),
      session('closed02', { status: 'swiping', scheduledFor: '2026-12-21T12:00:00.000Z' }),
      session('next0001', { scheduledFor: '2026-12-21T12:00:00.000Z' }),
      session('noschd00', {}),
    ];
    expect(nextScheduledSession(sessions, now)?.id).toBe('next0001');
    expect(nextScheduledSession([], now)).toBeNull();
  });

  it('caps long scheduled timers so nights many days away still fire later', () => {
    const now = 1_000_000;
    const year = 365 * 24 * 60 * 60 * 1000;
    expect(scheduleTimerDelay(now + year, now)).toBe(MAX_SCHEDULE_TIMER_DELAY_MS);
    expect(scheduleTimerDelay(now + 5_000, now)).toBe(5_250);
    expect(scheduleTimerDelay(now + MAX_SCHEDULE_TIMER_DELAY_MS, now)).toBe(MAX_SCHEDULE_TIMER_DELAY_MS);
    expect(scheduleTimerDelay(now, now)).toBe(0);
    expect(scheduleTimerDelay(now - 5_000, now)).toBe(0);
    expect(scheduleTimerDelay(Number.NaN, now)).toBe(0);
  });
});
