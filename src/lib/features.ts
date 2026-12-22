import type { Movie } from '../types';

export const EMBEDDING_DIM = 192;

export interface MovieFeatures {
  movieId: string;
  features: Record<string, number>;
  embedding: number[];
  primaryGenre: string;
  qualityPrior: number;
  signals: { scary: number; violence: number; dark: number; comfort: number; animation: number };
  isAnimation: boolean;
  isAnime: boolean;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'from', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'as', 'it', 'its', 'this', 'that', 'these',
  'those', 'he', 'she', 'they', 'them', 'his', 'her', 'their', 'you', 'your', 'we', 'our', 'i',
  'who', 'what', 'when', 'where', 'which', 'while', 'into', 'after', 'before', 'about', 'has',
  'have', 'had', 'do', 'does', 'did', 'not', 'no', 'so', 'if', 'than', 'then', 'there', 'up',
  'out', 'over', 'under', 'again', 'more', 'most', 'some', 'can', 'will', 'just', 'one', 'two',
]);

const THEME_PATTERNS: [string, RegExp][] = [
  ['theme:psychological', /psycholog|subconscious|unconscious|mind game|mental|insanit|manipulat|obsession|split personality|memory|identity|gaslight|paranoi|therapy|hallucinat|alter ego/i],
  ['theme:nonlinear', /nonlinear|non-linear|time loop|time travel|multiple timeline|parallel world|parallel universe|out of order|reverse chronology|anthology|interwoven|fractured|butterfly effect|alternate timeline|time jump|different timeline/i],
  ['theme:twist', /twist|surprise ending|deception|betrayal|double cross|unexpected|conspiracy|hidden truth|secret identity|plot\b/i],
  ['theme:ambiguous', /ambiguous|open ending|ambiguity|unreliable narrator|uncertain|riddle|interpret/i],
  ['theme:slowburn', /slow burn|slow-burn|slow cinema|meditative|contemplative|quiet|deliberate|patient|introspective|slice of life|minimalis/i],
  ['theme:relationships', /relationship|romance|romantic|love|marriage|married|couple|friendship|family|father|mother|parent|child|sibling|brother|sister|daughter|son|bond|kinship|widow|dating/i],
  ['theme:existential', /existential|meaning of life|mortality|identity crisis|purpose|consciousness|philosoph|what it means|aging|afterlife|human condition|free will|soul/i],
  ['theme:dark', /dark|noir|bleak|gritty|crime|murder|serial killer|revenge|corrupt|dystopi|violence|abuse|tragedy|drug|gangster|mafia|kidnap/i],
  ['theme:comfort', /feel-good|feel good|uplifting|heartwarming|heart-warming|wholesome|cozy|lighthearted|light-hearted|joy|cheer|holiday|christmas|summer camp|food|dance/i],
  ['theme:surreal', /surreal|dream|hallucinat|bizarre|absurd|magical realism|experimental|avant-garde|weird|myth|fable|allegory|metaphor/i],
  ['theme:worldbuilding', /world building|worldbuilding|dystopi|futuristic|future|space|alien|planet|fantasy world|magic|kingdom|mytholog|universe|interstellar|galaxy|cyberpunk|post-apocalyptic|superhero|multiverse|alternate reality|virtual reality/i],
  ['theme:character', /character study|character-driven|portrait|slice of life|biography|biopic|ensemble|protagonist|writer|actor|singer|musician|painter|politician|based on novel|based on true story/i],
  ['theme:emotional', /emotional|tearjerker|tear-jerker|poignant|heartfelt|moving|grief|loss|bittersweet|touching|cry|melanchol|tragic|reconcili|forgiveness|sacrifice|mother daughter|father son|father daughter|mother son/i],
  ['theme:funny', /comedy|funny|humor|humour|satire|parody|witty|screwball|farce|slapstick|stand-up|joke/i],
  ['theme:tense', /tense|tension|suspense|thriller|chase|cat and mouse|race against|hostage|heist|survival|escape|kidnap|conspiracy|investigation|detective|serial killer|countdown/i],
  ['theme:romantic', /romance|romantic|falling in love|first love|soulmate|rom-com|romantic comedy|wedding|valentine|dating/i],
  ['theme:scary', /horror|scary|haunted|demon|possession|exorcis|slasher|ghost|supernatural|monster|zombie|vampire|nightmare|curse|occult|serial killer|psychopath|cannibal|clown/i],
  ['theme:violent', /violent|violence|brutal|gore|gory|blood|massacre|torture|revenge|gun|shoot|assassin|fight|combat|murder|slaughter|kidnap|battle|war\b/i],
  ['theme:action', /explosion|mission|superhero|martial arts|chase|fight|spy|heist|assassin|battle|rescue|escape|quest|combat|soldier|agent|action/i],
  ['theme:adventurous', /adventure|journey|quest|expedition|treasure|exploration|survival|road trip|pirate|wilderness|island|mountain/i],
  ['theme:mystery', /mystery|detective|investigation|whodunit|investigat|secret|puzzle|clue|missing|disappear|murder mystery|conspiracy|riddle/i],
  ['theme:crime', /crime|criminal|mafia|gangster|heist|police|detective|murder|robbery|thief|drug cartel|cartel|mob|prison|kidnap|assassin|serial killer/i],
  ['theme:epic', /epic|historical|history|war|saga|empire|kingdom|dynasty|battle|revolution|gladiator|mytholog|world war/i],
  ['theme:comingofage', /coming of age|teenager|teen\b|adolescen|high school|growing up|youth|first love|summer camp|graduation/i],
  ['theme:music', /music|musical|band\b|singer|song|dance|concert|composer|dancer|guitar|piano|orchestra/i],
  ['theme:sports', /sport|boxing|boxer|athlete|football|baseball|basketball|soccer|racing|wrestl|olympic|coach|tennis|hockey|skating/i],
];

const FEATURE_WEIGHTS: Record<string, number> = {
  genre: 0.65, theme: 1, pace: 0.7, length: 0.4, era: 0.45, lang: 0.5, style: 0.55, format: 0.8, tone: 0.8, person: 0.8,
};

export function featureWeight(key: string): number {
  return FEATURE_WEIGHTS[key.split(':')[0]] ?? 0.6;
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9']+/g)?.map((t) => t.replace(/'/g, '')).filter((t) => t.length > 2 && !STOP_WORDS.has(t)) ?? [];
}

/** Signed feature hashing gives every movie a compact, deterministic lexical embedding. */
function buildEmbedding(movie: Movie, featureKeys: string[]): number[] {
  const vector = new Array<number>(EMBEDDING_DIM).fill(0);
  const add = (token: string, weight: number) => {
    const h = hashString(token);
    const index = h % EMBEDDING_DIM;
    const sign = (h & 0x80000000) === 0 ? 1 : -1;
    vector[index] += sign * weight;
  };
  const addTokens = (text: string, weight: number, bigrams = false) => {
    const tokens = tokenize(text);
    tokens.forEach((token, i) => {
      add(token, weight);
      if (bigrams && i < tokens.length - 1) add(`${token}_${tokens[i + 1]}`, weight * 0.45);
    });
  };

  addTokens(movie.title, 1.4);
  addTokens(movie.tagline || '', 1.3, true);
  addTokens(movie.genres.join(' '), 2.4);
  addTokens((movie.keywords || []).join(' '), 2.0, true);
  addTokens(movie.overview, 1.0, true);
  addTokens(featureKeys.join(' ').replace(/theme:|genre:|format:|style:/g, '').replace(/:/g, ' '), 2.2);
  addTokens((movie.directors || (movie.director ? [movie.director] : [])).join(' '), 1.2);
  addTokens((movie.cast || []).slice(0, 5).join(' '), 0.9);
  if (movie.originalLanguage && movie.originalLanguage !== 'en') add(`language_${movie.originalLanguage}`, 0.5);

  let norm = 0;
  for (const v of vector) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vector.map((v) => v / norm);
}

function countMatches(text: string, pattern: RegExp): number {
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  return (text.match(global) || []).length;
}

function deriveFeatures(movie: Movie): { features: Record<string, number>; signals: MovieFeatures['signals']; isAnimation: boolean; isAnime: boolean } {
  const features: Record<string, number> = {};
  const genres = movie.genres || [];
  genres.forEach((g) => { features[`genre:${g}`] = 1; });

  const directors = movie.directors?.length ? movie.directors : movie.director ? [movie.director] : [];
  const keywords = movie.keywords || [];
  const haystack = [movie.title, movie.tagline || '', movie.overview, ...keywords, genres.join(' ')].join(' ').toLowerCase();
  const keywordText = keywords.join(' ').toLowerCase();

  for (const [feature, pattern] of THEME_PATTERNS) {
    const inKeywords = pattern.test(keywordText) ? 1 : 0;
    const inText = pattern.test(haystack) ? 1 : 0;
    if (inKeywords || inText) features[feature] = 1;
  }
  // Genre-driven overrides keep the feature vector honest when keywords are sparse.
  if (genres.includes('Horror')) { features['theme:scary'] = 1; features['theme:dark'] = 1; }
  if (genres.includes('Romance')) { features['theme:romantic'] = 1; features['theme:relationships'] = 1; }
  if (genres.includes('Thriller') || genres.includes('Mystery')) { features['theme:tense'] = 1; features['theme:mystery'] = 1; }
  if (genres.includes('Comedy')) features['theme:funny'] = 1;
  if (genres.includes('Action')) features['theme:action'] = 1;
  if (genres.includes('Crime')) { features['theme:crime'] = 1; features['theme:dark'] = 1; }
  if (genres.includes('Science Fiction') || genres.includes('Fantasy')) features['theme:worldbuilding'] = 1;
  if (genres.includes('Adventure')) features['theme:adventurous'] = 1;
  if (genres.includes('Drama')) features['theme:character'] = 1;
  if (genres.includes('Animation')) features['format:animation'] = 1;

  const isAnimation = genres.includes('Animation');
  const isAnime = isAnimation && (movie.originalLanguage === 'ja' || /anime|manga/i.test(keywordText));
  if (isAnime) features['format:anime'] = 1;

  // Pacing.
  const slowCue = features['theme:slowburn'] || genres.some((g) => ['Drama', 'Romance', 'History', 'Music', 'Documentary'].includes(g));
  const fastCue = genres.some((g) => ['Action', 'Thriller', 'Horror', 'Comedy'].includes(g)) && movie.runtime <= 125;
  if (slowCue && !fastCue) features['pace:slow'] = 1;
  else if (fastCue && movie.runtime <= 120) features['pace:fast'] = 1;
  else features['pace:balanced'] = 1;
  if (features['theme:slowburn'] && !features['pace:slow']) {
    delete features['pace:fast'];
    features['pace:slow'] = 1;
  }

  // Runtime bucket.
  if (movie.runtime < 100) features['length:short'] = 1;
  else if (movie.runtime <= 125) features['length:medium'] = 1;
  else features['length:long'] = 1;

  features[`era:${Math.floor(movie.year / 10) * 10}`] = 1;
  features[`lang:${movie.originalLanguage}`] = 1;

  // Indie vs mainstream: signals from cast size/votes/popularity and keywords.
  const indieCue = /independent film|indie film|low budget|arthouse|art house|film festival/i.test(keywordText) || (movie.voteCount < 3200 && movie.popularity < 40);
  const mainstreamCue = /blockbuster|superhero|based on comic book|franchise|sequel|remake|video game/i.test(keywordText) || movie.voteCount > 9000 || movie.popularity > 75;
  if (indieCue || (movie.voteCount < 5000 && !mainstreamCue)) features['style:indie'] = 1;
  if (mainstreamCue && !indieCue) features['style:mainstream'] = 1;

  // People.
  directors.slice(0, 3).forEach((name) => { features[`person:${name}`] = 1; });
  (movie.cast || []).slice(0, 6).forEach((name) => { features[`person:${name}`] = 1; });

  const scareHits = countMatches(keywordText, /horror|haunted|demon|possession|slasher|ghost|supernatural|monster|zombie|vampire|nightmare|occult|exorcis|serial killer|psychopath/);
  const violentHits = countMatches(keywordText, /violence|violent|brutal|gore|gory|blood|massacre|torture|murder|war|battle|shoot|gun|assassin|revenge|kidnap|fight/);
  const darkHits = countMatches(keywordText, /dark|noir|crime|bleak|gritty|dystopi|tragedy|abuse|drug|gangster|mafia|corrupt|death|grief/);
  const comfortHits = countMatches(keywordText, /feel-good|feel good|uplifting|heartwarming|heart-warming|wholesome|cozy|lighthearted|joy|cheer|holiday|christmas|friendship|family/);
  const scary = Math.min(1, (genres.includes('Horror') ? 0.65 : 0) + scareHits * 0.12);
  const violence = Math.min(1, (genres.includes('War') ? 0.35 : 0) + (genres.includes('Crime') ? 0.15 : 0) + (genres.includes('Action') ? 0.15 : 0) + violentHits * 0.1);
  const dark = Math.min(1, (features['theme:dark'] ? 0.35 : 0) + (features['theme:scary'] ? 0.2 : 0) + darkHits * 0.08);
  const comfort = Math.min(1, (['Comedy', 'Family', 'Animation', 'Romance'].some((g) => genres.includes(g)) ? 0.3 : 0) + comfortHits * 0.11);
  if (scary >= 0.4) features['tone:scary'] = Math.round(scary * 100) / 100;
  if (violence >= 0.35) features['tone:violent'] = Math.round(violence * 100) / 100;
  if (dark >= 0.4) features['tone:dark'] = Math.round(dark * 100) / 100;
  if (comfort >= 0.4) features['tone:comfort'] = Math.round(comfort * 100) / 100;

  return { features, signals: { scary, violence, dark, comfort, animation: isAnimation ? 1 : 0 }, isAnimation, isAnime };
}

const cache = new Map<string, MovieFeatures>();

export function clearFeatureCache(): void {
  cache.clear();
}

export function getMovieFeatures(movie: Movie): MovieFeatures {
  const key = `${movie.id}:${movie.runtime}:${movie.voteAverage}:${movie.genres.join(',')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { features, signals, isAnimation, isAnime } = deriveFeatures(movie);
  const embedding = buildEmbedding(movie, Object.keys(features));
  const qualityPrior = Math.max(0, Math.min(1, (movie.voteAverage / 10) * 0.72 + Math.min(1, Math.log10(movie.voteCount + 1) / 5) * 0.28));
  const value: MovieFeatures = {
    movieId: movie.id,
    features,
    embedding,
    primaryGenre: movie.genres[0] || 'Movie',
    qualityPrior,
    signals,
    isAnimation,
    isAnime,
  };
  cache.set(key, value);
  return value;
}

export function cosine(a: number[], b: number[]): number {
  if (!a.length || !b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function meanVector(vectors: number[][], dim = EMBEDDING_DIM): number[] {
  if (!vectors.length) return new Array<number>(dim).fill(0);
  const out = new Array<number>(dim).fill(0);
  for (const v of vectors) for (let i = 0; i < dim; i++) out[i] += v[i] || 0;
  let norm = 0;
  for (const v of out) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return out.map((v) => v / norm);
}

/**
 * Weighted average of learned affinities over a movie's active features.
 * A weighted average keeps feature-rich movies from being over-penalized.
 */
export function affinityDot(affinity: Record<string, number>, features: Record<string, number>): number {
  let sum = 0;
  let denom = 0;
  for (const [key, value] of Object.entries(features)) {
    const a = affinity[key];
    const w = featureWeight(key) * value;
    denom += w;
    if (a !== undefined) sum += a * w;
  }
  return denom > 0 ? sum / denom : 0;
}

export function featureContributions(affinity: Record<string, number>, features: Record<string, number>, limit = 5): { feature: string; label: string; value: number }[] {
  const release = (key: string) => (/^(theme|genre|pace|format|style|tone):/.test(key) ? 1 : 0.45);
  const out: { feature: string; label: string; value: number }[] = [];
  for (const [key, value] of Object.entries(features)) {
    const a = affinity[key];
    if (a === undefined) continue;
    const contribution = a * value * release(key);
    if (Math.abs(contribution) > 0.02) out.push({ feature: key, label: featureLabelForKey(key), value: contribution });
  }
  return out.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, limit);
}

function featureLabelForKey(key: string): string {
  const [kind, ...rest] = key.split(':');
  const raw = rest.join(':');
  if (kind === 'person') return raw;
  if (kind === 'era') return `${raw}s films`;
  if (kind === 'lang') return `${raw.toUpperCase()} language`;
  if (kind === 'theme') {
    const map: Record<string, string> = {
      psychological: 'psychological storytelling', nonlinear: 'nonlinear storytelling', twist: 'plot twists',
      ambiguous: 'ambiguous endings', slowburn: 'slow-burn pacing', relationships: 'emotional relationships',
      existential: 'existential themes', dark: 'dark atmospheres', comfort: 'comfort-watch warmth',
      surreal: 'surrealism', worldbuilding: 'worldbuilding', character: 'character-driven stories',
      emotional: 'emotional stories', funny: 'comedy', tense: 'tension', romantic: 'romance',
      scary: 'scares', violent: 'violence', action: 'action', adventurous: 'adventure', mystery: 'mystery',
      crime: 'crime', epic: 'epic scale', comingofage: 'coming-of-age stories', music: 'music', sports: 'sports',
    };
    return map[raw] || raw;
  }
  if (kind === 'genre') return raw;
  if (kind === 'format') return raw === 'animation' ? 'animation' : raw;
  if (kind === 'style') return raw === 'indie' ? 'indie spirit' : 'mainstream appeal';
  if (kind === 'pace') return `${raw} pacing`;
  if (kind === 'length') return raw === 'short' ? 'short runtimes' : raw === 'medium' ? 'standard runtimes' : 'long runtimes';
  if (kind === 'tone') return raw === 'scary' ? 'scares' : raw === 'violent' ? 'violence' : raw === 'comfort' ? 'warmth' : 'dark tone';
  return raw || key;
}

export function semanticEmbeddingOfText(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIM).fill(0);
  const tokens = tokenize(text);
  tokens.forEach((token, i) => {
    const h = hashString(token);
    vector[h % EMBEDDING_DIM] += ((h & 0x80000000) === 0 ? 1 : -1) * 1.5;
    if (i < tokens.length - 1) {
      const h2 = hashString(`${token}_${tokens[i + 1]}`);
      vector[h2 % EMBEDDING_DIM] += ((h2 & 0x80000000) === 0 ? 1 : -1) * 0.7;
    }
  });
  let norm = 0;
  for (const v of vector) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vector.map((v) => v / norm);
}
