// Vercel serverless proxy for TMDB. Keeps TMDB_READ_ACCESS_TOKEN on the server.
// The browser calls /api/tmdb/<allowlisted path>?query=...
// The same allowlist exists in vite.config.ts for the local dev server.

const TMDB_BASE = 'https://api.themoviedb.org/3';

const ALLOWED = [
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

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const token = process.env.TMDB_READ_ACCESS_TOKEN;
  if (!token) {
    res.status(501).json({ error: 'TMDB is not configured on this deployment. Add TMDB_READ_ACCESS_TOKEN to enable live movie data.', demo: true });
    return;
  }

  const raw = req.query?.path;
  const parts = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((part) => String(part));
  const path = parts.join('/');
  if (!path || parts.some((part) => !part || part === '.' || part === '..') || !ALLOWED.some((rule) => rule.test(path))) {
    res.status(400).json({ error: 'Unsupported TMDB path' });
    return;
  }

  const target = new URL(`${TMDB_BASE}/${path}`);
  for (const [key, value] of Object.entries(req.query || {})) {
    if (key === 'path' || key === 'api_key') continue;
    if (Array.isArray(value)) value.forEach((v) => target.searchParams.append(key, String(v)));
    else if (value !== undefined) target.searchParams.set(key, String(value));
  }

  try {
    const upstream = await fetch(target, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    const text = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', upstream.ok ? 's-maxage=600, stale-while-revalidate=1800' : 'no-store');
    res.end(text);
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : 'TMDB request failed' });
  }
}
