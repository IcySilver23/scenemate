import type { MovieSession } from '../types';

const FALLBACK_TIME_ZONE = 'UTC';

/** Browser IANA time zone, for example Europe/London. */
export function browserTimeZone(): string {
  try {
    return normalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) || FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

export function normalizeTimeZone(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0);
    return value;
  } catch {
    return null;
  }
}

export function resolveTimeZone(explicit?: string | null, profileZone?: string | null, fallback?: string): string {
  return normalizeTimeZone(explicit) || normalizeTimeZone(profileZone) || normalizeTimeZone(fallback) || browserTimeZone();
}

/** Friendlier date and time for one time zone, including a short zone label. */
export function formatScheduledDate(iso: string, timeZone: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  };
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, options).format(date);
  }
}

export function isFutureSchedule(iso: string | undefined | null, now = Date.now()): boolean {
  if (!iso) return false;
  const at = Date.parse(iso);
  return Number.isFinite(at) && at > now;
}

/** Earliest upcoming lobby room that has a scheduled date and time. */
export function nextScheduledSession(sessions: MovieSession[], now = Date.now()): MovieSession | null {
  return sessions
    .filter((session) => session.status === 'lobby' && isFutureSchedule(session.scheduledFor, now))
    .sort((a, b) => Date.parse(a.scheduledFor as string) - Date.parse(b.scheduledFor as string))[0] || null;
}
