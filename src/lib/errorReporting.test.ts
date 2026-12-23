import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ERROR_REPORT_STORAGE_KEY,
  clearErrorReports,
  configureErrorReporting,
  installErrorTracking,
  readErrorReports,
  reportError,
  resetErrorReportingForTests,
  safeRoute,
  sanitizeText,
} from './errorReporting';

function makeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

beforeEach(() => {
  resetErrorReportingForTests();
  vi.stubGlobal('localStorage', makeStorage());
  vi.stubGlobal('window', {
    location: { pathname: '/movie/603', search: '?token=secret', hash: '#x' },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

afterEach(() => {
  resetErrorReportingForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('error report sanitizing', () => {
  it('redacts emails, bearer tokens, JWTs and secret fields', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop';
    const text = sanitizeText(`Mail user@example.com Bearer abc123 ${jwt} password=hunter2 token: topsecret`);
    expect(text).not.toContain('user@example.com');
    expect(text).not.toContain('abc123');
    expect(text).not.toContain(jwt);
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('topsecret');
    expect(text).toContain('[email]');
    expect(text).toContain('Bearer [redacted]');
    expect(text).toContain('[token]');
  });

  it('truncates long text and normalizes route IDs and query strings', () => {
    expect(sanitizeText('x'.repeat(600), 500)).toHaveLength(500);
    expect(safeRoute('/scenemate/night/abc-123/swipe?code=SECRET#x')).toBe('/scenemate/night/:id/swipe');
    expect(safeRoute('/movie/tmdb-603')).toBe('/movie/:id');
    expect(safeRoute('/couple/123e4567-e89b-12d3-a456-426614174000')).toBe('/couple/:id');
    expect(safeRoute('/discover?x=1')).toBe('/discover');
  });
});

describe('local error buffer', () => {
  it('stores sanitized reports, dedupes repeats and keeps only the newest 20', () => {
    const first = reportError(new Error('Boom user@example.com'), { source: 'window', route: '/movie/603?token=secret' });
    expect(first).not.toBeNull();
    expect(first?.message).toContain('[email]');
    expect(first?.route).toBe('/movie/:id');
    expect(reportError(new Error('Boom user@example.com'), { source: 'window', route: '/movie/603' })).toBeNull();
    expect(reportError(new Error('Boom user@example.com'), { source: 'window', force: true })).not.toBeNull();

    for (let i = 0; i < 25; i += 1) reportError(new Error(`Failure ${i}`), { source: 'app', force: true });
    const stored = readErrorReports();
    expect(stored).toHaveLength(20);
    expect(stored[stored.length - 1].message).toBe('Failure 24');
    expect(localStorage.getItem(ERROR_REPORT_STORAGE_KEY)).toContain('Failure 24');
  });

  it('clears stored reports', () => {
    reportError(new Error('Clear me'));
    expect(readErrorReports()).toHaveLength(1);
    clearErrorReports();
    expect(readErrorReports()).toEqual([]);
  });
});

describe('remote reporting', () => {
  it('does not send in local mode', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    reportError(new Error('Local only'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends sanitized reports in cloud mode and caps reports per session', () => {
    vi.stubEnv('VITE_TMDB_PROXY_URL', 'https://worker.test');
    configureErrorReporting({ remote: true });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    reportError(new Error('Remote boom for user@example.com password=secret'), { source: 'react', force: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://worker.test/client-errors');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.body).not.toContain('user@example.com');
    expect(init.body).not.toContain('secret');
    expect(init.body).toContain('[email]');

    for (let i = 0; i < 10; i += 1) reportError(new Error(`Remote ${i}`), { force: true });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});

describe('global error tracking', () => {
  it('reports window errors and unhandled rejections, but ignores AbortError', () => {
    const listeners = new Map<string, (event: unknown) => void>();
    vi.stubGlobal('window', {
      location: { pathname: '/discover' },
      addEventListener: vi.fn((type: string, listener: (event: unknown) => void) => { listeners.set(type, listener); }),
      removeEventListener: vi.fn(),
    });
    const cleanup = installErrorTracking();
    expect(listeners.has('error')).toBe(true);
    expect(listeners.has('unhandledrejection')).toBe(true);

    listeners.get('error')?.({ error: new Error('Window boom for user@example.com'), message: 'Window boom' });
    listeners.get('unhandledrejection')?.({ reason: new Error('Promise boom') });
    const abort = new Error('Aborted');
    abort.name = 'AbortError';
    listeners.get('unhandledrejection')?.({ reason: abort });

    const reports = readErrorReports();
    expect(reports).toHaveLength(2);
    expect(reports[0]).toMatchObject({ source: 'window', route: '/discover' });
    expect(reports[0].message).toContain('[email]');
    expect(reports[1]).toMatchObject({ source: 'promise', message: 'Promise boom' });
    cleanup();
  });
});
