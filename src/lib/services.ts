import type { Movie, Provider, ProviderMonetization } from '../types';

/** One grouped filter option for every free or ad-supported provider. */
export const FREE_SERVICES_OPTION = 'Free';

/** Major services, in display order. Names are matched through canonicalServiceKey. */
const MAJOR_SERVICE_ORDER = [
  'netflix',
  'primevideo',
  'disney',
  'max',
  'hulu',
  'appletv',
  'paramountplus',
  'peacock',
  'crunchyroll',
  'crave',
  'stan',
  'binge',
  'now',
  'wow',
  'canal',
  'jiohotstar',
  'zee5',
  'unext',
  'globoplay',
];

const SERVICE_KEY_ALIASES: Record<string, string> = {
  amazonprimevideo: 'primevideo',
  primevideo: 'primevideo',
  amazonvideo: 'primevideo',
  disneyplus: 'disney',
  disney: 'disney',
  hbomax: 'max',
  maxamazonchannel: 'max',
  max: 'max',
  paramountplus: 'paramountplus',
  paramount: 'paramountplus',
  paramountplusamazonchannel: 'paramountplus',
  appletvplus: 'appletv',
  appletv: 'appletv',
  apple: 'appletv',
  disneyhotstar: 'jiohotstar',
  hotstar: 'jiohotstar',
  jiohotstar: 'jiohotstar',
  canalplus: 'canal',
  canal: 'canal',
  canalplusamazonchannel: 'canal',
  nowtv: 'now',
  now: 'now',
  wowtv: 'wow',
  wow: 'wow',
  unext: 'unext',
  unextamazonchannel: 'unext',
  crunchyroll: 'crunchyroll',
};

const FREE_SERVICE_NAMES = [
  'Tubi', 'Tubi TV', 'Pluto TV', 'Freevee', 'Amazon Freevee', 'The Roku Channel', 'Roku',
  'Plex', 'Kanopy', 'Hoopla', 'Crackle', 'Popcornflix', 'Vudu', 'Fandango At Home', 'Redbox',
  'FilmRise', 'PBS', 'PBS Kids', 'YouTube Free', 'Samsung TV Plus', 'LG Channels', 'Xumo Play',
  'DistroTV', 'BBC iPlayer', 'ITVX', 'Channel 4', 'My5', 'SBS On Demand', 'ABC iview', '9Now',
  '10 Play', '7plus', 'CBC Gem', 'ARTE', 'ART', 'ZDF', 'ARD', 'TF1+', 'M6+', 'MX Player',
  'Amazon MX Player', 'JioCinema', 'MiniTV', 'TVer', 'ABEMA',
  'S4C Clic', 'STV Player', 'UKTV Play', 'tvo', 'TV5 Unis', 'TV5 Monde+', 'ARD Mediathek',
  'ServusTV On', 'TV Brasil Play', 'Funk', 'Tele Quebec',
];

function serviceKey(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
}

const FREE_SERVICE_KEYS = new Set(FREE_SERVICE_NAMES.map(serviceKey));

// Linear TV channels and networks that are not streaming services.
const TV_CHANNEL_NAMES = new Set([
  'nbc', 'cbs', 'abc', 'fox', 'the cw', 'cw', 'mynetworktv', 'pbs', 'telemundo', 'univision', 'unimas',
  'ion', 'ion television', 'bounce', 'grit', 'cozi tv', 'metv', 'heroes & icons', 'start tv', 'comet',
  'charge!', 'tbd', 'justice network', 'true crime network', 'create', 'world channel', 'bbc', 'bbc one',
  'bbc two', 'bbc three', 'bbc four', 'bbc america', 'itv', 'itv1', 'itv2', 'itvbe', 'channel 4',
  'channel 5', 'five', 's4c', 'cbc', 'ctv', 'global', 'citytv', 'bravo', 'e!', 'usa', 'usa network',
  'syfy', 'oxygen', 'cnbc', 'msnbc', 'fox news', 'fox business', 'cnn', 'hln', 'tbs', 'tnt', 'trutv',
  'turner classic movies', 'tcm', 'mtv', 'vh1', 'bet', 'comedy central', 'paramount network', 'cmt',
  'tv land', 'nickelodeon', 'nick jr.', 'disney channel', 'disney junior', 'disney xd', 'freeform',
  'fx', 'fxx', 'fxm', 'national geographic', 'nat geo', 'amc', 'sundancetv', 'ifc', 'we tv', 'tlc',
  'discovery', 'animal planet', 'science', 'science channel', 'investigation discovery', 'id', 'hgtv',
  'food network', 'cooking channel', 'travel channel', 'destination america', 'diy network', 'a&e',
  'ae', 'history', 'history channel', 'lifetime', 'lifetime movies', 'own', 'magnolia network',
  'cartoon network', 'adult swim', 'boomerang', 'the movie channel', 'tnt sports',
  'youtube tv', 'hulu + live tv', 'sling tv', 'fubotv', 'directv stream', 'philo',
  'bravo tv', 'disneynow', 'fxnow', 'kqed', 'ovation tv', 'thirteen', 'tru tv', 'vice tv', 'weta+',
  '5', 'sky go', 'global tv', '10', 'fetch tv', '3sat', 'kika', 'magenta tv', 'magentatv', 'magenta tv+',
  'tele 5', 'wedo tv', 'molotov tv', 'tata play', 'claro tv+', 'espn', 'espn2', 'espnu',
  'espn news', 'fox sports', 'fox sports 1', 'fox sports 2', 'fs1', 'fs2', 'sky sports', 'sky sport',
  'bein sports', 'eurosport', 'sportdigital',
]);

/**
 * True for real streaming platforms. Excludes linear TV channels, broadcasters,
 * live-TV bundles and add-on channel listings such as "X Amazon Channel".
 */
export function isStreamingServiceName(name: string): boolean {
  if (isFreeServiceName(name)) return true;
  const lower = name.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!lower) return false;
  if (TV_CHANNEL_NAMES.has(lower)) return false;
  if (/\b(amazon|apple tv|roku premium|spectrum|fios|xfinity|cox|optimum|directv|dish|sling)\b.*\bchannel\b/.test(lower)) return false;
  if (/\bchannel\b/.test(lower)) return false;
  if (/\b(network|television|broadcast|broadcasting)\b/.test(lower)) return false;
  if (/\bon demand\b/.test(lower)) return false;
  if (/^(sling tv|justwatch tv)\b/.test(lower)) return false;
  if (/^(espn|fox sports|sky sports?|bein sports|eurosport)(?!\s*plus|\+)/.test(lower)) return false;
  return true;
}

/** Canonical comparison key for provider names and filter selections. */
export function canonicalServiceKey(name: string): string {
  const key = serviceKey(name);
  return SERVICE_KEY_ALIASES[key] || key;
}

/** Kept for compatibility with existing provider matching. */
export function normalizeProviderName(name: string): string {
  return name.toLowerCase().replace(/amazon|plus|\+|channel|network|tv/g, '').replace(/[^a-z0-9]/g, '');
}

export function isFreeServiceName(name: string): boolean {
  return FREE_SERVICE_KEYS.has(serviceKey(name));
}

export function isFreeProvider(provider: Provider): boolean {
  return Boolean(provider.monetization?.some((type) => type === 'free' || type === 'ads')) || isFreeServiceName(provider.name);
}

export function providerMatchesService(provider: Provider, service: string): boolean {
  if (service === FREE_SERVICES_OPTION) return isFreeProvider(provider);
  return canonicalServiceKey(provider.name) === canonicalServiceKey(service);
}

export function providersMatchServices(providers: Provider[], services: string[]): boolean {
  if (!services.length) return true;
  return providers.some((provider) => services.some((service) => providerMatchesService(provider, service)));
}

export function movieMatchesServices(movie: Movie, region: string, services: string[]): boolean {
  if (!services.length) return true;
  const providers = movie.providers?.[region] || movie.providers?.US || [];
  return providersMatchServices(providers, services);
}

function majorRank(name: string): number {
  const index = MAJOR_SERVICE_ORDER.indexOf(canonicalServiceKey(name));
  return index === -1 ? Number.POSITIVE_INFINITY : index;
}

/**
 * All available services, with major services first. Free and ad-supported providers
 * are removed from the list and offered as one grouped "Free" option after the majors.
 */
export function buildServiceOptions(providerNames: string[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of providerNames) {
    const name = raw.trim();
    if (!name || isFreeServiceName(name)) continue;
    if (!isStreamingServiceName(name)) continue;
    const key = canonicalServiceKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  names.sort((a, b) => {
    const rankA = majorRank(a);
    const rankB = majorRank(b);
    if (rankA !== rankB) return rankA - rankB;
    if (rankA !== Number.POSITIVE_INFINITY) return 0;
    return a.localeCompare(b);
  });
  const firstMinor = names.findIndex((name) => majorRank(name) === Number.POSITIVE_INFINITY);
  const insertAt = firstMinor === -1 ? names.length : firstMinor;
  names.splice(insertAt, 0, FREE_SERVICES_OPTION);
  return names;
}

const DEMO_FREE_PROVIDERS: Record<string, string> = {
  US: 'Tubi', GB: 'ITVX', CA: 'CBC Gem', AU: 'ABC iview', DE: 'ARD',
  FR: 'ARTE', IN: 'JioCinema', JP: 'TVer', BR: 'Pluto TV',
};

function hashText(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/** Deterministic sample free provider for demo titles, so the Free filter works without TMDB. */
export function demoFreeProvider(region: string, key: string): Provider | null {
  if (hashText(`${key}:${region}`) % 3 !== 0) return null;
  const monetization: ProviderMonetization[] = ['free', 'ads'];
  return { name: DEMO_FREE_PROVIDERS[region] || 'Tubi', monetization };
}

export function addDemoFreeProvider(movie: Movie, key: string): Movie {
  if (!movie.providers) return movie;
  let changed = false;
  const providers: Record<string, Provider[]> = {};
  for (const [region, list] of Object.entries(movie.providers)) {
    if (list.some((provider) => isFreeProvider(provider))) {
      providers[region] = list;
      continue;
    }
    const free = demoFreeProvider(region, key);
    if (free) {
      providers[region] = [...list, free];
      changed = true;
    } else {
      providers[region] = list;
    }
  }
  return changed ? { ...movie, providers } : movie;
}
