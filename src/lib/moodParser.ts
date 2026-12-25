import type { MoodEntry, MoodRequirement } from '../types';
import { GENRES } from './constants';

export interface MoodTagInfo {
  id: string;
  label: string;
  features: string[];
  pattern: RegExp;
}

export const MOOD_TAGS: MoodTagInfo[] = [
  { id: 'emotional', label: 'Emotional', features: ['theme:emotional', 'theme:relationships'], pattern: /emotional|heartfelt|moving|touching|cry|tearjerker|tear-jerker|poignant/ },
  { id: 'confusing', label: 'Mind-bending', features: ['theme:ambiguous', 'theme:psychological', 'theme:nonlinear', 'theme:twist'], pattern: /confus|mind[- ]?bend|mind[- ]?fuck|puzzle|cerebral|complex|brainy|twisty/ },
  { id: 'twist', label: 'Plot twist', features: ['theme:twist', 'theme:mystery'], pattern: /twist|surprise ending|unexpected ending|reversal/ },
  { id: 'ambiguous', label: 'Ambiguous ending', features: ['theme:ambiguous', 'theme:existential'], pattern: /ambiguous|open ending|discuss|think about|interpret|unclear ending/ },
  { id: 'psychological', label: 'Psychological', features: ['theme:psychological', 'theme:dark'], pattern: /psycholog|mind game|mental|obsession|manipulat|identity/ },
  { id: 'nonlinear', label: 'Nonlinear', features: ['theme:nonlinear', 'theme:surreal'], pattern: /non[- ]?linear|out of order|time loop|time travel|timeline|fractured/ },
  { id: 'slowburn', label: 'Slow burn', features: ['theme:slowburn', 'pace:slow'], pattern: /slow[- ]?burn|slow|quiet|meditative|contemplative|patient|deliberate/ },
  { id: 'fast', label: 'Fast-paced', features: ['pace:fast', 'theme:action'], pattern: /fast[- ]?paced|fast|quick|energetic|action[- ]?packed|adrenaline|exciting/ },
  { id: 'funny', label: 'Funny', features: ['theme:funny', 'genre:Comedy'], pattern: /funny|laugh|comedy|hilarious|light[- ]?hearted|cheer|silly|witty/ },
  { id: 'scary', label: 'Scary', features: ['theme:scary', 'genre:Horror'], pattern: /scary|horror|frightening|terrifying|spooky|creepy|haunted/ },
  { id: 'romantic', label: 'Romantic', features: ['theme:romantic', 'genre:Romance', 'theme:relationships'], pattern: /romantic|romance|date night|love story|swoon|valentine/ },
  { id: 'dark', label: 'Dark', features: ['theme:dark', 'tone:dark'], pattern: /dark|gritty|bleak|serious|intense|heavy|noir/ },
  { id: 'comfort', label: 'Comfort watch', features: ['theme:comfort', 'tone:comfort'], pattern: /comfort|cozy|feel[- ]?good|uplifting|wholesome|cheer me up|cheering up|happy/ },
  { id: 'existential', label: 'Thought-provoking', features: ['theme:existential', 'theme:character'], pattern: /existential|meaning|profound|thought[- ]?provoking|philosoph|deep|about life|big questions/ },
  { id: 'surreal', label: 'Surreal', features: ['theme:surreal', 'theme:nonlinear'], pattern: /surreal|weird|strange|dreamlike|bizarre|trippy/ },
  { id: 'worldbuilding', label: 'Big world', features: ['theme:worldbuilding', 'theme:adventurous'], pattern: /world[- ]?building|epic|fantasy world|sci[- ]?fi world|grand|other world|immersive/ },
  { id: 'character', label: 'Character-driven', features: ['theme:character', 'theme:slowburn'], pattern: /character[- ]?driven|character study|dialogue|people talking|ensemble/ },
  { id: 'relationships', label: 'Relationships', features: ['theme:relationships', 'theme:emotional'], pattern: /relationship|marriage|couple|family|friendship/ },
  { id: 'action', label: 'Action', features: ['theme:action', 'theme:adventurous', 'pace:fast'], pattern: /action|adventure|adrenaline|thrilling|fun ride|blockbuster/ },
  { id: 'mystery', label: 'Mystery', features: ['theme:mystery', 'theme:tense'], pattern: /mystery|detective|whodunit|investigation|murder mystery|secret/ },
  { id: 'tense', label: 'Tense', features: ['theme:tense', 'theme:dark'], pattern: /tense|suspense|thriller|edge of my seat|gripping/ },
  { id: 'animation', label: 'Animation', features: ['format:animation', 'genre:Animation'], pattern: /animated|animation|anime|cartoon/ },
  { id: 'indie', label: 'Indie', features: ['style:indie', 'theme:character'], pattern: /indie|independent|arthouse|art house|festival/ },
];

const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, half: 0.5,
};

function parseNumberWord(raw: string): number | null {
  const value = raw.trim().toLowerCase().replace(/,/g, '');
  if (!value) return null;
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
  if (WORD_NUMBERS[value] !== undefined) return WORD_NUMBERS[value];
  // e.g. "twenty five" or "one hundred twenty"
  const parts = value.split(/[\s-]+/).filter(Boolean);
  if (parts.length && parts.every((p) => WORD_NUMBERS[p] !== undefined || p === 'and')) {
    let total = 0;
    for (const part of parts) {
      if (part === 'and') continue;
      const n = WORD_NUMBERS[part];
      if (n === undefined) return null;
      if (n === 100) total = (total || 1) * 100;
      else total += n;
    }
    return total;
  }
  return null;
}

/** Reads a natural-language runtime limit such as "nothing longer than two hours". */
export function parseRuntimeLimit(text: string): number | undefined {
  const lower = text.toLowerCase();
  const limitWords = '(?:under|less than|shorter than|nothing (?:longer|more) than|no (?:longer|more) than|not (?:longer|more) than|nothing over|can\'t do more than|cannot do more than|max(?:imum)?(?: of)?|at most|within|below|up to)';
  const patterns = [
    new RegExp(`${limitWords}\\s+(?:about\\s+|around\\s+)?([a-z0-9.,-]+(?:\\s+[a-z0-9-]+)?)\\s*(hours?|hrs?|h)\\b`, 'i'),
    new RegExp(`${limitWords}\\s+(?:about\\s+|around\\s+)?(\\d+(?:\\.\\d+)?|[a-z-]+)\\s*(minutes?|mins?|m)\\b`, 'i'),
    /(?:only have time for|time for|watch)\s+(?:a\s+)?([a-z0-9.-]+(?:[\s-][a-z]+)?)[\s-]*(hours?|hrs?|h|minutes?|mins?|m)\b/i,
  ];
  for (const pattern of patterns) {
    const match = lower.match(pattern);
    if (!match) continue;
    const n = parseNumberWord(match[1]);
    if (n === null) continue;
    const unit = match[2].toLowerCase();
    const minutes = unit.startsWith('h') ? Math.round(n * 60) : Math.round(n);
    if (minutes >= 45 && minutes <= 240) return minutes;
  }
  return undefined;
}

/** Parses "no horror", "without romance" and similar genre exclusions. */
export function parseExcludedGenres(text: string): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  for (const genre of GENRES) {
    const g = genre.toLowerCase();
    const alternatives = g === 'science fiction' ? '(?:science fiction|sci[- ]?fi)' : g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b(?:no|not|without|skip|avoid|nothing|hate|don't want|do not want)\\b[^.!,;]{0,22}\\b${alternatives}\\b`, 'i').test(lower)) {
      out.push(genre);
    }
  }
  if (/\b(?:nothing|not|no)\s+(?:too\s+)?(?:scary|frightening)\b/i.test(lower) && !out.includes('Horror')) out.push('Horror');
  return out;
}

export interface MoodTopicInfo {
  id: string;
  label: string;
  /** Phrases that ask for this topic directly. */
  request: RegExp;
  /** Text that a matching title, overview or keyword must contain. Missing means any title in the group. */
  match?: RegExp;
  /** True when the topic is anime only. */
  anime?: boolean;
  /** Genres that every match must include. */
  genresAll?: string[];
  /** Short search terms used to widen the live candidate pool. */
  searchTerms: string[];
}

export const MOOD_TOPICS: MoodTopicInfo[] = [
  { id: 'romcom', label: 'Rom-com', request: /\brom[- ]?coms?\b|\bromantic comed(?:y|ies)\b/, genresAll: ['Romance', 'Comedy'], searchTerms: ['romantic comedy', 'rom-com'] },
  { id: 'cozymystery', label: 'Cozy mystery', request: /\b(?:cozy|cosy) (?:mysteries|mystery|murder mystery|detective)\b|\bgentle mystery\b/, genresAll: ['Mystery'], searchTerms: ['cozy mystery', 'detective'] },
  { id: 'teenhorror', label: 'Teen horror', request: /\bteen(?:age)? (?:horror|slasher|scream)\b|\bhorror (?:movie|film|show)? ?for teens?\b/, genresAll: ['Horror'], match: /\bteens?\b|\bteenagers?\b|\bteenage\b|\bhigh[- ]?school\b|\bhighschool\b|\badolescen|\bcoming of age\b|\bstudent\b|\bprom\b/i, searchTerms: ['teen horror', 'teen'] },
  { id: 'animated-family', label: 'Animated family', request: /\banimated family\b|\bfamily (?:animation|animated)\b|\banimated (?:movie|film|show) for (?:the )?(?:whole )?family\b/, genresAll: ['Animation', 'Family'], searchTerms: ['animated family', 'family animation'] },
  { id: 'documentary-crime', label: 'Crime documentary', request: /\bdocumentary (?:about )?crime\b|\bcrime documentar(?:y|ies)\b|\btrue[- ]?crime\b/, genresAll: ['Documentary', 'Crime'], searchTerms: ['true crime', 'crime documentary'] },
  { id: 'christmas', label: 'Christmas', request: /\bchristmas\b|\bxmas\b|\bx-mas\b|\bsanta\b|\bfestive\b|\bholiday (?:movie|film|show|special|season|movies|films|shows)\b/, match: /\bchristmas\b|\bxmas\b|\bx-mas\b|\bsanta\b|\bholiday\b|\bfestive\b|\bnorth pole\b|\breindeer\b|\belf\b|\belves\b|\bnoel\b/i, searchTerms: ['christmas'] },
  { id: 'isekai', label: 'Isekai', request: /\bisekai\b|\breincarnat/, match: /\bisekai\b|another world|reincarnat|transported to|summoned to|new world|different world|parallel world/i, anime: true, searchTerms: ['isekai', 'reincarnated another world'] },
  { id: 'anime', label: 'Anime', request: /\banime\b/, anime: true, searchTerms: ['anime'] },
  { id: 'timeloop', label: 'Time loop', request: /\btime[- ]?loop\b|\btime[- ]?travel/, match: /\btime[- ]?loop\b|\btime travel|\btime travell?er|\btime machine\b|\bgroundhog\b|\btemporal loop\b/i, searchTerms: ['time loop', 'time travel'] },
  { id: 'heist', label: 'Heist', request: /\bheist\b|\bbank robbery\b/, match: /\bheist\b|\brobbery\b|\brobbers\b|\bthieves\b|\bcapers\b|\bbank job\b/i, searchTerms: ['heist'] },
  { id: 'superhero', label: 'Superhero', request: /\bsuper[- ]?hero(?:es)?\b|\bmarvel\b|\bdc comics\b/, match: /\bsuper[- ]?hero(?:es)?\b|\bmarvel\b|\bdc comics\b|\bavengers\b|\bbatman\b|\bspider[- ]?man\b|\bjustice league\b|\bx-men\b/i, searchTerms: ['superhero'] },
  { id: 'zombies', label: 'Zombies', request: /\bzombies?\b|\bwalking dead\b/, match: /\bzombies?\b|\bundead\b|\bwalking dead\b|\boutbreak\b/i, searchTerms: ['zombie'] },
  { id: 'vampires', label: 'Vampires', request: /\bvampires?\b/, match: /\bvampires?\b|\bdracula\b|\bbloodsuck/i, searchTerms: ['vampire'] },
  { id: 'pirates', label: 'Pirates', request: /\bpirates?\b/, match: /\bpirates?\b|\bhigh seas\b|\bmariner\b/i, searchTerms: ['pirate'] },
  { id: 'sports', label: 'Sports', request: /\bsports?\b/, match: /\bsport|\bfootball\b|\bsoccer\b|\bbasketball\b|\bbaseball\b|\btennis\b|\bboxing\b|\bwrestl|\bskating\b|\bolympic/i, searchTerms: ['sports'] },
  { id: 'music', label: 'Music', request: /\bmusicals?\b|\bconcert\b|\bband movie\b/, match: /\bmusic|\bmusician|\bsinger|\bband\b|\bconcert\b|\bmusical\b/i, searchTerms: ['music'] },
  { id: 'food', label: 'Food and cooking', request: /\bcooking\b|\bculinary\b|\bchef\b|\bfood (?:movie|film|show)\b/, match: /\bcook|\bchef\b|\brestaurant\b|\bbakery\b|\bfood\b|\bkitchen\b/i, searchTerms: ['cooking'] },
  { id: 'highschool', label: 'High school', request: /\bhigh[- ]?school\b/, match: /\bhigh[- ]?school\b|\bteen(?:ager)?\b|\bcoming of age\b/i, searchTerms: ['high school'] },
  { id: 'courtroom', label: 'Courtroom', request: /\bcourtroom\b|\blegal drama\b|\b(?:movie|film|show) about (?:a )?(?:lawyer|trial)\b/, match: /\bcourtroom\b|\btrial\b|\blawyer\b|\battorney\b|\bjudge\b|\bverdict\b/i, searchTerms: ['courtroom'] },
  { id: 'spy', label: 'Spy', request: /\bspy\b|\bspies\b|\bespionage\b|\bsecret agent\b/, match: /\bspy\b|\bspies\b|\bespionage\b|\bsecret agent\b|\b\bcia\b|\bmi6\b|\bkgb\b/i, searchTerms: ['spy'] },
  { id: 'roadtrip', label: 'Road trip', request: /\broad[- ]?trip\b/, match: /\broad[- ]?trip\b/i, searchTerms: ['road trip'] },
  { id: 'mockumentary', label: 'Mockumentary', request: /\bmockumentary\b/, match: /\bmockumentary\b/i, searchTerms: ['mockumentary'] },
  { id: 'survival', label: 'Survival', request: /\bsurvival\b|\bcastaway\b|\bstranded\b/, match: /\bsurviv|\bstranded\b|\bcastaway\b|\bdesert island\b/i, searchTerms: ['survival'] },
  { id: 'dystopia', label: 'Dystopia', request: /\bdystop|\bpost[- ]?apocalyp/, match: /\bdystop|\bpost[- ]?apocalyp|\bapocalypse\b|\bend of the world\b/i, searchTerms: ['dystopia'] },
];

const GENRE_REQUEST_WORDS: [RegExp, string][] = [
  [/\bhorror\b/, 'Horror'],
  [/\bcomed(?:y|ies)\b|\bromcoms?\b/, 'Comedy'],
  [/\bromance\b|\bromantic\b/, 'Romance'],
  [/\bscience fiction\b|\bsci[- ]?fi\b/, 'Science Fiction'],
  [/\bfantasy\b/, 'Fantasy'],
  [/\bthriller\b/, 'Thriller'],
  [/\baction\b/, 'Action'],
  [/\bdramas?\b/, 'Drama'],
  [/\banimated\b|\banimation\b/, 'Animation'],
  [/\bdocumentar(?:y|ies)\b/, 'Documentary'],
  [/\bcrime\b/, 'Crime'],
  [/\bmystery\b/, 'Mystery'],
  [/\bmusicals?\b/, 'Music'],
  [/\bwesterns?\b/, 'Western'],
  [/\bwar\b/, 'War'],
  [/\bfamily\b/, 'Family'],
  [/\badventure\b/, 'Adventure'],
  [/\bhistory\b|\bhistorical\b/, 'History'],
];

/** True when a title is anime (animation from Japan, or an anime keyword). */
export function isAnimeItem(item: MoodMatchable): boolean {
  const keywords = (item.keywords || []).map((k) => k.toLowerCase());
  if (keywords.includes('anime') || keywords.includes('manga')) return true;
  return (item.genres || []).includes('Animation') && item.originalLanguage === 'ja';
}

export interface MoodMatchable {
  title?: string;
  overview?: string;
  keywords?: string[];
  genres?: string[];
  originalLanguage?: string;
  voteAverage?: number;
  popularity?: number;
}

/** Checks one topic against a title's text, keywords and genres. */
export function matchesMoodTopic(topicId: string, item: MoodMatchable): boolean {
  const topic = MOOD_TOPICS.find((t) => t.id === topicId);
  if (!topic) return false;
  if (topic.anime && !isAnimeItem(item)) return false;
  if (topic.genresAll?.length && !topic.genresAll.every((genre) => (item.genres || []).includes(genre))) return false;
  if (!topic.match) return true;
  const haystack = `${item.title || ''} ${item.overview || ''} ${(item.keywords || []).join(' ')} ${(item.genres || []).join(' ')}`;
  return topic.match.test(haystack);
}

function hasRequirement(group: MoodRequirement): boolean {
  return Boolean((group.requiredTopics || []).length || (group.requiredGenres || []).length || group.nonEnglish);
}

/** Hard requirement sets from a mood. A combined mood has one set per partner. */
export function moodRequirementGroups(mood: MoodEntry): MoodRequirement[] {
  if (mood.requirementGroups?.length) return mood.requirementGroups.filter(hasRequirement);
  const own: MoodRequirement = {
    ...(mood.requiredTopics?.length ? { requiredTopics: mood.requiredTopics } : {}),
    ...(mood.requiredGenres?.length ? { requiredGenres: mood.requiredGenres } : {}),
    ...(mood.nonEnglish ? { nonEnglish: true } : {}),
  };
  return hasRequirement(own) ? [own] : [];
}

/** Checks one requirement set against a title. */
export function movieMatchesMoodGroup(group: MoodRequirement, item: MoodMatchable): boolean {
  const topics = group.requiredTopics || [];
  const genres = group.requiredGenres || [];
  if (topics.length && !topics.some((topic) => matchesMoodTopic(topic, item))) return false;
  if (genres.length && !genres.some((genre) => (item.genres || []).includes(genre))) return false;
  if (group.nonEnglish && (!item.originalLanguage || item.originalLanguage === 'en')) return false;
  return true;
}

/** True when a title meets the hard requirements from a mood note (topics and genres). */
export function movieMatchesMood(mood: MoodEntry | undefined, item: MoodMatchable, options?: { anyGroup?: boolean }): boolean {
  if (!mood) return true;
  const groups = moodRequirementGroups(mood);
  if (!groups.length) return true;
  return options?.anyGroup
    ? groups.some((group) => movieMatchesMoodGroup(group, item))
    : groups.every((group) => movieMatchesMoodGroup(group, item));
}

/** Parses "christmas movies" and "an isekai" style topics. */
export function parseMoodTopics(text: string): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  for (const topic of MOOD_TOPICS) {
    if (topic.request.test(lower) && !out.includes(topic.id)) out.push(topic.id);
  }
  // "isekai" already implies anime; do not add a second anime badge.
  if (out.includes('isekai')) return out.filter((id) => id !== 'anime');
  return out;
}

/** Parses explicit genre requests such as "a horror movie" or "only comedies". */
export function parseRequiredGenres(text: string, excluded: string[] = []): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  for (const [word, genre] of GENRE_REQUEST_WORDS) {
    if (excluded.includes(genre)) continue;
    const source = word.source;
    const lead = `\\b(?:a|an|some|any|only|just|give me|want|need|in the mood for|feel like|looking for|something)\\s+(?:good\\s+|great\\s+|nice\\s+|classic\\s+|new\\s+|old\\s+|obscure\\s+|really\\s+)?${source}`;
    const trail = `${source}\\s+(?:movies?|films?|shows?|series|animes?|documentar(?:y|ies))\\b`;
    const only = `\\b(?:only|just)\\s+${source}`;
    if (new RegExp(lead, 'i').test(lower) || new RegExp(trail, 'i').test(lower) || new RegExp(only, 'i').test(lower)) {
      if (!out.includes(genre)) out.push(genre);
    }
  }
  return out;
}

/** Parses requests for non-English titles, such as "foreign films" or "non-English picks". */
export function parseNonEnglish(text: string): boolean {
  const lower = text.toLowerCase();
  if (/\bno subtitles\b|\bwithout subtitles\b|\b(?:do not|don't|dont) want subtitles\b/.test(lower)) return false;
  return /\bnon[- ]?english\b|\bnot (?:in )?english\b|\bforeign (?:movies?|films?|shows?|series|picks?|cinema|titles?)\b|\bforeign[- ]language\b|\bwith subtitles?\b|\bsubtitled\b|\bin another language\b|\bother[- ]language (?:movies?|films?|shows?|series|picks?|titles?)\b|\binternational (?:movies?|films?|shows?|series|picks?|titles?)\b/i.test(lower);
}

/** Parses requests for lesser-known, well-liked titles. */
export function parseUnpopular(text: string): boolean {
  return /\b(?:not|aren'?t|arent|isn'?t|isnt|ain'?t|aint|never)\s+(?:very\s+|too\s+|that\s+|super\s+|so\s+|as\s+)?(?:popular|mainstream|well[- ]?known|famous|big)\b|\b(?:unpopular|underrated|under[- ]?the[- ]?radar|obscure|hidden gems?|lesser[- ]?known|underseen|deep cuts?|cult classics?|indie gems?)\b/i.test(text);
}

export function parseMoodText(text: string): MoodEntry {
  const trimmed = (text || '').trim();
  if (!trimmed) return { text: '', tags: [] };
  const lower = trimmed.toLowerCase();
  const tags = MOOD_TAGS.filter((tag) => tag.pattern.test(lower)).map((tag) => tag.id);
  const maxRuntime = parseRuntimeLimit(trimmed);
  const excludedGenres = parseExcludedGenres(trimmed);
  const requiredTopics = parseMoodTopics(trimmed);
  const requiredGenres = parseRequiredGenres(trimmed, excludedGenres);
  const unpopular = parseUnpopular(trimmed);
  const nonEnglish = parseNonEnglish(trimmed);
  return {
    text: trimmed,
    tags,
    ...(maxRuntime ? { maxRuntime } : {}),
    ...(excludedGenres.length ? { excludedGenres } : {}),
    ...(requiredTopics.length ? { requiredTopics } : {}),
    ...(requiredGenres.length ? { requiredGenres } : {}),
    ...(unpopular ? { unpopular } : {}),
    ...(nonEnglish ? { nonEnglish } : {}),
  };
}

export function moodFeatures(tags: string[]): string[] {
  const features = new Set<string>();
  for (const tag of tags) {
    const info = MOOD_TAGS.find((t) => t.id === tag);
    info?.features.forEach((f) => features.add(f));
  }
  return [...features];
}

export function moodLabel(tagId: string): string {
  return MOOD_TAGS.find((t) => t.id === tagId)?.label ?? tagId;
}

export function moodTopicLabel(topicId: string): string {
  return MOOD_TOPICS.find((t) => t.id === topicId)?.label ?? topicId;
}

export function moodCueLabels(mood: MoodEntry): string[] {
  const parts = mood.tags.map(moodLabel);
  for (const topic of mood.requiredTopics || []) parts.push(moodTopicLabel(topic));
  for (const genre of mood.requiredGenres || []) parts.push(genre);
  if (mood.unpopular) parts.push('Not mainstream');
  if (mood.nonEnglish) parts.push('Non-English');
  return [...new Set(parts)];
}

export function describeMood(mood: MoodEntry): string {
  const parts = moodCueLabels(mood);
  if (mood.maxRuntime) parts.push(`max ${mood.maxRuntime} min`);
  return parts.join(' · ');
}

export function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
