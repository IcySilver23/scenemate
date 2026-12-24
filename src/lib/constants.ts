import type { ContentLevel, EngineWeights, LengthPref, MediaKind, NightFilters, Pacing, TasteProfile } from '../types';

export const APP_NAME = 'SceneMate';
export const ENGINE_VERSION = '1.0.0';

/** Default scoring weights. Change them here or override per session. */
export const DEFAULT_WEIGHTS: EngineWeights = {
  session: 0.3,
  userA: 0.2,
  userB: 0.2,
  couple: 0.15,
  mood: 0.1,
  discovery: 0.05,
};

export const WEIGHT_LABELS: Record<keyof EngineWeights, string> = {
  session: 'Tonight’s swipes',
  userA: 'First partner’s taste',
  userB: 'Second partner’s taste',
  couple: 'Shared history',
  mood: 'Tonight’s mood',
  discovery: 'Discovery & variety',
};

export const GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family',
  'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction',
  'Thriller', 'War', 'Western',
] as const;

export interface ThemeOption {
  id: string;
  label: string;
  description: string;
  feature: string;
}

export const THEMES: ThemeOption[] = [
  { id: 'psychological', label: 'Psychological', description: 'Minds, motives and mind games', feature: 'theme:psychological' },
  { id: 'nonlinear', label: 'Nonlinear stories', description: 'Time shifts and fractured timelines', feature: 'theme:nonlinear' },
  { id: 'twist', label: 'Plot twists', description: 'Stories that turn the tables', feature: 'theme:twist' },
  { id: 'ambiguous', label: 'Ambiguous endings', description: 'Endings you argue about after', feature: 'theme:ambiguous' },
  { id: 'slowburn', label: 'Slow burns', description: 'Patient, deliberate tension', feature: 'theme:slowburn' },
  { id: 'relationships', label: 'Emotional relationships', description: 'Love, family and friendship', feature: 'theme:relationships' },
  { id: 'existential', label: 'Existential themes', description: 'Meaning, identity and mortality', feature: 'theme:existential' },
  { id: 'dark', label: 'Dark atmospheres', description: 'Noir, dread and moral shadows', feature: 'theme:dark' },
  { id: 'comfort', label: 'Comfort movies', description: 'Warm, uplifting and easy to love', feature: 'theme:comfort' },
  { id: 'surreal', label: 'Surrealism', description: 'Dreams, the absurd and the strange', feature: 'theme:surreal' },
  { id: 'worldbuilding', label: 'Worldbuilding', description: 'Rich, immersive other worlds', feature: 'theme:worldbuilding' },
  { id: 'character', label: 'Character-driven', description: 'People first, plot second', feature: 'theme:character' },
];

export const EMOTIONS = [
  { id: 'emotional', label: 'Emotional', feature: 'theme:emotional' },
  { id: 'funny', label: 'Funny', feature: 'theme:funny' },
  { id: 'tense', label: 'Tense', feature: 'theme:tense' },
  { id: 'romantic', label: 'Romantic', feature: 'theme:romantic' },
  { id: 'scary', label: 'Scary', feature: 'theme:scary' },
  { id: 'hopeful', label: 'Hopeful', feature: 'theme:comfort' },
  { id: 'adventurous', label: 'Adventurous', feature: 'theme:adventurous' },
  { id: 'thoughtful', label: 'Thought-provoking', feature: 'theme:existential' },
];

export const DECADES = [
  { value: 1950, label: 'Before 1960' },
  { value: 1960, label: '1960s' },
  { value: 1970, label: '1970s' },
  { value: 1980, label: '1980s' },
  { value: 1990, label: '1990s' },
  { value: 2000, label: '2000s' },
  { value: 2010, label: '2010s' },
  { value: 2020, label: '2020s' },
];

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ko', label: 'Korean' },
  { code: 'ja', label: 'Japanese' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'it', label: 'Italian' },
  { code: 'de', label: 'German' },
  { code: 'hi', label: 'Hindi' },
  { code: 'zh', label: 'Chinese' },
  { code: 'other', label: 'Any other language' },
];

export const LANGUAGE_LABELS: Record<string, string> = Object.fromEntries(LANGUAGES.map((l) => [l.code, l.label]));
LANGUAGE_LABELS.pt = 'Portuguese';
LANGUAGE_LABELS.ru = 'Russian';
LANGUAGE_LABELS.sv = 'Swedish';
LANGUAGE_LABELS.da = 'Danish';
LANGUAGE_LABELS.no = 'Norwegian';
LANGUAGE_LABELS.nl = 'Dutch';
LANGUAGE_LABELS.pl = 'Polish';
LANGUAGE_LABELS.fa = 'Persian';
LANGUAGE_LABELS.th = 'Thai';
LANGUAGE_LABELS.ar = 'Arabic';

export const STREAMING_SERVICES = [
  'Netflix', 'Prime Video', 'Max', 'Disney+', 'Hulu', 'Apple TV+', 'Paramount+', 'Peacock',
  'Crave', 'Stan', 'Binge', 'NOW', 'WOW', 'Canal+', 'JioHotstar', 'ZEE5', 'U-NEXT', 'Globoplay',
];

export const REGIONS = [
  { code: 'US', label: 'United States' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'CA', label: 'Canada' },
  { code: 'AU', label: 'Australia' },
  { code: 'DE', label: 'Germany' },
  { code: 'FR', label: 'France' },
  { code: 'IN', label: 'India' },
  { code: 'JP', label: 'Japan' },
  { code: 'BR', label: 'Brazil' },
];

export const CONTENT_LEVELS: { value: ContentLevel; label: string; hint: string }[] = [
  { value: 'any', label: 'Anything', hint: 'No extra content limits' },
  { value: 'no_horror', label: 'Skip horror', hint: 'No horror or heavy scare material' },
  { value: 'family', label: 'Family-friendly', hint: 'Lighter genres, low violence, low fear' },
];

export const PACING_OPTIONS: { value: Pacing; label: string; hint: string }[] = [
  { value: 'slow', label: 'Slow burn', hint: 'Let the story breathe' },
  { value: 'balanced', label: 'Balanced', hint: 'A steady rhythm' },
  { value: 'fast', label: 'Fast-paced', hint: 'Keep it moving' },
  { value: 'any', label: 'No preference', hint: 'I’m flexible' },
];

export const LENGTH_OPTIONS: { value: LengthPref; label: string; hint: string }[] = [
  { value: 'short', label: 'Under 100 min', hint: 'Quick watch' },
  { value: 'medium', label: '100–125 min', hint: 'Standard feature' },
  { value: 'long', label: 'Over 125 min', hint: 'Epic mode' },
  { value: 'any', label: 'Any length', hint: 'No preference' },
];

export const REJECT_REASONS: { id: import('../types').RejectReason; label: string; defaultScope: import('../types').ReasonScope }[] = [
  { id: 'too_long', label: 'Too long', defaultScope: 'session' },
  { id: 'wrong_mood', label: 'Not tonight’s mood', defaultScope: 'session' },
  { id: 'genre', label: 'Not into this genre', defaultScope: 'permanent' },
  { id: 'seen', label: 'Already seen it', defaultScope: 'session' },
  { id: 'too_scary', label: 'Too scary', defaultScope: 'permanent' },
  { id: 'too_slow', label: 'Too slow', defaultScope: 'permanent' },
  { id: 'premise', label: 'Not into the premise', defaultScope: 'permanent' },
  { id: 'other', label: 'Something else', defaultScope: 'session' },
];

export const FEATURE_LABELS: Record<string, string> = {
  'genre:Action': 'Action', 'genre:Adventure': 'Adventure', 'genre:Animation': 'Animation',
  'genre:Comedy': 'Comedy', 'genre:Crime': 'Crime', 'genre:Drama': 'Drama', 'genre:Family': 'Family',
  'genre:Fantasy': 'Fantasy', 'genre:History': 'History', 'genre:Horror': 'Horror', 'genre:Music': 'Music',
  'genre:Mystery': 'Mystery', 'genre:Romance': 'Romance', 'genre:Science Fiction': 'Sci-fi',
  'genre:Thriller': 'Thriller', 'genre:War': 'War', 'genre:Western': 'Western',
  'theme:psychological': 'psychological storytelling', 'theme:nonlinear': 'nonlinear storytelling',
  'theme:twist': 'plot twists', 'theme:ambiguous': 'ambiguous endings', 'theme:slowburn': 'slow-burn pacing',
  'theme:relationships': 'emotional relationships', 'theme:existential': 'existential themes',
  'theme:dark': 'dark atmospheres', 'theme:comfort': 'comfort-watch warmth', 'theme:surreal': 'surrealism',
  'theme:worldbuilding': 'rich worldbuilding', 'theme:character': 'character-driven stories',
  'theme:emotional': 'emotional stories', 'theme:funny': 'comedy', 'theme:tense': 'tension',
  'theme:romantic': 'romance', 'theme:scary': 'scares', 'theme:adventurous': 'adventure',
  'theme:mystery': 'mystery', 'theme:crime': 'crime', 'theme:epic': 'epic scale',
  'theme:comingofage': 'coming-of-age stories', 'theme:music': 'music', 'theme:sports': 'sports',
  'tone:violent': 'visceral intensity', 'tone:dark': 'dark atmosphere', 'tone:comfort': 'comfort-watch warmth',
  'pace:slow': 'slow pacing', 'pace:balanced': 'steady pacing', 'pace:fast': 'fast pacing',
  'length:short': 'short runtimes', 'length:medium': 'standard runtimes', 'length:long': 'long runtimes',
  'style:indie': 'indie spirit', 'style:mainstream': 'big mainstream films',
  'format:animation': 'animation', 'format:anime': 'anime', animation: 'animation', anime: 'anime',
};

const LANGUAGE_FEATURE_LABELS: Record<string, string> = {
  'lang:en': 'English-language films', 'lang:ko': 'Korean cinema', 'lang:ja': 'Japanese cinema',
  'lang:fr': 'French cinema', 'lang:es': 'Spanish-language cinema', 'lang:it': 'Italian cinema',
  'lang:de': 'German cinema', 'lang:hi': 'Hindi cinema', 'lang:zh': 'Chinese cinema',
};

export function featureLabel(feature: string): string {
  if (FEATURE_LABELS[feature]) return FEATURE_LABELS[feature];
  if (LANGUAGE_FEATURE_LABELS[feature]) return LANGUAGE_FEATURE_LABELS[feature];
  if (feature.startsWith('era:')) return `${feature.slice(4)}s films`;
  if (feature.startsWith('person:')) return feature.slice(7);
  return feature.replace(/^[^:]+:/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase();
}

export const MEDIA_KIND_OPTIONS: { id: MediaKind; label: string; hint: string }[] = [
  { id: 'movie', label: 'Movies', hint: 'Find a movie for tonight.' },
  { id: 'show', label: 'Shows', hint: 'Find a series to binge.' },
];

/** Missing kind means movie so older saved titles and sessions keep working. */
export function mediaKindOf(item: { kind?: MediaKind } | null | undefined): MediaKind {
  return item?.kind === 'show' ? 'show' : 'movie';
}

export function kindLabel(kind: MediaKind | undefined, plural = false): string {
  if (kind === 'show') return plural ? 'shows' : 'show';
  return plural ? 'films' : 'film';
}

export function defaultFilters(kind: MediaKind = 'movie'): NightFilters {
  const year = new Date().getFullYear();
  return {
    kind,
    maxRuntime: kind === 'show' ? 90 : 180,
    services: [],
    preferredGenres: [],
    excludedGenres: [],
    yearFrom: 1960,
    yearTo: year + 2,
    language: 'any',
    content: 'any',
    allowRewatches: true,
    exploration: undefined,
  };
}

export function emptyTaste(): TasteProfile {
  return {
    favoriteMovies: [],
    favoriteGenres: [],
    favoriteThemes: [],
    favoritePeople: [],
    favoriteDirectors: [],
    favoriteActors: [],
    emotions: [],
    pacing: 'any',
    lengthPref: 'any',
    decades: [],
    languages: [],
    animation: 'ok',
    anime: 'ok',
    horrorTolerance: 2,
    experimental: 2,
    indieAffinity: 50,
    rated: {},
    reviews: {},
    watched: [],
    inProgress: [],
    dislikedMovies: [],
    watchlist: [],
    upcomingWatchlist: [],
    priorityWatchlist: [],
    swipeHistory: [],
  };
}

/** A helper for merging partial taste updates safely. */
export function normalizeTaste(taste: Partial<TasteProfile> | null | undefined): TasteProfile {
  const base = emptyTaste();
  if (!taste) return base;
  return {
    ...base,
    ...taste,
    favoriteMovies: taste.favoriteMovies ?? [],
    favoriteGenres: taste.favoriteGenres ?? [],
    favoriteThemes: taste.favoriteThemes ?? [],
    favoritePeople: taste.favoritePeople ?? [],
    favoriteDirectors: taste.favoriteDirectors ?? [],
    favoriteActors: taste.favoriteActors ?? [],
    emotions: taste.emotions ?? [],
    decades: taste.decades ?? [],
    languages: taste.languages ?? [],
    rated: taste.rated ?? {},
    reviews: taste.reviews ?? {},
    watched: taste.watched ?? [],
    inProgress: taste.inProgress ?? [],
    dislikedMovies: taste.dislikedMovies ?? [],
    watchlist: taste.watchlist ?? [],
    upcomingWatchlist: taste.upcomingWatchlist ?? [],
    priorityWatchlist: taste.priorityWatchlist ?? [],
    swipeHistory: taste.swipeHistory ?? [],
  };
}

export const EARLY_FINISH_MIN_SWIPES = 1;
export const DEFAULT_MIN_SWIPES = 10;
export const DEFAULT_MAX_SWIPES = 25;
export const STRONG_CONFIDENCE = 0.68;
