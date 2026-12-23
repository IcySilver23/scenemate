// SceneMate TMDB proxy for Cloudflare Workers (Free plan).
// Deploy from this folder with: npx wrangler deploy
// Set the secret with: npx wrangler secret put TMDB_READ_ACCESS_TOKEN
// Optional var ALLOWED_ORIGIN in wrangler.toml limits which site may call the Worker.

const TMDB_BASE = 'https://api.themoviedb.org/3';
const ALLOWED_TMDB = [
  /^configuration$/,
  /^genre\/movie\/list$/,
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
];
const CACHE_SECONDS = 60 * 60 * 6;
const CACHE_TTL_RULES = [
  // Stable reference data changes rarely; keep it at the edge longer.
  [/^(configuration|genre\/movie\/list|watch\/providers\/movie)$/, 60 * 60 * 24],
  // Film, collection and person details change slowly. Watch providers, lists, discover and search use 6 hours.
  [/^(movie\/\d+|collection\/\d+|person\/\d+(\/(movie_credits|combined_credits|external_ids))?)$/, 60 * 60 * 12],
];

export function isAllowedTmdbPath(path) {
  return ALLOWED_TMDB.some((rule) => rule.test(path));
}

export function cacheSecondsForPath(path) {
  for (const [rule, seconds] of CACHE_TTL_RULES) if (rule.test(path)) return seconds;
  return CACHE_SECONDS;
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
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type',
    Vary: 'Origin',
  };
}

function json(body, status, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, cors);

    const incoming = new URL(request.url);
    const path = incoming.pathname.replace(/^\/+/, '');
    if (!isAllowedTmdbPath(path)) {
      return json({ error: 'Unsupported TMDB path' }, 400, cors);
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
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      Object.entries(cors).forEach(([key, value]) => headers.set(key, value));
      return new Response(cached.body, { status: cached.status, headers });
    }

    try {
      const upstream = await fetch(target, {
        headers: {
          Authorization: `Bearer ${env.TMDB_READ_ACCESS_TOKEN}`,
          Accept: 'application/json',
        },
      });
      const body = await upstream.text();
      const headers = new Headers({
        'Content-Type': 'application/json',
        'Cache-Control': upstream.ok ? `public, max-age=${cacheSecondsForPath(path)}` : 'no-store',
        ...cors,
      });
      const response = new Response(body, { status: upstream.status, headers });
      if (upstream.ok) ctx.waitUntil(cache.put(cacheKey, response.clone()));
      return response;
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'TMDB request failed' }, 502, cors);
    }
  },
};
