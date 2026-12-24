import type { AuthUser, Couple, MovieSession, SwipeRecord, TasteProfile, UserProfile } from '../types';

export interface SignUpResult {
  user: AuthUser | null;
  needsConfirmation: boolean;
}

export interface UserRealtimeScope {
  coupleId?: string | null;
  partnerId?: string | null;
}

export type PartnerPushEvent = 'invite' | 'room_invite' | 'room_join' | 'night_start' | 'confirmation' | 'watchlist_request' | 'watchlist_response';

export interface PartnerPushPayload {
  event: PartnerPushEvent;
  sessionId?: string;
  coupleId?: string;
  movieId?: string;
  accepted?: boolean;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushSubscriptionInfo {
  endpoint: string;
  createdAt: string;
  updatedAt: string;
}

export interface DataBackend {
  mode: 'demo' | 'cloud';
  init(): Promise<AuthUser | null>;
  onAuthChange(callback: (user: AuthUser | null) => void): () => void;
  signUp(email: string, password: string, displayName: string): Promise<SignUpResult>;
  signIn(email: string, password: string, signal?: AbortSignal): Promise<AuthUser>;
  signOut(): Promise<void>;
  signInDemo?(): Promise<AuthUser>;
  requestPasswordReset(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  updateEmail(email: string): Promise<{ needsConfirmation: boolean }>;
  signOutAll(): Promise<void>;
  deleteAccount(): Promise<void>;
  /** Cloud only: fired when the user opens a password recovery link. */
  onPasswordRecovery?(callback: () => void): () => void;

  getProfile(userId: string): Promise<UserProfile>;
  updateProfile(userId: string, patch: Partial<UserProfile>): Promise<UserProfile>;

  getCoupleForUser(userId: string): Promise<Couple | null>;
  updateCouple(coupleId: string, patch: Partial<Couple>): Promise<Couple>;
  createInvite(userId: string): Promise<string>;
  joinCoupleByCode(userId: string, code: string): Promise<Couple>;

  listSessions(userId: string): Promise<MovieSession[]>;
  getSession(id: string): Promise<MovieSession | null>;
  getSessionByCode(code: string): Promise<MovieSession | null>;
  createSession(session: MovieSession): Promise<MovieSession>;
  updateSession(id: string, patch: Partial<MovieSession>): Promise<MovieSession>;
  /** Host only: delete an unfinished room. Confirmed nights stay in history. */
  deleteSession(sessionId: string, userId: string): Promise<void>;
  /** Update only this user's lastSeenAt, without writing any other participant fields. */
  touchPresence(sessionId: string, userId: string, seenAt: number): Promise<MovieSession | null>;
  /** Join a lobby room from its invite link, connecting the caller to the host as partner when needed. */
  joinSessionByInvite(sessionId: string, userId: string): Promise<MovieSession>;
  addSwipe(sessionId: string, swipe: SwipeRecord & { userId: string }): Promise<MovieSession | null>;
  removeSwipe(sessionId: string, userId: string, movieId: string): Promise<MovieSession | null>;
  /** Same-device nights: save the taste change for the partner whose turn it was. */
  syncSameDeviceTaste(sessionId: string, userId: string, taste: TasteProfile): Promise<void>;

  subscribeSession(sessionId: string, callback: () => void): () => void;
  /** Called when couple, partner, or session lists may have changed. */
  subscribeUser(userId: string, callback: () => void, scope?: UserRealtimeScope): () => void;

  /** Cloud only: save this browser's Web Push subscription for the signed-in user. */
  savePushSubscription?(subscription: PushSubscriptionPayload): Promise<void>;
  deletePushSubscription?(endpoint: string): Promise<void>;
  /** Cloud only: list this user's notification devices for data export. */
  listPushSubscriptions?(userId: string): Promise<PushSubscriptionInfo[]>;
  /** Cloud only: ask the push function to notify the other movie-night or couple member. */
  sendPartnerNotification?(payload: PartnerPushPayload): Promise<void>;
}

export function makeId(prefix = ''): string {
  return `${prefix}${makeUuid()}`;
}

/** Returns a UUID v4 string for tables whose primary key is a Postgres uuid (for example sessions.id). */
export function makeUuid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when a string is a hyphenated UUID accepted by Postgres uuid columns. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/** New movie-night sessions use a UUID because Supabase stores sessions.id as uuid. */
export function makeSessionId(): string {
  return makeUuid();
}

export function makeRoomCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const c = globalThis.crypto as Crypto | undefined;
  const values = new Uint32Array(length);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(values);
  for (let i = 0; i < length; i++) {
    const n = values[i] || Math.floor(Math.random() * 1e9);
    out += alphabet[n % alphabet.length];
  }
  return out;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateCredentials(email: string, password: string, displayName?: string): void {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Enter a valid email address.');
  if (password.length < 6) throw new Error('Use a password with at least 6 characters.');
  if (displayName !== undefined && displayName.trim().length < 2) throw new Error('Tell us your name (at least 2 characters).');
}
