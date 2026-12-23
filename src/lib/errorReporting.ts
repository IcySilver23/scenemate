/**
 * Lightweight client error tracking.
 * - Keeps a small, sanitized ring buffer in localStorage for local diagnosis.
 * - In cloud mode, also sends a sanitized report to the SceneMate Worker error endpoint.
 * - Demo mode never sends reports off the device.
 */

export interface ErrorReport {
  id: string;
  at: string;
  source: string;
  name: string;
  message: string;
  route: string;
  stack?: string;
  context?: Record<string, string | number | boolean>;
}

export interface ReportOptions {
  source?: string;
  route?: string;
  context?: Record<string, unknown>;
  /** Skip the duplicate check (used by tests). */
  force?: boolean;
}

export const ERROR_REPORT_STORAGE_KEY = 'scenemate.errors.v1';
const MAX_STORED_REPORTS = 20;
const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LENGTH = 1200;
const DEDUPE_WINDOW_MS = 15_000;
const REMOTE_WINDOW_MS = 60_000;
const MAX_REMOTE_PER_MINUTE = 5;
const MAX_REMOTE_PER_SESSION = 20;
const REMOTE_TIMEOUT_MS = 5_000;

let remoteEnabled = false;
let trackingInstalled = false;
const recentSignatures = new Map<string, number>();
const remoteTimestamps: number[] = [];
let remoteSent = 0;

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function redact(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/((?:password|passwd|pwd|token|secret|api[_-]?key|access_token|refresh_token|authorization|code)["']?\s*[=:]\s*)["']?[^\s&"',}]+["']?/gi, '$1[redacted]');
}

/** Removes emails, tokens, secrets and control characters, then truncates. */
export function sanitizeText(value: unknown, maxLength = MAX_MESSAGE_LENGTH): string {
  let text = redact(String(value ?? '')).trim();
  if (!text) return '';
  if (text.length > maxLength) text = `${text.slice(0, Math.max(0, maxLength - 1))}…`;
  return text;
}

/** Turns a URL path into a route shape without user, session or movie IDs or query data. */
export function safeRoute(input?: string): string {
  let path = input;
  if (path === undefined) {
    try {
      path = typeof window !== 'undefined' ? window.location.pathname : '/';
    } catch {
      path = '/';
    }
  }
  return String(path || '/')
    .split(/[?#]/)[0]
    .replace(/\/night\/[^/]+/g, '/night/:id')
    .replace(/\/movie\/[^/]+/g, '/movie/:id')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/{2,}/g, '/')
    .slice(0, 120);
}

function describeError(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) {
    return { name: error.name || 'Error', message: error.message || 'Unknown error', stack: error.stack || '' };
  }
  if (typeof error === 'string') return { name: 'Error', message: error, stack: '' };
  if (error && typeof error === 'object') {
    const item = error as { name?: unknown; message?: unknown; stack?: unknown };
    return {
      name: typeof item.name === 'string' ? item.name : 'Error',
      message: typeof item.message === 'string' ? item.message : 'Unknown error',
      stack: typeof item.stack === 'string' ? item.stack : '',
    };
  }
  return { name: 'Error', message: String(error ?? 'Unknown error'), stack: '' };
}

function sanitizeContext(context: Record<string, unknown> | undefined): Record<string, string | number | boolean> | undefined {
  if (!context) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(context).slice(0, 6)) {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    if (!safeKey) continue;
    if (typeof value === 'boolean') out[safeKey] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) out[safeKey] = value;
    else if (value !== undefined && value !== null) {
      const text = sanitizeText(value, 160);
      if (text) out[safeKey] = text;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function makeId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // Fall through to the timestamp ID.
  }
  return `err-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function readErrorReports(): ErrorReport[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(ERROR_REPORT_STORAGE_KEY) || '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is ErrorReport => Boolean(item && typeof item === 'object' && typeof (item as ErrorReport).message === 'string')).slice(-MAX_STORED_REPORTS);
  } catch {
    return [];
  }
}

export function clearErrorReports(): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(ERROR_REPORT_STORAGE_KEY);
  } catch {
    // Storage may be blocked.
  }
}

export function configureErrorReporting(options: { remote?: boolean }): void {
  if (typeof options.remote === 'boolean') remoteEnabled = options.remote;
}

/** Returns the Worker error endpoint only when remote reporting is enabled. */
export function errorReportUrl(): string {
  if (!remoteEnabled) return '';
  const explicit = String(import.meta.env.VITE_ERROR_REPORT_URL || '').trim();
  if (explicit) return explicit;
  const proxy = String(import.meta.env.VITE_TMDB_PROXY_URL || '').trim().replace(/\/+$/, '');
  return proxy ? `${proxy}/client-errors` : '';
}

function maybeSendRemote(report: ErrorReport): void {
  if (!remoteEnabled) return;
  const url = errorReportUrl();
  if (!url || typeof fetch !== 'function') return;
  const now = Date.now();
  while (remoteTimestamps.length && now - remoteTimestamps[0] > REMOTE_WINDOW_MS) remoteTimestamps.shift();
  if (remoteTimestamps.length >= MAX_REMOTE_PER_MINUTE || remoteSent >= MAX_REMOTE_PER_SESSION) return;
  remoteTimestamps.push(now);
  remoteSent += 1;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS) : undefined;
  const options: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true,
    credentials: 'omit',
    ...(controller ? { signal: controller.signal } : {}),
  };
  try {
    void fetch(url, options)
      .catch(() => undefined)
      .finally(() => { if (timer !== undefined) clearTimeout(timer); });
  } catch {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Records one sanitized error report. Never throws.
 * Returns null for a duplicate inside the dedupe window.
 */
export function reportError(error: unknown, options: ReportOptions = {}): ErrorReport | null {
  try {
    const details = describeError(error);
    const source = sanitizeText(options.source || 'app', 32) || 'app';
    const message = sanitizeText(details.message, MAX_MESSAGE_LENGTH) || 'Unknown error';
    const name = sanitizeText(details.name, 80) || 'Error';
    const route = safeRoute(options.route);
    const stack = details.stack ? sanitizeText(details.stack, MAX_STACK_LENGTH) : '';
    const now = Date.now();
    const signature = `${source}|${name}|${route}|${message}`;

    for (const [key, at] of recentSignatures) {
      if (now - at > DEDUPE_WINDOW_MS) recentSignatures.delete(key);
    }
    if (!options.force && recentSignatures.has(signature)) return null;
    recentSignatures.set(signature, now);
    if (recentSignatures.size > 100) {
      const oldest = recentSignatures.keys().next().value;
      if (oldest !== undefined) recentSignatures.delete(oldest);
    }

    const report: ErrorReport = {
      id: makeId(),
      at: new Date(now).toISOString(),
      source,
      name,
      message,
      route,
      ...(stack ? { stack } : {}),
      ...(sanitizeContext(options.context) ? { context: sanitizeContext(options.context) } : {}),
    };

    const storage = safeStorage();
    if (storage) {
      try {
        const next = [...readErrorReports(), report].slice(-MAX_STORED_REPORTS);
        storage.setItem(ERROR_REPORT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Quota or blocked storage: remote reporting may still work.
      }
    }
    maybeSendRemote(report);
    return report;
  } catch {
    return null;
  }
}

/** Installs global window error and unhandled promise rejection listeners. */
export function installErrorTracking(): () => void {
  if (trackingInstalled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => undefined;
  trackingInstalled = true;
  const onError = (event: ErrorEvent) => {
    if (!event.error && !event.message) return;
    reportError(event.error || event.message || 'Unexpected browser error', { source: 'window' });
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    if (reason && typeof reason === 'object' && (reason as { name?: string }).name === 'AbortError') return;
    reportError(reason ?? 'Unhandled promise rejection', { source: 'promise' });
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    trackingInstalled = false;
  };
}

/** Test hook: clears module state. */
export function resetErrorReportingForTests(): void {
  remoteEnabled = false;
  trackingInstalled = false;
  recentSignatures.clear();
  remoteTimestamps.length = 0;
  remoteSent = 0;
}
