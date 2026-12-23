import type { Couple, JointWatch, MovieSession, SwipeRecord, TasteProfile, UserProfile, NightFilters } from '../types';
import { defaultFilters, emptyTaste, normalizeTaste } from './constants';
import { getSeedMovies } from './seedCatalog';

export const DEMO_SEED_VERSION = 3;
export const DEMO_ACCOUNTS = {
  alex: { id: 'demo-user-alex', email: 'demo.alex@scenemate.app', displayName: 'Alex' },
  sam: { id: 'demo-user-sam', email: 'demo.sam@scenemate.app', displayName: 'Sam' },
};
export const DEMO_PASSWORD = 'scenemate-demo';
export const DEMO_COUPLE_ID = 'demo-couple-001';

function tasteFrom(partial: Partial<TasteProfile>): TasteProfile {
  return normalizeTaste({ ...emptyTaste(), ...partial });
}

export interface DemoSeedResult {
  alex: UserProfile;
  sam: UserProfile;
  couple: Couple;
  sessions: MovieSession[];
}

export function buildDemoSeed(): DemoSeedResult {
  const seedMovies = getSeedMovies();
  const idsByTitles = (titles: string[]): string[] => {
    const out: string[] = [];
    for (const title of titles) {
      const match = seedMovies.find((m) => m.title.toLowerCase() === title.toLowerCase());
      if (match && !out.includes(match.id)) out.push(match.id);
    }
    return out;
  };
  const id = (title: string): string => idsByTitles([title])[0] || '';
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const alexFavorites = ['Inception', 'Interstellar', 'Parasite', 'Blade Runner 2049', 'The Dark Knight', 'Everything Everywhere All at Once'];
  const samFavorites = ['Eternal Sunshine of the Spotless Mind', 'Spirited Away', 'Your Name.', 'Forrest Gump', 'Barbie', 'Howl\'s Moving Castle'];
  const alexRatedRaw: [string, number][] = [
    ['Inception', 5], ['Interstellar', 5], ['Parasite', 5], ['Blade Runner 2049', 5], ['The Dark Knight', 5],
    ['Everything Everywhere All at Once', 5], ['Shutter Island', 4.5], ['The Matrix', 4.5], ['Eternal Sunshine of the Spotless Mind', 4.5],
    ['Whiplash', 4], ['Arrival', 5], ['Se7en', 4.5], ['Memento', 4.5], ['The Prestige', 4.5], ['Dune', 4],
    ['Oppenheimer', 4], ['Oldboy', 4.5], ['Perfect Blue', 4.5], ['The Father', 4], ['La La Land', 3.5],
    ['The Notebook', 2], ['Barbie', 3.5],
  ];
  const samRatedRaw: [string, number][] = [
    ['Eternal Sunshine of the Spotless Mind', 5], ['Spirited Away', 5], ['Your Name.', 5], ['Forrest Gump', 5],
    ['Barbie', 4.5], ['Howl\'s Moving Castle', 5], ['Titanic', 4.5], ['Pride & Prejudice', 5], ['La La Land', 5],
    ['The Notebook', 4.5], ['Everything Everywhere All at Once', 4.5], ['Parasite', 4.5], ['Inception', 4.5],
    ['Coco', 5], ['Inside Out', 4.5], ['Little Women', 4.5], ['Past Lives', 5], ['The Grand Budapest Hotel', 4.5],
    ['Whiplash', 4], ['Arrival', 4], ['Marriage Story', 4], ['The Dark Knight', 3], ['Se7en', 2.5], ['Oldboy', 2.5],
  ];
  const toRated = (entries: [string, number][]) => {
    const out: Record<string, number> = {};
    for (const [title, rating] of entries) {
      const movieId = id(title);
      if (movieId) out[movieId] = rating;
    }
    return out;
  };
  const toIds = (titles: string[]) => idsByTitles(titles);
  const alexRated = toRated(alexRatedRaw);
  const samRated = toRated(samRatedRaw);
  const alexHistoryMovies = toIds(['Shutter Island', 'The Matrix', 'Whiplash', 'Dune', 'Oldboy', 'Se7en', 'La La Land', 'The Notebook']);
  const samHistoryMovies = toIds(['Titanic', 'Pride & Prejudice', 'Coco', 'Inside Out', 'Past Lives', 'Little Women', 'Marriage Story', 'The Dark Knight']);

  const alexHistory: SwipeRecord[] = [
    ...alexHistoryMovies.slice(0, 5).map((movieId, i) => ({ movieId, userId: DEMO_ACCOUNTS.alex.id, decision: 'like' as const, at: now - (12 - i) * day, sessionId: 'demo-history' })),
    { movieId: id('La La Land'), userId: DEMO_ACCOUNTS.alex.id, decision: 'like', at: now - 6 * day },
    { movieId: id('Mamma Mia!'), userId: DEMO_ACCOUNTS.alex.id, decision: 'pass', reason: 'genre', scope: 'permanent', at: now - 6 * day },
  ].filter((s) => s.movieId) as SwipeRecord[];
  const samHistory: SwipeRecord[] = [
    ...samHistoryMovies.slice(0, 5).map((movieId, i) => ({ movieId, userId: DEMO_ACCOUNTS.sam.id, decision: 'like' as const, at: now - (12 - i) * day, sessionId: 'demo-history' })),
    ...toIds(['The Dark Knight', 'Marriage Story']).map((movieId) => ({ movieId, userId: DEMO_ACCOUNTS.sam.id, decision: 'like' as const, at: now - 6 * day })),
  ];

  const alex: UserProfile = {
    id: DEMO_ACCOUNTS.alex.id,
    email: DEMO_ACCOUNTS.alex.email,
    displayName: 'Alex',
    createdAt: new Date(now - 40 * day).toISOString(),
    onboardingComplete: true,
    region: 'US',
    timezone: 'America/New_York',
    taste: tasteFrom({
      favoriteMovies: toIds(alexFavorites),
      favoriteGenres: ['Science Fiction', 'Thriller', 'Drama', 'Mystery', 'Action'],
      favoriteThemes: ['psychological', 'nonlinear', 'twist', 'worldbuilding', 'existential', 'dark'],
      favoriteDirectors: ['Christopher Nolan', 'Denis Villeneuve', 'Bong Joon-ho'].filter(Boolean),
      favoriteActors: ['Leonardo DiCaprio', 'Song Kang-ho'].filter(Boolean),
      emotions: ['tense', 'thoughtful', 'adventurous'],
      pacing: 'balanced',
      lengthPref: 'long',
      decades: [1990, 2000, 2010, 2020],
      languages: ['en', 'ko', 'ja'],
      animation: 'ok',
      anime: 'ok',
      horrorTolerance: 3,
      experimental: 4,
      indieAffinity: 62,
      rated: alexRated,
      watched: Object.keys(alexRated),
      watchlist: toIds(['Dune: Part Two', 'The Batman', 'Tenet', 'Prisoners']),
      dislikedMovies: toIds(['Mamma Mia!']),
      swipeHistory: alexHistory,
    }),
  };

  const sam: UserProfile = {
    id: DEMO_ACCOUNTS.sam.id,
    email: DEMO_ACCOUNTS.sam.email,
    displayName: 'Sam',
    createdAt: new Date(now - 38 * day).toISOString(),
    onboardingComplete: true,
    region: 'US',
    timezone: 'America/Los_Angeles',
    taste: tasteFrom({
      favoriteMovies: toIds(samFavorites),
      favoriteGenres: ['Romance', 'Drama', 'Animation', 'Comedy', 'Fantasy'],
      favoriteThemes: ['relationships', 'emotional', 'character', 'comfort', 'existential', 'comingofage'],
      favoriteDirectors: ['Hayao Miyazaki', 'Greta Gerwig', 'Bong Joon-ho', 'Christopher Nolan'].filter(Boolean),
      favoriteActors: ['Margot Robbie', 'Song Kang-ho', 'Tom Hanks'].filter(Boolean),
      emotions: ['emotional', 'romantic', 'funny', 'thoughtful'],
      pacing: 'balanced',
      lengthPref: 'medium',
      decades: [1990, 2000, 2010, 2020],
      languages: ['en', 'ja', 'ko'],
      animation: 'love',
      anime: 'love',
      horrorTolerance: 1,
      experimental: 3,
      indieAffinity: 56,
      rated: samRated,
      watched: Object.keys(samRated),
      watchlist: toIds(['Past Lives', 'Little Women', 'Coco', 'The Grand Budapest Hotel', 'Your Name.']),
      dislikedMovies: toIds(['The Conjuring', 'Hereditary']),
      swipeHistory: samHistory,
    }),
  };

  const jointWatchedRaw: [string, number, number, number][] = [
    ['Inception', 5, 4.5, 20],
    ['Eternal Sunshine of the Spotless Mind', 4.5, 5, 15],
    ['Parasite', 5, 4.5, 11],
    ['Spirited Away', 4.5, 5, 7],
    ['Everything Everywhere All at Once', 5, 4.5, 4],
    ['The Dark Knight', 5, 3, 24],
  ];
  const jointWatched: JointWatch[] = jointWatchedRaw
    .map(([title, a, b, daysAgo], index) => ({
      movieId: id(title),
      ratingA: a,
      ratingB: b,
      watchedAt: new Date(now - daysAgo * day).toISOString(),
      sessionId: `demo-session-rated-${index + 1}`,
    }))
    .filter((entry) => entry.movieId);

  const couple: Couple = {
    id: DEMO_COUPLE_ID,
    memberIds: [alex.id, sam.id],
    createdAt: new Date(now - 30 * day).toISOString(),
    sharedWatchlist: toIds(['Arrival', 'The Handmaiden', 'Decision to Leave', 'Princess Mononoke', 'The Grand Budapest Hotel', 'Knives Out']),
    jointWatched,
    successful: jointWatched.filter((j) => (j.ratingA || 0) >= 4 && (j.ratingB || 0) >= 4).map((j) => ({
      movieId: j.movieId, at: j.watchedAt, sessionId: j.sessionId,
    })),
  };

  const filters: NightFilters = {
    ...defaultFilters(),
    maxRuntime: 145,
    preferredGenres: ['Science Fiction', 'Thriller', 'Drama', 'Romance'],
    yearFrom: 1995,
  };
  const participants = {
    [alex.id]: { ready: true, mood: { text: 'Something clever with a twist, but not too long', tags: ['twist', 'confusing', 'tense'], maxRuntime: 145 }, lastSeenAt: now - 4 * 60000 },
    [sam.id]: { ready: true, mood: { text: 'Emotional and a little mysterious', tags: ['emotional', 'mystery', 'relationships'], maxRuntime: 145 }, lastSeenAt: now - 3 * 60000 },
  };
  const swipes: SwipeRecord[] = [
    { movieId: id('The Batman'), userId: alex.id, decision: 'like', at: now - 120000, sessionId: 'demo-session-paused' },
    { movieId: id('The Batman'), userId: sam.id, decision: 'maybe', at: now - 100000, sessionId: 'demo-session-paused' },
    { movieId: id('The Notebook'), userId: alex.id, decision: 'pass', reason: 'genre', scope: 'permanent', at: now - 80000, sessionId: 'demo-session-paused' },
    { movieId: id('The Notebook'), userId: sam.id, decision: 'like', at: now - 60000, sessionId: 'demo-session-paused' },
    { movieId: id('Knives Out'), userId: sam.id, decision: 'like', at: now - 40000, sessionId: 'demo-session-paused' },
    { movieId: id('The Grand Budapest Hotel'), userId: sam.id, decision: 'super', at: now - 20000, sessionId: 'demo-session-paused' },
  ].filter((s) => s.movieId) as SwipeRecord[];

  const pastSession = (n: number, title: string, daysAgo: number, host: string): MovieSession => {
    const createdAt = new Date(now - daysAgo * day).toISOString();
    return {
      id: `demo-session-past-${n}`,
      code: `PAST0${n}`,
      hostId: host,
      memberIds: [alex.id, sam.id],
      coupleId: DEMO_COUPLE_ID,
      mode: 'couple',
      status: 'confirmed',
      filters: { ...defaultFilters(), maxRuntime: 150 },
      participants: {
        [alex.id]: { ready: true, mood: { text: '', tags: [] }, lastSeenAt: now - daysAgo * day },
        [sam.id]: { ready: true, mood: { text: '', tags: [] }, lastSeenAt: now - daysAgo * day },
      },
      swipes: [],
      selectedMovieId: id(title),
      alternatives: [],
      shortlist: [],
      confirmations: [alex.id, sam.id],
      createdAt,
      updatedAt: createdAt,
    };
  };

  const sessions: MovieSession[] = [
    {
      id: 'demo-session-paused',
      code: 'DEMO23',
      hostId: alex.id,
      memberIds: [alex.id, sam.id],
      coupleId: DEMO_COUPLE_ID,
      mode: 'couple',
      status: 'swiping',
      filters,
      participants,
      swipes,
      confirmations: [],
      createdAt: new Date(now - 3 * 60000).toISOString(),
      updatedAt: new Date(now - 20000).toISOString(),
    },
    pastSession(1, 'Everything Everywhere All at Once', 4, alex.id),
    pastSession(2, 'Spirited Away', 7, sam.id),
    pastSession(3, 'Parasite', 11, alex.id),
  ];

  return { alex, sam, couple, sessions };
}
