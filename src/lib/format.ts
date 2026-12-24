import type { Movie, Provider } from '../types';

/** Show runtime is per episode, so label it so users are not confused by a 45m show. */
export function formatTitleRuntime(movie: Pick<Movie, 'runtime' | 'kind'> | null | undefined): string {
  if (!movie || !movie.runtime) return '';
  const base = formatRuntime(movie.runtime);
  return movie.kind === 'show' ? `${base} / ep` : base;
}

export function formatRuntime(minutes: number | undefined | null): string {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatLongDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatShortDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function timeAgo(iso: string | undefined): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return formatShortDate(iso);
}

export function initials(name: string | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg,#ff7a9c,#b04a7a)',
  'linear-gradient(135deg,#9b7bff,#5b42c9)',
  'linear-gradient(135deg,#f5c16c,#c17a3e)',
  'linear-gradient(135deg,#74e0c1,#2f8e84)',
  'linear-gradient(135deg,#7bb8ff,#4a5fd0)',
  'linear-gradient(135deg,#ff9a76,#c7515a)',
];

export function avatarGradient(name: string | undefined): string {
  const key = name || '';
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
}

export function firstName(name: string | undefined): string {
  return name?.trim().split(/\s+/)[0] || 'There';
}

const PROVIDER_COLORS: Record<string, string> = {
  'netflix': '#e50914', 'prime video': '#00a8e1', 'max': '#7b2bf9', 'disney+': '#1f6feb',
  'hulu': '#1ce783', 'apple tv+': '#d7d7dd', 'paramount+': '#0064ff', 'peacock': '#f5a623',
  'crave': '#2b6cff', 'stan': '#1e90ff', 'binge': '#ff4b2b', 'now': '#00c2a8', 'wow': '#8c52ff',
  'canal+': '#111111', 'jiohotstar': '#3b82f6', 'zee5': '#8b3dff', 'u-next': '#f2b705', 'globoplay': '#ff4d4d',
};

export function providerColor(name: string): string {
  return PROVIDER_COLORS[name.toLowerCase()] || '#8d8a98';
}

export function providersForRegion(movie: Movie, region: string): Provider[] {
  return movie.providers?.[region] || movie.providers?.US || [];
}

/** Returns the film's TMDB / JustWatch watch page link when it is a valid web URL. */
export function safeWatchUrl(movie: Pick<Movie, 'watchLink'>): string {
  const link = movie.watchLink || '';
  return /^https?:\/\//i.test(link) ? link : '';
}

/** True for a movie or show that has not come out yet. */
export function isUpcomingTitle(movie: Pick<Movie, 'releaseDate' | 'kind' | 'showStatus'>): boolean {
  const status = (movie.showStatus || '').toLowerCase();
  if (movie.kind === 'show' && (status === 'planned' || status === 'in production')) return true;
  if (!movie.releaseDate) return false;
  const date = new Date(movie.releaseDate);
  if (Number.isNaN(date.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date.getTime() > today.getTime();
}

export function movieMetaLine(movie: Movie): string {
  const bits = [String(movie.year)];
  if (movie.runtime) bits.push(formatRuntime(movie.runtime));
  if (movie.genres?.length) bits.push(movie.genres[0]);
  return bits.join(' · ');
}

export function clampText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural || `${singular}s`}`;
}

export function percentage(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

export function joinWithAnd(items: string[]): string {
  if (!items.length) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Absolute link to an app route. Works at the domain root and under a GitHub Pages repo path. */
export function appUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${window.location.origin}${base}${path.replace(/^\/+/, '')}`;
}
