import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import proxy, {
  cacheSecondsForPath,
  createRateLimiter,
  isAllowedTmdbPath,
  parseLimit,
  resetRateLimitsForTests,
  sanitizeErrorReport,
} from './tmdb-proxy.js';

describe('TMDB proxy allowlist', () => {
  it('allows the new collection, person, similar/recommended and external-ID routes', () => {
    const paths = [
      'collection/603',
      'person/6384',
      'person/6384/movie_credits',
      'person/6384/combined_credits',
      'person/6384/external_ids',
      'movie/603/similar',
      'movie/603/recommendations',
      'movie/603/external_ids',
      'find/tt0133093',
    ];
    for (const path of paths) expect(isAllowedTmdbPath(path)).toBe(true);
  });

  it('still allows existing routes and rejects unrelated or malformed paths', () => {
    for (const path of ['configuration', 'movie/603', 'movie/603/watch/providers', 'search/movie']) {
      expect(isAllowedTmdbPath(path)).toBe(true);
    }
    for (const path of ['movie/603/credits', 'person/6384/tv_credits', 'collection/abc', 'find/', 'movie/603/images', 'account']) {
      expect(isAllowedTmdbPath(path)).toBe(false);
    }
  });

  it('uses shorter Worker cache limits for fresh lists, search and watch providers', () => {
    for (const path of ['configuration', 'genre/movie/list', 'watch/providers/movie']) {
      expect(cacheSecondsForPath(path)).toBe(60 * 60 * 24);
    }
    for (const path of ['movie/603', 'collection/2344', 'person/6384', 'person/6384/movie_credits']) {
      expect(cacheSecondsForPath(path)).toBe(60 * 60 * 12);
    }
    for (const path of ['movie/603/watch/providers', 'movie/603/similar', 'trending/movie/week', 'discover/movie', 'search/movie', 'find/tt0133093']) {
      expect(cacheSecondsForPath(path)).toBe(60 * 60 * 6);
    }
  });
});

describe('rate limiter', () => {
  it('allows requests up to the limit, then blocks with a retry delay and resets', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.check('ip-a', 0)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.check('ip-a', 100)).toMatchObject({ allowed: true, remaining: 0 });
    expect(limiter.check('ip-a', 200)).toMatchObject({ allowed: false, remaining: 0, retryAfter: 1 });
    expect(limiter.check('ip-b', 200)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.check('ip-a', 1000)).toMatchObject({ allowed: true, remaining: 1 });
  });

  it('evicts old keys when the key cap is reached', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    limiter.check('a', 0);
    limiter.check('b', 0);
    limiter.check('c', 10);
    expect(limiter.size()).toBe(2);
    expect(limiter.check('a', 20)).toMatchObject({ allowed: true });
  });

  it('parses configured limits with safe bounds and fallbacks', () => {
    expect(parseLimit('15', 60)).toBe(15);
    expect(parseLimit('0', 60)).toBe(60);
    expect(parseLimit('abc', 60)).toBe(60);
    expect(parseLimit('9999', 60, 600)).toBe(600);
  });
});

describe('error report sanitizing', () => {
  it('keeps safe fields and redacts personal data and secrets', () => {
    const report = sanitizeErrorReport({
      at: '2026-12-23T00:00:00.000Z',
      source: 'window',
      name: 'Error',
      message: 'Failed for user@example.com with Bearer abc123 and token=topsecret',
      route: '/movie/603',
      stack: 'Error: failed at https://example.test/app.js:1:2 password=hunter2',
      context: { path: 'movie/603', status: 503, evil: { nested: true } },
      extra: 'dropped',
    });
    expect(report.message).not.toContain('user@example.com');
    expect(report.message).not.toContain('abc123');
    expect(report.message).not.toContain('topsecret');
    expect(report.message).toContain('[email]');
    expect(report.message).toContain('[redacted]');
    expect(report.stack).not.toContain('hunter2');
    expect(report.context).toEqual({ path: 'movie/603', status: 503 });
    expect(report.extra).toBeUndefined();
  });

  it('rejects reports without a message', () => {
    expect(sanitizeErrorReport({ source: 'window' })).toBeNull();
    expect(sanitizeErrorReport(null)).toBeNull();
  });
});

describe('Worker fetch behavior', () => {
  const env = {
    TMDB_READ_ACCESS_TOKEN: 'test-token',
    ALLOWED_ORIGIN: 'https://icysilver23.github.io',
    RATE_LIMIT_PER_MINUTE: '10',
    ERROR_REPORT_LIMIT_PER_MINUTE: '10',
  };
  let cacheStore;
  let cacheMock;
  let waitUntilCalls;

  beforeEach(() => {
    resetRateLimitsForTests();
    cacheStore = new Map();
    cacheMock = {
      match: vi.fn(async (request) => cacheStore.get(request.url)?.clone() || undefined),
      put: vi.fn(async (request, response) => { cacheStore.set(request.url, response.clone()); }),
    };
    vi.stubGlobal('caches', { default: cacheMock });
    waitUntilCalls = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const ctx = { waitUntil: (promise) => { waitUntilCalls.push(promise); } };

  it('proxies allowed GET requests, adds CORS and caches the response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const request = new Request('https://worker.test/movie/603?language=en-US', {
      headers: { Origin: 'https://icysilver23.github.io', 'CF-Connecting-IP': '1.2.3.4' },
    });
    const response = await proxy.fetch(request, env, ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://icysilver23.github.io');
    expect(response.headers.get('Cache-Control')).toContain('max-age=43200');
    await Promise.all(waitUntilCalls);
    expect(cacheMock.put).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = await response.json();
    expect(body).toEqual({ results: [] });
  });

  it('returns a clear 429 with Retry-After when the proxy rate limit is reached', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const limitedEnv = { ...env, RATE_LIMIT_PER_MINUTE: '2' };
    let call = 0;
    const makeRequest = () => {
      call += 1;
      return new Request(`https://worker.test/movie/603?page=${call}`, { headers: { 'CF-Connecting-IP': '1.2.3.4' } });
    };
    expect((await proxy.fetch(makeRequest(), limitedEnv, ctx)).status).toBe(200);
    expect((await proxy.fetch(makeRequest(), limitedEnv, ctx)).status).toBe(200);
    const blocked = await proxy.fetch(makeRequest(), limitedEnv, ctx);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await blocked.json()).toEqual({ error: 'Too many requests. Please wait a moment and try again.' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns friendly 503 JSON when TMDB fails and no stale copy exists', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('upstream down', { status: 503 })));
    const request = new Request('https://worker.test/movie/603', { headers: { 'CF-Connecting-IP': '1.2.3.4' } });
    const response = await proxy.fetch(request, env, ctx);
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('30');
    const body = await response.json();
    expect(body.error).toBeTruthy();
    expect(body.error).not.toContain('upstream down');
  });

  it('returns a friendly timeout error when the upstream request hangs', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('fetch', vi.fn((url, options) => new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      })));
      const request = new Request('https://worker.test/movie/603', { headers: { 'CF-Connecting-IP': '1.2.3.4' } });
      const pending = proxy.fetch(request, env, ctx);
      await vi.advanceTimersByTimeAsync(9000);
      const response = await pending;
      expect(response.status).toBe(504);
      expect(response.headers.get('Retry-After')).toBe('30');
      expect((await response.json()).error).toMatch(/took too long/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('serves a stale cached copy when TMDB is down', async () => {
    const staleUrl = 'https://api.themoviedb.org/3/movie/603?__scenemate_stale=1';
    cacheStore.set(staleUrl, new Response(JSON.stringify({ id: 603, title: 'The Matrix' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
    }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('down', { status: 500 })));
    const request = new Request('https://worker.test/movie/603', {
      headers: { Origin: 'https://icysilver23.github.io', 'CF-Connecting-IP': '1.2.3.4' },
    });
    const response = await proxy.fetch(request, env, ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get('X-SceneMate-Stale')).toBe('1');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://icysilver23.github.io');
    expect(await response.json()).toEqual({ id: 603, title: 'The Matrix' });
  });

  it('rate-limits and logs sanitized client error reports', async () => {
    const makeRequest = (body) => new Request('https://worker.test/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '5.6.7.8' },
      body: JSON.stringify(body),
    });
    const limitedEnv = { ...env, ERROR_REPORT_LIMIT_PER_MINUTE: '1' };
    const response = await proxy.fetch(makeRequest({
      source: 'window',
      name: 'Error',
      message: 'Boom for user@example.com',
      route: '/movie/603',
      stack: 'Error: Boom password=secret',
    }), limitedEnv, ctx);
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ ok: true });
    expect(cacheMock.match).not.toHaveBeenCalled();
    const logged = console.error.mock.calls.map((call) => String(call[0])).join('\n');
    expect(logged).toContain('[client-error]');
    expect(logged).toContain('[email]');
    expect(logged).not.toContain('user@example.com');
    expect(logged).not.toContain('secret');

    const blocked = await proxy.fetch(makeRequest({ message: 'second' }), limitedEnv, ctx);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  it('rejects oversized or invalid error reports', async () => {
    const large = await proxy.fetch(new Request('https://worker.test/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' },
      body: JSON.stringify({ message: 'x'.repeat(5000) }),
    }), env, ctx);
    expect(large.status).toBe(413);
    const invalid = await proxy.fetch(new Request('https://worker.test/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.10' },
      body: 'not json',
    }), env, ctx);
    expect(invalid.status).toBe(400);
  });
});
