import type { MoodEntry } from '../types';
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

export function parseMoodText(text: string): MoodEntry {
  const trimmed = (text || '').trim();
  if (!trimmed) return { text: '', tags: [] };
  const lower = trimmed.toLowerCase();
  const tags = MOOD_TAGS.filter((tag) => tag.pattern.test(lower)).map((tag) => tag.id);
  const maxRuntime = parseRuntimeLimit(trimmed);
  const excludedGenres = parseExcludedGenres(trimmed);
  return {
    text: trimmed,
    tags,
    ...(maxRuntime ? { maxRuntime } : {}),
    ...(excludedGenres.length ? { excludedGenres } : {}),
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

export function describeMood(mood: MoodEntry): string {
  const parts = mood.tags.map(moodLabel);
  if (mood.maxRuntime) parts.push(`max ${mood.maxRuntime} min`);
  return parts.join(' · ');
}

export function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
