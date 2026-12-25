import type { EvaluationLog } from './lib/evaluation';

export type Decision = 'like' | 'pass' | 'super' | 'maybe' | 'watched' | 'in_progress' | 'never' | 'save';
export type RejectReason =
  | 'too_long'
  | 'wrong_mood'
  | 'genre'
  | 'seen'
  | 'too_scary'
  | 'too_slow'
  | 'premise'
  | 'other';
export type ReasonScope = 'session' | 'permanent';
export type ContentLevel = 'any' | 'no_horror' | 'family';
export type SessionMode = 'couple' | 'solo' | 'same_device';
export type SessionStatus = 'lobby' | 'swiping' | 'ready' | 'revealed' | 'confirmed' | 'needs_choice';
export type Pacing = 'slow' | 'balanced' | 'fast' | 'any';
export type LengthPref = 'short' | 'medium' | 'long' | 'any';
export type AffinityLevel = 'love' | 'ok' | 'avoid';
export type MediaKind = 'movie' | 'show';

export type ProviderMonetization = 'flatrate' | 'free' | 'ads' | 'rent' | 'buy';

export interface Provider {
  name: string;
  logoPath?: string;
  /** How TMDB lists this provider for the title. Empty for sample demo providers. */
  monetization?: ProviderMonetization[];
}

export interface CastCreditRef {
  id: number;
  name: string;
  character?: string;
}

export interface CrewCreditRef {
  id: number;
  name: string;
  job: string;
}

export interface Movie {
  id: string;
  /** Movies are the default. Shows use the same model so rating, swiping and history work the same way. */
  kind?: MediaKind;
  tmdbId?: number;
  title: string;
  originalTitle?: string;
  year: number;
  releaseDate: string;
  runtime: number;
  genres: string[];
  keywords: string[];
  overview: string;
  tagline?: string;
  voteAverage: number;
  voteCount: number;
  audienceScore?: number | null;
  popularity: number;
  posterPath: string;
  backdropPath: string;
  originalLanguage: string;
  spokenLanguages?: string[];
  director?: string;
  directors?: string[];
  cast?: string[];
  writers?: string[];
  /** TMDB people for cast names, used to open person detail pages. */
  castCredits?: CastCreditRef[];
  /** TMDB people for directors, creators and writers, used to open person detail pages. */
  crewCredits?: CrewCreditRef[];
  contentRating?: string | null;
  trailerKey?: string;
  providers?: Record<string, Provider[]>;
  /** Region watch page from TMDB / JustWatch for this film. */
  watchLink?: string;
  /** When the live watch provider data for this film was last fetched. */
  providersUpdatedAt?: string;
  /** Show only: number of seasons. */
  seasons?: number;
  /** Show only: network or streaming home. */
  network?: string;
  /** Show only: Returning Series, Ended, etc. */
  showStatus?: string;
  source?: 'seed' | 'tmdb' | 'tvmaze';
}

export interface SwipeRecord {
  movieId: string;
  userId?: string;
  decision: Decision;
  reason?: RejectReason;
  scope?: ReasonScope;
  at: number;
  sessionId?: string;
}

export interface ImportedDiaryEntry {
  movieId: string;
  date: string;
  rating?: number;
  rewatch: boolean;
}

export interface MovieReview {
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface TasteProfile {
  favoriteMovies: string[];
  favoriteGenres: string[];
  favoriteThemes: string[];
  favoritePeople: string[];
  favoriteDirectors: string[];
  favoriteActors: string[];
  emotions: string[];
  pacing: Pacing;
  lengthPref: LengthPref;
  decades: number[];
  languages: string[];
  animation: AffinityLevel;
  anime: AffinityLevel;
  horrorTolerance: number;
  experimental: number;
  indieAffinity: number;
  rated: Record<string, number>;
  /** Written reviews keyed by movie id. */
  reviews?: Record<string, MovieReview>;
  watched: string[];
  inProgress: string[];
  dislikedMovies: string[];
  watchlist: string[];
  /** Titles the user wants to watch when they come out, newest save first. */
  upcomingWatchlist?: string[];
  /** Personal watchlist titles saved as priority for the next solo night, in display order. */
  priorityWatchlist?: string[];
  swipeHistory: SwipeRecord[];
  /** History-only data from the last Letterboxd import. */
  letterboxd?: {
    importedAt: string;
    diary: ImportedDiaryEntry[];
    reviewCount: number;
    /** True when this import saved review text. Older imports only saved a count. */
    reviewsSaved?: boolean;
  };
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  onboardingComplete: boolean;
  region: string;
  /** Browser IANA time zone, used to show scheduled nights in each partner's local time. */
  timezone?: string;
  /** Opt-in consent for anonymous session evaluation logs. Defaults to false. */
  evaluationConsent?: boolean;
  taste: TasteProfile;
}

export interface JointWatch {
  movieId: string;
  watchedAt: string;
  ratingA?: number;
  ratingB?: number;
  sessionId?: string;
}

export interface SharedWatchlistRequest {
  /** User who asked to add this title to the shared watchlist. */
  by: string;
  at: string;
  /** True when the requester wants this title as a priority for the next night. */
  priority?: boolean;
}

export interface SharedWatchlistResponse {
  /** User who accepted or denied the request. */
  by: string;
  accepted: boolean;
  at: string;
}

export interface Couple {
  id: string;
  memberIds: string[];
  createdAt: string;
  sharedWatchlist: string[];
  /** Shared watchlist titles saved as a priority for the next night. */
  priorityWatchlist?: string[];
  /** Which user added each shared watchlist title, keyed by movie id. */
  sharedAddedBy?: Record<string, string>;
  /** Pending requests to add a title to the shared watchlist, keyed by movie id. */
  sharedRequests?: Record<string, SharedWatchlistRequest>;
  /** Answers to share requests, keyed by movie id, until the requester dismisses them. */
  sharedResponses?: Record<string, SharedWatchlistResponse>;
  jointWatched: JointWatch[];
  successful: { movieId: string; at: string; sessionId?: string }[];
}

export interface NightFilters {
  /** What this night picks. Missing means movie so older sessions keep working. */
  kind?: MediaKind;
  maxRuntime: number;
  services: string[];
  preferredGenres: string[];
  excludedGenres: string[];
  yearFrom: number;
  yearTo: number;
  language: string;
  content: ContentLevel;
  allowRewatches: boolean;
  exploration?: number;
}

export interface MoodRequirement {
  requiredTopics?: string[];
  requiredGenres?: string[];
  nonEnglish?: boolean;
}

export interface MoodEntry {
  text: string;
  tags: string[];
  maxRuntime?: number;
  /** Genres excluded by the mood note for this session only. */
  excludedGenres?: string[];
  /** Genres the mood asks for directly, such as "a horror movie". */
  requiredGenres?: string[];
  /** Topic ids the mood asks for directly, such as "christmas" or "isekai". */
  requiredTopics?: string[];
  /** True when the mood asks for lesser-known, well-liked titles. */
  unpopular?: boolean;
  /** True when the mood asks for titles that are not in English. */
  nonEnglish?: boolean;
  /** One hard requirement set per partner. A pick must meet all sets unless they conflict. */
  requirementGroups?: MoodRequirement[];
}

export interface ParticipantState {
  ready: boolean;
  mood: MoodEntry;
  lastSeenAt: number;
  online?: boolean;
}

export interface ConfidenceComponents {
  overall: number;
  strong: boolean;
  profileDepth: number;
  sessionEvidence: number;
  mutualFit: number;
  fairness: number;
  topMargin: number;
  consistency: number;
  candidatePool: number;
  explicitMatch: number;
}

export interface UserFit {
  score: number;
  raw: number;
  confidence: number;
  matches: { feature: string; label: string; value: number }[];
}

export interface ScoreParts {
  session: number;
  tasteA: number;
  tasteB: number;
  couple: number;
  mood: number;
  discovery: number;
}

export interface CandidateScore {
  movieId: string;
  score: number;
  baseScore: number;
  parts: ScoreParts;
  tasteA: number;
  tasteB: number;
  fairnessPenalty: number;
  confidence: number;
  topSharedFeatures: string[];
  individual: { a: UserFit; b: UserFit };
}

export interface SessionResult {
  movieId: string;
  /** Original engine top pick. Remains set when the user chooses an alternative. */
  topPickId?: string;
  /** Fairness penalty applied to the original top pick. */
  fairnessPenalty?: number;
  alternatives: string[];
  shortlist: string[];
  confidence: ConfidenceComponents;
  reasons: string[];
  sharedInterests: string[];
  bridge: string;
  individual: { a: UserFit; b: UserFit };
  swipesA: number;
  swipesB: number;
  computedAt: number;
  strong: boolean;
  /** True when the room was closed by saving the pick as a priority for next night. */
  closedByPriority?: boolean;
}

export interface MovieSession {
  id: string;
  code: string;
  hostId: string;
  memberIds: string[];
  coupleId?: string | null;
  mode: SessionMode;
  status: SessionStatus;
  filters: NightFilters;
  participants: Record<string, ParticipantState>;
  swipes: SwipeRecord[];
  catalog?: Movie[];
  selectedMovieId?: string;
  alternatives?: string[];
  shortlist?: string[];
  result?: SessionResult;
  confirmations: string[];
  surprise?: boolean;
  /** Swipe count at the moment the room was reopened with Continue swiping. */
  reopenedAtSwipes?: number;
  /** Optional per-session overrides for the scoring weights. */
  weights?: Partial<EngineWeights>;
  /** Optional planned date and time, stored as an ISO UTC timestamp. */
  scheduledFor?: string;
  scheduledBy?: string;
  /** IANA time zone of each member when the night was scheduled. */
  scheduledTimeZones?: Record<string, string>;
  /** Number of swipes undone in this room. Used by evaluation metrics. */
  undoCount?: number;
  /** Anonymous evaluation snapshot, stored only when every member has opted in. */
  evaluationLog?: EvaluationLog;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AppNotification {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'error';
}

export interface UserModel {
  affinity: Record<string, number>;
  positiveCentroid: number[];
  negativeCentroid: number[];
  confidence: number;
  evidence: number;
  topFeatures: { feature: string; value: number }[];
}

export interface CoupleModel {
  affinity: Record<string, number>;
  positiveCentroid: number[];
  negativeCentroid: number[];
  confidence: number;
  jointLikedIds: string[];
  jointDislikedIds: string[];
}

export interface SessionModel {
  affinity: Record<string, number>;
  positiveCentroid: number[];
  negativeCentroid: number[];
  confidence: number;
  swipes: number;
  likeRate: number;
  explicitBothLikedIds: string[];
  passedByBothIds: string[];
  swipesByUser: Record<string, number>;
  likedIdsByUser: Record<string, string[]>;
}

export interface EngineWeights {
  session: number;
  userA: number;
  userB: number;
  couple: number;
  mood: number;
  discovery: number;
}
