// SceneMate TMDB proxy for Cloudflare Workers (Free plan).
// Deploy from this folder with: npx wrangler deploy
// Set the secret with: npx wrangler secret put TMDB_READ_ACCESS_TOKEN
// Optional vars in wrangler.toml: ALLOWED_ORIGIN, RATE_LIMIT_PER_MINUTE, ERROR_REPORT_LIMIT_PER_MINUTE.

const TMDB_BASE = 'https://api.themoviedb.org/3';
const ALLOWED_TMDB = [
  /^configuration$/,
  /^genre\/movie\/list$/,
  /^genre\/tv\/list$/,
  /^movie\/popular$/,
  /^movie\/top_rated$/,
  /^movie\/upcoming$/,
  /^movie\/now_playing$/,
  /^trending\/movie\/week$/,
  /^discover\/movie$/,
  /^search\/movie$/,
  /^find\/[^/]+$/,
  /^collection\/\d+$/,
  /^person\/\d+$/,
  /^person\/\d+\/(movie_credits|combined_credits|external_ids)$/,
  /^movie\/\d+$/,
  /^movie\/\d+\/(similar|recommendations|external_ids)$/,
  /^movie\/\d+\/watch\/providers$/,
  /^watch\/providers\/movie$/,
  /^tv\/popular$/,
  /^tv\/top_rated$/,
  /^tv\/on_the_air$/,
  /^trending\/tv\/week$/,
  /^discover\/tv$/,
  /^search\/tv$/,
  /^tv\/\d+$/,
  /^tv\/\d+\/watch\/providers$/,
  /^watch\/providers\/tv$/,
];
const CACHE_SECONDS = 60 * 60 * 6;
const STALE_SECONDS = 60 * 60 * 24 * 7;
const UPSTREAM_TIMEOUT_MS = 9000;
const MAX_ERROR_BODY_BYTES = 4096;
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 60;
export const DEFAULT_ERROR_REPORT_LIMIT_PER_MINUTE = 10;
const RATE_WINDOW_MS = 60_000;
const CACHE_TTL_RULES = [
  // Stable reference data changes rarely; keep it at the edge longer.
  [/^(configuration|genre\/(movie|tv)\/list|watch\/providers\/(movie|tv))$/, 60 * 60 * 24],
  // Film, show, collection and person details change slowly. Watch providers, lists, discover and search use 6 hours.
  [/^((movie|tv)\/\d+|collection\/\d+|person\/\d+(\/(movie_credits|combined_credits|external_ids))?)$/, 60 * 60 * 12],
];

export function isAllowedTmdbPath(path) {
  return ALLOWED_TMDB.some((rule) => rule.test(path));
}

export function cacheSecondsForPath(path) {
  for (const [rule, seconds] of CACHE_TTL_RULES) if (rule.test(path)) return seconds;
  return CACHE_SECONDS;
}

export function parseLimit(value, fallback, max = 600) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.min(max, Math.floor(number));
}

/**
 * Fixed-window per-key limiter. Memory is local to one Worker isolate, so it is a best-effort
 * burst guard; use Cloudflare rate-limiting rules as well if a hard global limit is required.
 */
export function createRateLimiter({ limit, windowMs = RATE_WINDOW_MS, maxKeys = 5000 }) {
  const buckets = new Map();
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeMaxKeys = Math.max(1, Math.floor(maxKeys));
  return {
    check(key, now = Date.now()) {
      const id = String(key || 'unknown');
      let bucket = buckets.get(id);
      if (bucket && bucket.resetAt <= now) {
        buckets.delete(id);
        bucket = undefined;
      }
      if (!bucket) {
        if (buckets.size >= safeMaxKeys) {
          for (const [bucketKey, entry] of buckets) if (entry.resetAt <= now) buckets.delete(bucketKey);
          if (buckets.size >= safeMaxKeys) {
            const oldest = buckets.keys().next().value;
            if (oldest !== undefined) buckets.delete(oldest);
          }
        }
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(id, bucket);
      }
      if (bucket.count >= safeLimit) {
        return {
          allowed: false,
          limit: safeLimit,
          remaining: 0,
          retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
          resetAt: bucket.resetAt,
        };
      }
      bucket.count += 1;
      return {
        allowed: true,
        limit: safeLimit,
        remaining: Math.max(0, safeLimit - bucket.count),
        retryAfter: 0,
        resetAt: bucket.resetAt,
      };
    },
    size: () => buckets.size,
    clear: () => buckets.clear(),
  };
}

const limiters = new Map();
function limiterFor(name, limit) {
  const key = `${name}:${limit}`;
  let limiter = limiters.get(key);
  if (!limiter) {
    limiter = createRateLimiter({ limit, windowMs: RATE_WINDOW_MS });
    limiters.set(key, limiter);
  }
  return limiter;
}

export function resetRateLimitsForTests() {
  limiters.clear();
}

function redact(text) {
  return String(text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/((?:password|passwd|pwd|token|secret|api[_-]?key|access_token|refresh_token|authorization|code)["']?\s*[=:]\s*)["']?[^\s&"',}]+["']?/gi, '$1[redacted]');
}

function sanitizeText(value, maxLength) {
  let text = redact(value ?? '').trim();
  if (!text) return '';
  if (text.length > maxLength) text = `${text.slice(0, Math.max(0, maxLength - 1))}…`;
  return text;
}

export function sanitizeErrorReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const message = sanitizeText(typeof input.message === 'string' ? input.message : '', 500);
  if (!message) return null;
  const report = {
    at: sanitizeText(input.at, 40) || new Date().toISOString(),
    source: sanitizeText(input.source, 32) || 'client',
    name: sanitizeText(input.name, 80) || 'Error',
    message,
    route: sanitizeText(input.route, 120) || '/',
  };
  if (input.stack !== undefined) {
    const stack = sanitizeText(input.stack, 1200);
    if (stack) report.stack = stack;
  }
  if (input.context && typeof input.context === 'object' && !Array.isArray(input.context)) {
    const context = {};
    for (const [key, value] of Object.entries(input.context).slice(0, 6)) {
      const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      if (!safeKey) continue;
      if (typeof value === 'boolean') context[safeKey] = value;
      else if (typeof value === 'number' && Number.isFinite(value)) context[safeKey] = value;
      else if (typeof value === 'string') {
        const text = sanitizeText(value, 160);
        if (text) context[safeKey] = text;
      }
    }
    if (Object.keys(context).length) report.context = context;
  }
  return report;
}

function corsHeaders(request, env) {
  const configured = String(env.ALLOWED_ORIGIN || '*')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const requestOrigin = request.headers.get('Origin') || '';
  const allowOrigin = configured.includes('*')
    ? '*'
    : configured.includes(requestOrigin.toLowerCase())
      ? requestOrigin
      : configured[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type',
    Vary: 'Origin',
  };
}

function json(body, status, cors, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors, ...extraHeaders },
  });
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP')
    || (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim()
    || 'unknown';
}

function staleCacheUrl(target) {
  const copy = new URL(target.toString());
  copy.searchParams.set('__scenemate_stale', '1');
  return copy.toString();
}

async function matchStale(cache, staleKey) {
  try {
    return await cache.match(staleKey);
  } catch {
    return null;
  }
}

function staleResponse(stale, cors) {
  const headers = new Headers(stale.headers);
  Object.entries(cors).forEach(([key, value]) => headers.set(key, value));
  headers.set('Cache-Control', 'no-store');
  headers.set('X-SceneMate-Stale', '1');
  return new Response(stale.body, { status: stale.status, headers });
}

function readableUpstreamError(body) {
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed?.error === 'string' && parsed.error.trim()) return parsed.error.trim().slice(0, 200);
    if (typeof parsed?.status_message === 'string' && parsed.status_message.trim()) return parsed.status_message.trim().slice(0, 200);
  } catch {
    // Not JSON.
  }
  return '';
}

async function handleClientError(request, env, cors) {
  const limit = parseLimit(env.ERROR_REPORT_LIMIT_PER_MINUTE, DEFAULT_ERROR_REPORT_LIMIT_PER_MINUTE, 120);
  const rate = limiterFor('errors', limit).check(clientIp(request));
  if (!rate.allowed) {
    return json({ error: 'Too many error reports. Try again later.' }, 429, cors, { 'Retry-After': String(rate.retryAfter) });
  }

  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_ERROR_BODY_BYTES) {
    return json({ error: 'Error report is too large.' }, 413, cors);
  }
  let raw = '';
  try {
    raw = await request.text();
  } catch {
    return json({ error: 'Could not read the error report.' }, 400, cors);
  }
  if (new TextEncoder().encode(raw).length > MAX_ERROR_BODY_BYTES) {
    return json({ error: 'Error report is too large.' }, 413, cors);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid error report.' }, 400, cors);
  }
  const report = sanitizeErrorReport(parsed);
  if (!report) return json({ error: 'Invalid error report.' }, 400, cors);
  console.error(`[client-error] ${JSON.stringify(report)}`);
  return json({ ok: true }, 202, cors);
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const incoming = new URL(request.url);
    const path = incoming.pathname.replace(/^\/+/, '');

    if (path === 'client-errors') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors, { Allow: 'POST' });
      return handleClientError(request, env, cors);
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, cors);

    if (!isAllowedTmdbPath(path)) {
      return json({ error: 'Unsupported TMDB path' }, 400, cors);
    }

    const limit = parseLimit(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE, 600);
    const rate = limiterFor('tmdb', limit).check(clientIp(request));
    if (!rate.allowed) {
      return json({ error: 'Too many requests. Please wait a moment and try again.' }, 429, cors, { 'Retry-After': String(rate.retryAfter) });
    }

    if (!env.TMDB_READ_ACCESS_TOKEN) {
      return json({ error: 'TMDB is not configured' }, 501, cors);
    }

    const target = new URL(`${TMDB_BASE}/${path}`);
    // Sort query parameters so the same request always maps to one edge cache entry.
    [...incoming.searchParams.entries()]
      .filter(([key]) => key !== 'api_key')
      .sort(([aKey, aValue], [bKey, bValue]) => aKey.localeCompare(bKey) || aValue.localeCompare(bValue))
      .forEach(([key, value]) => target.searchParams.append(key, value));

    // Cache upstream responses at the edge to stay well inside the free daily request limit.
    const cache = caches.default;
    const cacheKey = new Request(target.toString(), { method: 'GET' });
    const staleKey = new Request(staleCacheUrl(target), { method: 'GET' });
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      Object.entries(cors).forEach(([key, value]) => headers.set(key, value));
      return new Response(cached.body, { status: cached.status, headers });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    let upstream = null;
    let body = '';
    let networkError = null;
    try {
      upstream = await fetch(target.toString(), {
        headers: {
          Authorization: `Bearer ${env.TMDB_READ_ACCESS_TOKEN}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      body = await upstream.text();
    } catch (error) {
      networkError = error;
    } finally {
      clearTimeout(timer);
    }

    if (networkError || !upstream) {
      const timedOut = Boolean(networkError && (networkError.name === 'AbortError' || controller.signal.aborted));
      console.error(`[tmdb-proxy] ${timedOut ? 'timeout' : 'network error'} ${JSON.stringify({ path })}`);
      const stale = await matchStale(cache, staleKey);
      if (stale) {
        console.warn(`[tmdb-proxy] serving stale cache ${JSON.stringify({ path })}`);
        return staleResponse(stale, cors);
      }
      return json(
        { error: timedOut ? 'The movie service took too long to respond. Try again soon.' : 'The movie service is unavailable right now. Try again soon.' },
        timedOut ? 504 : 502,
        cors,
        { 'Retry-After': '30' },
      );
    }

    if (!upstream.ok) {
      const stale = upstream.status === 429 || upstream.status >= 500 ? await matchStale(cache, staleKey) : null;
      if (stale) {
        console.warn(`[tmdb-proxy] serving stale cache ${JSON.stringify({ path, status: upstream.status })}`);
        return staleResponse(stale, cors);
      }
      if (upstream.status === 429) {
        console.error(`[tmdb-proxy] upstream rate limit ${JSON.stringify({ path })}`);
        return json({ error: 'The movie service is busy right now. Try again in a minute.' }, 503, cors, { 'Retry-After': '60' });
      }
      if (upstream.status >= 500) {
        console.error(`[tmdb-proxy] upstream error ${JSON.stringify({ path, status: upstream.status })}`);
        const message = readableUpstreamError(body) || 'The movie service is temporarily unavailable. Try again soon.';
        return json({ error: message }, 503, cors, { 'Retry-After': '30' });
      }
      if (upstream.status === 401 || upstream.status === 403) {
        console.error(`[tmdb-proxy] upstream auth error ${JSON.stringify({ path, status: upstream.status })}`);
        return json({ error: 'The movie service is not configured correctly.' }, 502, cors);
      }
      return new Response(body, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
      });
    }

    const headers = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${cacheSecondsForPath(path)}`,
      ...cors,
    });
    const response = new Response(body, { status: upstream.status, headers });
    if (ctx && typeof ctx.waitUntil === 'function') {
      const staleHeaders = new Headers(headers);
      staleHeaders.set('Cache-Control', `public, max-age=${STALE_SECONDS}`);
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      ctx.waitUntil(cache.put(staleKey, new Response(body, { status: upstream.status, headers: staleHeaders })));
    }
    return response;
  },
};
