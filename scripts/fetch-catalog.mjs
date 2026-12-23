// Builds src/data/catalog.json from a public TMDB/IMDb metadata mirror on Hugging Face.
// Run with: node scripts/fetch-catalog.mjs
// Metadata and artwork belong to TMDB. SceneMate is not endorsed by TMDB.
import { writeFile, mkdir } from 'node:fs/promises';

const ENDPOINT = 'https://datasets-server.huggingface.co/filter';
const DATASET = 'HenryWaltson/TMDB-IMDB-Movies-Dataset';
const MAX_MOVIES = 450;

// Well-loved titles that should always be searchable in the demo catalog.
const CURATED_TITLES = [
  'Arrival', 'La La Land', 'Get Out', 'The Grand Budapest Hotel', 'Knives Out', 'Pride & Prejudice',
  'Before Sunrise', 'Before Sunset', 'Se7en', 'Memento', 'The Prestige', 'Moonlight', 'Past Lives',
  'Portrait of a Lady on Fire', 'Anatomy of a Fall', 'The Truman Show', 'Good Will Hunting', 'Little Women',
  'Marriage Story', 'Her', 'Hereditary', 'Midsommar', 'Zodiac', 'Gone Girl', 'The Notebook', 'Paddington 2',
  'The Mitchells vs. the Machines', 'Wolfwalkers', 'The Worst Person in the World', 'Little Miss Sunshine',
  'Lost in Translation', 'The Silence of the Lambs', 'No Country for Old Men', 'There Will Be Blood',
  'The Social Network', 'The Departed', 'Inglourious Basterds', 'Once Upon a Time… in Hollywood',
  '12 Angry Men', 'Rear Window', 'Vertigo', 'Casablanca', 'When Harry Met Sally...', 'Notting Hill',
  'Call Me by Your Name', 'Pan\'s Labyrinth', 'Coraline', 'Soul', 'Encanto', 'The Batman', 'Poor Things',
  'The Holdovers', 'The Sixth Sense', 'The Usual Suspects', 'Ex Machina', 'Tenet', 'Dunkirk',
  'How to Train Your Dragon', 'Kung Fu Panda', 'Weathering with You', 'Suzume', 'Jujutsu Kaisen 0',
];

const REGIONS = {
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

const QUERIES = [
  { where: '"vote_count">2000 AND "numVotes">25000 AND "runtime">55', order: '"popularity" DESC', limit: 140 },
  { where: '"averageRating">7.7 AND "numVotes">80000 AND "runtime">55', order: '"popularity" DESC', limit: 120 },
  { where: '"original_language"!=\'en\' AND "averageRating">7.0 AND "numVotes">18000 AND "runtime">55', order: '"popularity" DESC', limit: 70 },
  { where: '"release_date"<\'1995-01-01\' AND "averageRating">7.4 AND "numVotes">60000 AND "runtime">55', order: '"popularity" DESC', limit: 55 },
  { where: '"release_date">\'2017-01-01\' AND "averageRating">7.0 AND "numVotes">14000 AND "runtime">55', order: '"popularity" DESC', limit: 60 },
];

const LANGUAGE_NAMES = {
  en: 'English', ko: 'Korean', ja: 'Japanese', fr: 'French', es: 'Spanish', it: 'Italian',
  de: 'German', hi: 'Hindi', zh: 'Chinese', cn: 'Chinese', ru: 'Russian', pt: 'Portuguese',
  sv: 'Swedish', da: 'Danish', no: 'Norwegian', nb: 'Norwegian', nl: 'Dutch', pl: 'Polish',
  fa: 'Persian', th: 'Thai', tr: 'Turkish', ar: 'Arabic', he: 'Hebrew', te: 'Telugu', ta: 'Tamil',
  ml: 'Malayalam', kn: 'Kannada', is: 'Icelandic', fi: 'Finnish', cs: 'Czech', hu: 'Hungarian',
  ro: 'Romanian', el: 'Greek', uk: 'Ukrainian', id: 'Indonesian', vi: 'Vietnamese',
};

async function fetchCurated(title) {
  const where = `"title"='${title.replace(/'/g, "''")}'`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const params = new URLSearchParams({
      dataset: DATASET, config: 'default', split: 'train', where, orderby: '"vote_count" DESC', limit: '3', offset: '0',
    });
    const res = await fetch(`${ENDPOINT}?${params}`);
    if (res.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
      continue;
    }
    if (!res.ok) return [];
    const json = await res.json();
    return (json.rows || []).map((r) => r.row);
  }
  return [];
}

async function fetchQuery(q) {
  const params = new URLSearchParams({
    dataset: DATASET, config: 'default', split: 'train',
    where: q.where, orderby: q.order, limit: String(q.limit), offset: '0',
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${ENDPOINT}?${params}`);
    if (res.status === 503 || res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`Dataset query failed (${res.status}): ${await res.text()}`);
    const json = await res.json();
    return (json.rows || []).map((r) => r.row);
  }
  throw new Error(`Dataset query failed after retries: ${q.where}`);
}

// Recent releases can have low or zero TMDB votes in the mirror but plenty of IMDb votes.
function effectiveVotes(row) {
  return Math.max(Number(row.vote_count) || 0, Number(row.numVotes) || 0);
}

function hasReliableVotes(row) {
  const rating = Number(row.vote_average) > 0 ? Number(row.vote_average) : Number(row.averageRating) || 0;
  return effectiveVotes(row) > 200 && rating > 0;
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function splitList(value) {
  return String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function providersFor(movie, region) {
  const available = REGIONS[region];
  const g = movie.genres.join(' ');
  const pools = [];
  if (/Animation|Family/.test(g)) pools.push(['Disney+', 'Netflix', 'Prime Video', 'Apple TV+']);
  if (/Horror/.test(g)) pools.push(['Max', 'Netflix', 'Prime Video', 'Paramount+', 'Hulu']);
  if (/Science Fiction|Action|Adventure|Fantasy/.test(g)) pools.push(['Max', 'Netflix', 'Prime Video', 'Apple TV+', 'Paramount+']);
  if (/Romance|Drama|History|Music/.test(g)) pools.push(['Netflix', 'Max', 'Prime Video', 'Hulu', 'Apple TV+']);
  if (/Comedy/.test(g)) pools.push(['Netflix', 'Prime Video', 'Hulu', 'Max', 'Peacock']);
  pools.push(['Netflix', 'Prime Video', 'Max', 'Apple TV+']);
  const result = [];
  for (let i = 0; i < 3; i++) {
    const pool = pools[i % pools.length];
    const options = pool.filter((p) => available.includes(p));
    if (!options.length) continue;
    const pick = options[hash(`${movie.id}:${region}:${i}`) % options.length];
    if (!result.includes(pick)) result.push(pick);
  }
  return result.slice(0, 3).map((name) => ({ name }));
}

function normalize(raw) {
  const genres = splitList(raw.genres).filter((g) => g && g !== 'TV Movie');
  const date = raw.release_date || '';
  const year = date ? Number(date.slice(0, 4)) : NaN;
  if (!raw.id || !raw.title || !raw.poster_path || !raw.backdrop_path || !raw.overview || raw.overview.length < 40) return null;
  if (!year || year < 1920 || year > 2027) return null;
  if (!genres.length) return null;
  if (!raw.runtime || raw.runtime < 55 || raw.runtime > 260) return null;
  if (raw.adult) return null;
  const lang = raw.original_language || 'en';
  const voteCount = Number(raw.vote_count) > 0 ? Number(raw.vote_count) : Number(raw.numVotes) || 0;
  const voteAverage = Number(raw.vote_average) > 0 ? Number(raw.vote_average) : Number(raw.averageRating) || 0;
  const movie = {
    id: `tmdb-${raw.id}`,
    tmdbId: raw.id,
    title: raw.title,
    originalTitle: raw.original_title || raw.title,
    year,
    releaseDate: date,
    runtime: raw.runtime,
    genres,
    keywords: splitList(raw.keywords).slice(0, 28),
    overview: raw.overview,
    tagline: raw.tagline || '',
    voteAverage: Math.round(voteAverage * 10) / 10,
    voteCount,
    audienceScore: raw.averageRating || null,
    popularity: Math.round((raw.popularity || 0) * 10) / 10,
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    originalLanguage: lang,
    spokenLanguages: splitList(raw.spoken_languages).map((name) => name.toLowerCase()).slice(0, 4),
    director: splitList(raw.directors)[0] || '',
    directors: splitList(raw.directors).slice(0, 3),
    cast: splitList(raw.cast).slice(0, 8),
    writers: splitList(raw.writers).slice(0, 4),
    contentRating: raw.adult ? 'R' : null,
    trailerKey: '',
    providers: Object.fromEntries(Object.keys(REGIONS).map((r) => [r, providersFor({ id: raw.id, genres }, r)])),
    source: 'seed',
  };
  return movie;
}

const rawById = new Map();
for (const q of QUERIES) {
  const rows = await fetchQuery(q);
  console.log(`Query returned ${rows.length}: ${q.where}`);
  for (const row of rows) if (!rawById.has(row.id)) rawById.set(row.id, row);
}

for (const title of CURATED_TITLES) {
  if ([...rawById.values()].some((row) => row.title === title && hasReliableVotes(row))) continue;
  const rows = await fetchCurated(title);
  const best = rows
    .filter((row) => row.title === title && hasReliableVotes(row))
    .sort((a, b) => effectiveVotes(b) - effectiveVotes(a))[0];
  if (best) rawById.set(best.id, best);
  else console.warn(`Curated title not found: ${title}`);
  await new Promise((resolve) => setTimeout(resolve, 120));
}

let movies = [...rawById.values()].map(normalize).filter(Boolean);
const seenTitles = new Set();
movies = movies.filter((m) => {
  const key = `${m.title.toLowerCase()}|${m.year}`;
  if (seenTitles.has(key)) return false;
  seenTitles.add(key);
  return true;
});

// Rank: popularity + acclaim + a small bonus for non-English and pre-1995 films for a wider catalog.
movies.sort((a, b) => {
  const score = (m) => Math.log10(m.popularity + 1) * 2 + m.voteAverage / 3 + (m.originalLanguage !== 'en' ? 0.8 : 0) + (m.year < 1995 ? 0.5 : 0);
  return score(b) - score(a);
});
movies = movies.slice(0, MAX_MOVIES).sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));

await mkdir('src/data', { recursive: true });
await writeFile('src/data/catalog.json', JSON.stringify({ generatedAt: new Date().toISOString(), attribution: 'Movie metadata and images from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.', movies }, null, 1));
console.log(`Wrote ${movies.length} real movies to src/data/catalog.json`);
const counts = {};
for (const m of movies) counts[m.genres[0]] = (counts[m.genres[0]] || 0) + 1;
console.log('Primary genres:', counts);
console.log('Years:', Math.min(...movies.map((m) => m.year)), '-', Math.max(...movies.map((m) => m.year)));
