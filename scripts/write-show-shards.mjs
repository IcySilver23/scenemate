// Writes the compact TVMaze show catalog as small on-demand files under public/tvmaze/:
//  - browse/all-NNN.json and browse/<genre>-NNN.json: 300-row chunks, sorted by score
//  - search/<prefix>.json: rows grouped by the first two letters of the title (same row shape)
//  - words/<prefix>.json: rows grouped by the first two letters of each non-stop title word;
//    large prefixes are split into three-letter shards so common word searches fetch a small file
//  - manifest.json: browse counts, chunk size, search keys and word split metadata
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHOW_CATALOG_SOURCE = fileURLToPath(new URL('../src/data/tvmaze-catalog.json', import.meta.url));
const CHUNK_SIZE = 300;
const WORD_PREFIX_SIZE = 2;
const WORD_SPLIT_THRESHOLD = 80_000;
const WORD_STOP_WORDS = new Set((
  'the a an of and or to in on at for with from by is are my your me i it its as but not no be do does ' +
  'up out off we us he she they them his her their you all this that these those who what when where why ' +
  'how can will just so if then than too very into over under about after before between through during ' +
  'without within against among again once here there both each few more most other some such only own ' +
  'same until while because been being have has had was were did done would could should may might must shall am'
).split(' '));

const BROWSE_GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Documentary', 'Drama',
  'Fantasy', 'Horror', 'Mystery', 'Romance', 'Science Fiction', 'Thriller',
];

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

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function searchShardKey(title) {
  const compact = normalize(title).replace(/[^a-z0-9]/g, '');
  if (compact.length >= 2) return compact.slice(0, 2);
  if (compact.length === 1) return `${compact}_`;
  return 'other';
}

function titleWords(title) {
  return normalize(title)
    .replace(/['\u2019]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 2 && !WORD_STOP_WORDS.has(word));
}

function wordPrefix(word, length) {
  return (word + '__').slice(0, length);
}

function rowGenres(row) {
  const out = [];
  for (const raw of row[4] ? String(row[4]).split('|') : []) {
    const mapped = GENRE_MAP[raw];
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  return out.length ? out : ['Drama'];
}

function slugify(value) {
  return normalize(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function padded(index) {
  return String(index).padStart(3, '0');
}

async function writeChunks(dir, prefix, rows) {
  let chunk = 0;
  for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
    const slice = rows.slice(start, start + CHUNK_SIZE);
    await writeFile(join(dir, `${prefix}-${padded(chunk)}.json`), JSON.stringify(slice));
    chunk += 1;
  }
}

export async function writeShowShardsFromSource(outRoot = 'public/tvmaze', force = false) {
  const source = await stat(SHOW_CATALOG_SOURCE);
  const sourceVersion = `${source.size}:${Math.trunc(source.mtimeMs)}`;
  if (!force) {
    try {
      const existing = JSON.parse(await readFile(join(outRoot, 'manifest.json'), 'utf8'));
      if (existing.sourceVersion === sourceVersion) return existing;
    } catch {
      // Generate the shards when no matching manifest exists yet.
    }
  }
  const rows = JSON.parse(await readFile(SHOW_CATALOG_SOURCE, 'utf8'));
  if (!Array.isArray(rows) || !rows.length) throw new Error('Show catalog source is empty.');
  return writeShowShards(rows, outRoot, sourceVersion);
}

async function writeShowShards(rows, outRoot, sourceVersion) {
  const browseDir = join(outRoot, 'browse');
  const searchDir = join(outRoot, 'search');
  const wordsDir = join(outRoot, 'words');
  await rm(outRoot, { recursive: true, force: true });
  await mkdir(browseDir, { recursive: true });
  await mkdir(searchDir, { recursive: true });
  await mkdir(wordsDir, { recursive: true });

  // Browse chunks: "all" plus the genres shown as Discover chips.
  await writeChunks(browseDir, 'all', rows);
  const genreCounts = {};
  for (const genre of BROWSE_GENRES) {
    const matched = rows.filter((row) => rowGenres(row).includes(genre));
    genreCounts[genre] = matched.length;
    if (matched.length) await writeChunks(browseDir, slugify(genre), matched);
  }
  const allChunks = Math.ceil(rows.length / CHUNK_SIZE);

  // Search shards: one small file per title prefix.
  const shards = new Map();
  for (const row of rows) {
    const key = searchShardKey(row[1]);
    const list = shards.get(key);
    if (list) list.push(row);
    else shards.set(key, [row]);
  }
  const keys = [...shards.keys()].sort();
  for (const key of keys) {
    await writeFile(join(searchDir, `${key}.json`), JSON.stringify(shards.get(key)));
  }

  // Word shards: any non-stop title word matches, not only titles that start with the query.
  const wordShards = new Map();
  for (const row of rows) {
    const prefixes = new Set(titleWords(row[1]).map((word) => wordPrefix(word, WORD_PREFIX_SIZE)));
    if (!prefixes.size) prefixes.add('other');
    for (const prefix of prefixes) {
      const list = wordShards.get(prefix);
      if (list) list.push(row);
      else wordShards.set(prefix, [row]);
    }
  }
  const wordSplit = {};
  let wordFiles = 0;
  for (const [prefix, list] of wordShards) {
    const serialized = JSON.stringify(list);
    if (prefix !== 'other' && serialized.length > WORD_SPLIT_THRESHOLD) {
      const subShards = new Map();
      for (const row of list) {
        const subPrefixes = new Set(
          titleWords(row[1])
            .filter((word) => word.startsWith(prefix))
            .map((word) => wordPrefix(word, WORD_PREFIX_SIZE + 1)),
        );
        for (const subPrefix of subPrefixes) {
          const subList = subShards.get(subPrefix);
          if (subList) subList.push(row);
          else subShards.set(subPrefix, [row]);
        }
      }
      wordSplit[prefix] = [...subShards.keys()].sort();
      for (const [subPrefix, subRows] of subShards) {
        await writeFile(join(wordsDir, `${subPrefix}.json`), JSON.stringify(subRows));
        wordFiles += 1;
      }
    } else {
      await writeFile(join(wordsDir, `${prefix}.json`), serialized);
      wordFiles += 1;
    }
  }

  const manifest = {
    sourceVersion,
    chunkSize: CHUNK_SIZE,
    browse: { all: rows.length, allChunks, genres: genreCounts },
    search: { keys },
    words: { split: wordSplit },
  };
  await writeFile(join(outRoot, 'manifest.json'), JSON.stringify(manifest));
  console.log(`Wrote show shards: ${allChunks} all-browse chunks, ${BROWSE_GENRES.length} genre sets, ${keys.length} search shards, ${wordFiles} word shards (${rows.length} shows)`);
  return manifest;
}
