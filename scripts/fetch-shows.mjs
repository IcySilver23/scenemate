// Builds src/data/shows.json from the free TVMaze API (no key needed).
// Run with: node scripts/fetch-shows.mjs
// Show metadata and images belong to TVMaze. SceneMate is not endorsed by TVMaze.
import { writeFile, mkdir } from 'node:fs/promises';
import { SHOW_CATALOG_SOURCE, writeShowShardsFromSource } from './write-show-shards.mjs';

// Well-loved titles that should always be searchable in the demo catalog.
const CURATED_TITLES = [
  'Breaking Bad', 'Better Call Saul', 'The Wire', 'The Sopranos', 'Succession', 'Severance',
  'The Bear', 'Ted Lasso', 'Fleabag', "Schitt's Creek", 'The Office', 'Parks and Recreation',
  'Brooklyn Nine-Nine', 'Community', 'Arrested Development', 'Modern Family', 'Friends',
  'How I Met Your Mother', 'Stranger Things', 'The Last of Us', 'Game of Thrones',
  'House of the Dragon', 'The Mandalorian', 'Andor', 'The Expanse', 'Battlestar Galactica',
  'Dark', 'Black Mirror', 'Chernobyl', 'True Detective', 'Mindhunter', 'Money Heist',
  'Squid Game', 'The Crown', 'Downton Abbey', 'Bridgerton', 'Outlander', 'Sherlock',
  'Doctor Who', 'Supernatural', 'The Walking Dead', 'The Haunting of Hill House', 'Midnight Mass',
  'Wednesday', 'Avatar: The Last Airbender', 'Arcane', 'Blue Eye Samurai', 'The Simpsons',
  'Rick and Morty', 'BoJack Horseman', 'Adventure Time', 'Gravity Falls', 'Bluey',
  'Attack on Titan', 'Death Note', 'Fullmetal Alchemist: Brotherhood', 'Naruto', 'One Piece',
  'Hunter x Hunter', 'Demon Slayer: Kimetsu no Yaiba', 'Jujutsu Kaisen', 'My Hero Academia',
  'Spy x Family', 'Chainsaw Man', "Frieren: Beyond Journey's End", 'Cowboy Bebop',
  'Neon Genesis Evangelion', 'Steins;Gate', 'Vinland Saga', 'Mob Psycho 100', 'Haikyu!!',
  'Your Lie in April', 'Violet Evergarden',
];

const REGION_PROVIDERS = {
  US: ['Netflix', 'Prime Video', 'Max', 'Disney+', 'Hulu', 'Apple TV+', 'Paramount+', 'Peacock'],
  GB: ['Netflix', 'Prime Video', 'Disney+', 'Max', 'Apple TV+', 'Paramount+', 'NOW'],
  CA: ['Netflix', 'Prime Video', 'Crave', 'Disney+', 'Apple TV+', 'Paramount+'],
  AU: ['Netflix', 'Prime Video', 'Disney+', 'Stan', 'Binge', 'Apple TV+'],
  DE: ['Netflix', 'Prime Video', 'Disney+', 'WOW', 'Apple TV+', 'Paramount+'],
  FR: ['Netflix', 'Prime Video', 'Disney+', 'Max', 'Canal+', 'Apple TV+'],
  IN: ['Netflix', 'Prime Video', 'JioHotstar', 'ZEE5', 'Apple TV+'],
  JP: ['Netflix', 'Prime Video', 'Disney+', 'U-NEXT', 'Apple TV+'],
  BR: ['Netflix', 'Prime Video', 'Max', 'Disney+', 'Globoplay', 'Apple TV+'],
};

const GENRE_MAP = {
  Action: 'Action', Adventure: 'Adventure', Anime: 'Animation', Animation: 'Animation',
  Children: 'Family', Comedy: 'Comedy', Crime: 'Crime', Drama: 'Drama', Espionage: 'Thriller',
  Family: 'Family', Fantasy: 'Fantasy', History: 'History', Horror: 'Horror', Legal: 'Drama',
  Medical: 'Drama', Music: 'Music', Mystery: 'Mystery', Romance: 'Romance',
  'Science-Fiction': 'Science Fiction', Sports: 'Documentary', Supernatural: 'Fantasy',
  Thriller: 'Thriller', War: 'War', Western: 'Western', Documentary: 'Documentary',
  Nature: 'Documentary', Travel: 'Documentary', Food: 'Documentary', Reality: 'Documentary',
  'Talk Show': 'Documentary',
};

const KEEP_TYPES = new Set(['Scripted', 'Animation', 'Documentary']);

const LANGUAGE_CODES = {
  English: 'en', Japanese: 'ja', Korean: 'ko', Spanish: 'es', French: 'fr', German: 'de',
  Italian: 'it', Chinese: 'zh', Mandarin: 'zh', Cantonese: 'zh', Hindi: 'hi', Portuguese: 'pt',
  Russian: 'ru', Swedish: 'sv', Danish: 'da', Norwegian: 'no', Dutch: 'nl', Polish: 'pl',
  Turkish: 'tr', Arabic: 'ar', Hebrew: 'he', Thai: 'th', Indonesian: 'id', Vietnamese: 'vi',
  Finnish: 'fi', Czech: 'cs', Hungarian: 'hu', Greek: 'el', Romanian: 'ro', Ukrainian: 'uk',
  Icelandic: 'is', Persian: 'fa', Tamil: 'ta', Telugu: 'te', Malayalam: 'ml', Kannada: 'kn',
};

// TVMaze allows about 20 requests per 10 seconds. Stay just under that.
const DELAY_MS = 560;
const MAX_BULK = 430;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stripHtml(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

function mapGenres(genres) {
  const out = [];
  for (const raw of genres || []) {
    const mapped = GENRE_MAP[raw];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  if (!out.length) out.push('Drama');
  return out;
}

function pickProviders(index) {
  const providers = {};
  for (const [region, pool] of Object.entries(REGION_PROVIDERS)) {
    const picked = [];
    for (let offset = 0; offset < Math.min(3, pool.length); offset += 1) {
      const name = pool[(index * 2 + offset) % pool.length];
      if (!picked.includes(name)) picked.push(name);
    }
    providers[region] = picked.map((name) => ({ name }));
  }
  return providers;
}

function mapShow(data, index, cast) {
  const premiered = data.premiered || '';
  const rawGenres = Array.isArray(data.genres) ? data.genres : [];
  const genres = mapGenres(rawGenres);
  const isAnime = rawGenres.includes('Anime') || (data.language === 'Japanese' && genres.includes('Animation'));
  const keywords = [...new Set([
    ...rawGenres.map((g) => g.toLowerCase()),
    ...(isAnime ? ['anime', 'manga'] : []),
    ...(data.type ? [String(data.type).toLowerCase()] : []),
  ])].slice(0, 12);
  const runtime = data.averageRuntime || data.runtime || 45;
  const rating = typeof data.rating?.average === 'number' ? data.rating.average : 7.5;
  const weight = typeof data.weight === 'number' ? data.weight : 50;
  return {
    id: `tvmaze-${data.id}`,
    kind: 'show',
    title: data.name,
    originalTitle: data.name,
    year: premiered ? Number(premiered.slice(0, 4)) : new Date().getFullYear(),
    releaseDate: premiered,
    runtime,
    genres,
    keywords,
    overview: stripHtml(data.summary) || 'No synopsis is available yet.',
    tagline: data.network?.name || data.webChannel?.name || '',
    voteAverage: Math.round(rating * 10) / 10,
    voteCount: Math.max(500, Math.round(weight * 120)),
    popularity: weight,
    posterPath: data.image?.medium || data.image?.original || '',
    backdropPath: data.image?.original || '',
    originalLanguage: LANGUAGE_CODES[data.language] || 'en',
    spokenLanguages: data.language ? [data.language] : [],
    cast,
    network: data.network?.name || data.webChannel?.name || '',
    showStatus: data.status || '',
    contentRating: null,
    providers: pickProviders(index),
    source: 'tvmaze',
  };
}

async function fetchJson(url) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'SceneMateCatalog/1.0' } });
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after'));
      await sleep(Math.max(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0, 3000 + attempt * 2000));
      continue;
    }
    if (res.status === 404) return null;
    if (res.status >= 500) { await sleep(1500 + attempt * 1000); continue; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  throw new Error('Rate limited');
}

async function fetchCurated(title) {
  const url = `https://api.tvmaze.com/singlesearch/shows?embed=cast&q=${encodeURIComponent(title)}`;
  try {
    const data = await fetchJson(url);
    if (!data) return null;
    const cast = (data._embedded?.cast || []).slice(0, 8).map((entry) => entry.person?.name).filter(Boolean);
    return { data, cast };
  } catch {
    return null;
  }
}

function bulkScore(show) {
  const rating = show.rating?.average || 0;
  const weight = show.weight || 0;
  const anime = (show.genres || []).includes('Anime') || (show.language === 'Japanese' && (show.genres || []).includes('Animation'));
  return rating * 10 + weight * 0.45 + (anime ? 4 : 0);
}

function eligibleBulk(show) {
  if (!show.image || !show.premiered) return false;
  if (!KEEP_TYPES.has(show.type)) return false;
  const year = Number(show.premiered.slice(0, 4));
  if (!Number.isFinite(year) || year < 1985) return false;
  const rating = show.rating?.average || 0;
  const weight = show.weight || 0;
  if (rating < 7.2 || weight < 70) return false;
  if ((show.genres || []).length === 0) return false;
  return true;
}

// TVMaze allows about 20 requests per 10 seconds. This rolling limiter stays just under it.
function createLimiter(maxPerWindow = 18, windowMs = 10_000) {
  const starts = [];
  return async function limit() {
    for (;;) {
      const now = Date.now();
      while (starts.length && now - starts[0] >= windowMs) starts.shift();
      if (starts.length < maxPerWindow) { starts.push(now); return; }
      await sleep(Math.max(50, windowMs - (now - starts[0]) + 25));
    }
  };
}

async function main() {
  const byId = new Map();
  const missing = [];
  const limit = createLimiter(12, 10_000);

  // 1. Curated well-known titles, with cast.
  const curated = await Promise.all(CURATED_TITLES.map(async (title) => {
    await limit();
    return { title, found: await fetchCurated(title) };
  }));
  let index = 0;
  for (const { title, found } of curated) {
    if (found) {
      byId.set(found.data.id, mapShow(found.data, index, found.cast));
      index += 1;
    } else {
      missing.push(title);
    }
  }
  console.log(`Curated: ${byId.size} shows`);

  // 2. Scan every TVMaze list page in parallel under the rate limit: full compact index + detailed bulk pool.
  const pages = new Map();
  let nextPage = 0;
  let lastPage = Infinity;
  let completed = 0;
  async function pageWorker() {
    while (nextPage < lastPage) {
      const p = nextPage;
      nextPage += 1;
      let failures = 0;
      for (;;) {
        await limit();
        let rows;
        try {
          rows = await fetchJson(`https://api.tvmaze.com/shows?page=${p}`);
        } catch {
          failures += 1;
          if (failures > 5) break;
          await sleep(2000 * failures);
          continue;
        }
        completed += 1;
        if (rows === null) {
          // Pages run out after the last page (about 386 today).
          if (p >= 300) lastPage = Math.min(lastPage, p);
          break;
        }
        if (!Array.isArray(rows) || !rows.length) break;
        pages.set(p, rows);
        break;
      }
    }
  }
  await Promise.all(Array.from({ length: 16 }, () => pageWorker()));
  const orderedPages = [...pages.entries()].sort((a, b) => a[0] - b[0]);
  const bulk = [];
  const allRows = new Map();
  for (const [, rows] of orderedPages) {
    for (const row of rows) {
      if (row?.id && row?.name) allRows.set(row.id, row);
      if (eligibleBulk(row)) bulk.push(row);
    }
  }
  console.log(`Full index: ${allRows.size} shows from ${orderedPages.length} pages (${completed} requested)`);

  const extra = bulk
    .filter((row) => !byId.has(row.id))
    .sort((a, b) => bulkScore(b) - bulkScore(a))
    .slice(0, MAX_BULK);

  for (const data of extra) {
    const show = mapShow(data, index, []);
    byId.set(data.id, show);
    index += 1;
  }

  const shows = [...byId.values()];
  const payload = {
    generatedAt: new Date().toISOString(),
    attribution: 'Show metadata and images from TVMaze.',
    shows,
  };
  await mkdir('src/data', { recursive: true });
  await writeFile('src/data/shows.json', `${JSON.stringify(payload)}\n`);
  console.log(`Wrote ${shows.length} shows to src/data/shows.json (${extra.length} bulk, ${missing.length} curated missing)`);
  if (missing.length) console.log(`Missing curated: ${missing.join(', ')}`);

  // 3. Full compact catalog split into small browse and search shards under public/tvmaze/.
  const IMAGE_PREFIX = 'https://static.tvmaze.com/uploads/images/medium_portrait/';
  const compact = [...allRows.values()]
    .sort((a, b) => bulkScore(b) - bulkScore(a) || a.id - b.id)
    .map((row) => {
      const image = row.image?.medium || row.image?.original || '';
      return [
        row.id,
        row.name,
        row.premiered ? Number(row.premiered.slice(0, 4)) || 0 : 0,
        row.averageRuntime || row.runtime || 0,
        (row.genres || []).join('|'),
        row.language || '',
        typeof row.rating?.average === 'number' ? row.rating.average : 0,
        typeof row.weight === 'number' ? row.weight : 0,
        image.startsWith(IMAGE_PREFIX) ? image.slice(IMAGE_PREFIX.length) : image,
      ];
    });
  await writeFile(SHOW_CATALOG_SOURCE, JSON.stringify(compact));
  console.log(`Wrote ${compact.length} shows to src/data/tvmaze-catalog.json`);
  await writeShowShardsFromSource('public/tvmaze', true);
}

await main();
