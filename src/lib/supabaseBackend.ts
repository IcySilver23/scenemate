import type { AuthUser, Couple, MovieSession, SharedWatchlistRequest, SharedWatchlistResponse, SwipeRecord, UserProfile } from '../types';
import { normalizeTaste } from './constants';
import { getSupabase } from './supabase';
import { isUuid, makeRoomCode, makeUuid, normalizeEmail, validateCredentials, type DataBackend, type PartnerPushPayload, type PushSubscriptionPayload, type SignUpResult } from './backend';
import { isExpiredSession } from './roomCleanup';

/* eslint-disable @typescript-eslint/no-explicit-any */

const INVALID_SESSION_MESSAGE = 'This room link is not valid. Ask your partner to share a new room link.';

function assertSessionId(sessionId: string): string {
  if (!isUuid(sessionId)) throw new Error(INVALID_SESSION_MESSAGE);
  return sessionId;
}

function toAuthUser(user: any): AuthUser {
  return {
    id: user.id,
    email: user.email || '',
    displayName: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Movie fan',
  };
}

function rowToProfile(row: any): UserProfile {
  return {
    id: row.id,
    email: row.email || '',
    displayName: row.display_name || 'Movie fan',
    createdAt: row.created_at,
    onboardingComplete: Boolean(row.onboarding_complete),
    region: row.region || 'US',
    timezone: row.timezone || undefined,
    evaluationConsent: Boolean(row.evaluation_consent),
    taste: normalizeTaste(row.taste),
  };
}

const PRIORITY_WATCHLIST_PREFIX = 'priority:';
const ADDED_BY_PREFIX = 'by:';
const REQUEST_PREFIX = 'req:';
const PRIORITY_REQUEST_PREFIX = 'reqp:';
const RESPONSE_PREFIX = 'res:';

function encodeSharedWatchlist(
  shared: string[],
  priority: string[],
  addedBy: Record<string, string> = {},
  requests: Record<string, SharedWatchlistRequest> = {},
  responses: Record<string, SharedWatchlistResponse> = {},
): string[] {
  const prioritySet = new Set(priority);
  return [
    ...priority.map((id) => `${PRIORITY_WATCHLIST_PREFIX}${id}`),
    ...shared.filter((id) => !prioritySet.has(id)),
    ...Object.entries(addedBy).filter(([id, uid]) => Boolean(id) && Boolean(uid)).map(([id, uid]) => `${ADDED_BY_PREFIX}${uid}:${id}`),
    ...Object.entries(requests)
      .filter(([id, req]) => Boolean(id) && Boolean(req?.by))
      .map(([id, req]) => `${req.priority ? PRIORITY_REQUEST_PREFIX : REQUEST_PREFIX}${req.by}:${Date.parse(req.at) || Date.now()}:${id}`),
    ...Object.entries(responses)
      .filter(([id, res]) => Boolean(id) && Boolean(res?.by))
      .map(([id, res]) => `${RESPONSE_PREFIX}${res.by}:${res.accepted ? '1' : '0'}:${Date.parse(res.at) || Date.now()}:${id}`),
  ];
}

function rowToCouple(row: any): Couple {
  const stored: unknown[] = Array.isArray(row.shared_watchlist) ? row.shared_watchlist : [];
  const sharedWatchlist: string[] = [];
  const priorityWatchlist: string[] = [];
  const sharedAddedBy: Record<string, string> = {};
  const sharedRequests: Record<string, SharedWatchlistRequest> = {};
  const sharedResponses: Record<string, SharedWatchlistResponse> = {};
  for (const value of stored) {
    if (typeof value !== 'string') continue;
    if (value.startsWith(PRIORITY_WATCHLIST_PREFIX)) priorityWatchlist.push(value.slice(PRIORITY_WATCHLIST_PREFIX.length));
    else if (value.startsWith(REQUEST_PREFIX) || value.startsWith(PRIORITY_REQUEST_PREFIX)) {
      const priority = value.startsWith(PRIORITY_REQUEST_PREFIX);
      const rest = value.slice((priority ? PRIORITY_REQUEST_PREFIX : REQUEST_PREFIX).length);
      const uidSep = rest.indexOf(':');
      const atSep = uidSep > 0 ? rest.indexOf(':', uidSep + 1) : -1;
      if (uidSep > 0 && atSep > uidSep) {
        const uid = rest.slice(0, uidSep);
        const atMs = Number(rest.slice(uidSep + 1, atSep));
        const movieId = rest.slice(atSep + 1);
        if (uid && movieId) sharedRequests[movieId] = {
          by: uid,
          at: new Date(Number.isFinite(atMs) && atMs > 0 ? atMs : Date.now()).toISOString(),
          ...(priority ? { priority: true } : {}),
        };
      }
    } else if (value.startsWith(RESPONSE_PREFIX)) {
      const rest = value.slice(RESPONSE_PREFIX.length);
      const uidSep = rest.indexOf(':');
      const flagSep = uidSep > 0 ? rest.indexOf(':', uidSep + 1) : -1;
      const atSep = flagSep > 0 ? rest.indexOf(':', flagSep + 1) : -1;
      if (uidSep > 0 && flagSep > uidSep && atSep > flagSep) {
        const uid = rest.slice(0, uidSep);
        const accepted = rest.slice(uidSep + 1, flagSep) === '1';
        const atMs = Number(rest.slice(flagSep + 1, atSep));
        const movieId = rest.slice(atSep + 1);
        if (uid && movieId) sharedResponses[movieId] = {
          by: uid,
          accepted,
          at: new Date(Number.isFinite(atMs) && atMs > 0 ? atMs : Date.now()).toISOString(),
        };
      }
    } else if (value.startsWith(ADDED_BY_PREFIX)) {
      const rest = value.slice(ADDED_BY_PREFIX.length);
      const sep = rest.indexOf(':');
      if (sep > 0) {
        const uid = rest.slice(0, sep);
        const movieId = rest.slice(sep + 1);
        if (uid && movieId) sharedAddedBy[movieId] = uid;
      }
    } else sharedWatchlist.push(value);
  }
  return {
    id: row.id,
    memberIds: [row.member_a, row.member_b].filter(Boolean),
    createdAt: row.created_at,
    sharedWatchlist,
    priorityWatchlist,
    sharedAddedBy,
    sharedRequests,
    sharedResponses,
    jointWatched: row.joint_watched || [],
    successful: row.successful || [],
  };
}

function rowToSession(row: any): MovieSession {
  return {
    id: row.id,
    code: row.code,
    hostId: row.host_id,
    memberIds: row.member_ids || [],
    coupleId: row.couple_id || null,
    mode: row.mode,
    status: row.status,
    filters: row.filters,
    participants: row.participants || {},
    swipes: row.swipes || [],
    catalog: row.catalog || undefined,
    selectedMovieId: row.selected_movie_id || undefined,
    alternatives: row.alternatives || undefined,
    shortlist: row.shortlist || undefined,
    result: row.result || undefined,
    confirmations: row.confirmations || [],
    surprise: Boolean(row.surprise),
    weights: row.weights || undefined,
    reopenedAtSwipes: row.reopened_at_swipes ?? undefined,
    undoCount: row.undo_count ?? 0,
    evaluationLog: row.evaluation_log || undefined,
    scheduledFor: row.scheduled_for || undefined,
    scheduledBy: row.scheduled_by || undefined,
    scheduledTimeZones: row.scheduled_time_zones || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sessionToRow(session: MovieSession): Record<string, unknown> {
  return {
    id: session.id,
    code: session.code,
    host_id: session.hostId,
    couple_id: session.coupleId || null,
    member_ids: session.memberIds,
    mode: session.mode,
    status: session.status,
    filters: session.filters,
    participants: session.participants,
    swipes: session.swipes,
    catalog: session.catalog || null,
    selected_movie_id: session.selectedMovieId || null,
    alternatives: session.alternatives || [],
    shortlist: session.shortlist || [],
    result: session.result || null,
    confirmations: session.confirmations,
    surprise: Boolean(session.surprise),
    weights: session.weights || null,
    reopened_at_swipes: session.reopenedAtSwipes ?? null,
    undo_count: session.undoCount ?? 0,
    evaluation_log: session.evaluationLog || null,
    scheduled_for: session.scheduledFor || null,
    scheduled_by: session.scheduledBy || null,
    scheduled_time_zones: session.scheduledTimeZones || {},
    created_at: session.createdAt,
    updated_at: session.updatedAt,
  };
}

function patchToRow(patch: Partial<MovieSession>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  const map: Record<string, string> = {
    hostId: 'host_id', coupleId: 'couple_id', memberIds: 'member_ids', status: 'status', filters: 'filters',
    participants: 'participants', swipes: 'swipes', catalog: 'catalog', selectedMovieId: 'selected_movie_id',
    alternatives: 'alternatives', shortlist: 'shortlist', result: 'result', confirmations: 'confirmations',
    surprise: 'surprise', weights: 'weights', code: 'code', mode: 'mode', reopenedAtSwipes: 'reopened_at_swipes',
    undoCount: 'undo_count', evaluationLog: 'evaluation_log',
    scheduledFor: 'scheduled_for', scheduledBy: 'scheduled_by', scheduledTimeZones: 'scheduled_time_zones',
  };
  for (const key of Object.keys(patch) as (keyof MovieSession)[]) {
    const column = map[key as string];
    if (!column) continue;
    const value = (patch as any)[key];
    if (['catalog', 'selectedMovieId', 'result', 'weights', 'coupleId', 'scheduledFor', 'scheduledBy', 'evaluationLog'].includes(key as string)) row[column] = value ?? null;
    else row[column] = value;
  }
  return row;
}

export function createSupabaseBackend(): DataBackend {
  const sb = () => getSupabase();

  async function ensureProfile(user: any, fallbackName?: string): Promise<UserProfile> {
    const existing = await sb().from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (existing.data) return rowToProfile(existing.data);
    const displayName = fallbackName || user.user_metadata?.display_name || user.email?.split('@')[0] || 'Movie fan';
    const inserted = await sb().from('profiles').upsert({
      id: user.id,
      email: user.email || '',
      display_name: displayName,
      onboarding_complete: false,
      region: 'US',
      taste: {},
    }).select('*').single();
    if (inserted.error) throw new Error(inserted.error.message);
    return rowToProfile(inserted.data);
  }

  const backend: DataBackend = {
    mode: 'cloud',

    async init() {
      const { data } = await sb().auth.getSession();
      return data.session?.user ? toAuthUser(data.session.user) : null;
    },

    onAuthChange(callback) {
      let active = true;
      const { data } = sb().auth.onAuthStateChange((event, session) => {
        let next: AuthUser | null | undefined;
        if (event === 'SIGNED_OUT') next = null;
        else if (session?.user) next = toAuthUser(session.user);
        if (next === undefined) return;
        // Supabase holds its auth lock during this callback. Defer app work so
        // profile and session queries do not deadlock the sign-in button.
        setTimeout(() => { if (active) callback(next as AuthUser | null); }, 0);
      });
      return () => { active = false; data.subscription.unsubscribe(); };
    },

    async signUp(email: string, password: string, displayName: string): Promise<SignUpResult> {
      validateCredentials(email, password, displayName);
      const { data, error } = await sb().auth.signUp({
        email: normalizeEmail(email),
        password,
        options: { data: { display_name: displayName.trim() } },
      });
      if (error) throw new Error(error.message);
      if (!data.session || !data.user) return { user: null, needsConfirmation: true };
      await ensureProfile(data.user, displayName.trim());
      return { user: toAuthUser(data.user), needsConfirmation: false };
    },

    async signIn(email: string, password: string, signal?: AbortSignal): Promise<AuthUser> {
      if (!email.trim() || !password) throw new Error('Enter your email and password.');
      const { data, error } = await sb().auth.signInWithPassword({ email: normalizeEmail(email), password });
      if (error) throw new Error(error.message.includes('Invalid login') ? 'Email or password is not correct.' : error.message);
      if (!data.user) throw new Error('Sign in failed. Try again.');
      if (signal?.aborted) {
        await sb().auth.signOut().catch(() => undefined);
        throw new Error('Sign in was cancelled.');
      }
      await ensureProfile(data.user);
      if (signal?.aborted) {
        await sb().auth.signOut().catch(() => undefined);
        throw new Error('Sign in was cancelled.');
      }
      return toAuthUser(data.user);
    },

    async signOut() {
      const { error } = await sb().auth.signOut();
      if (error) throw new Error(error.message);
    },

    onPasswordRecovery(callback) {
      let active = true;
      const { data } = sb().auth.onAuthStateChange((event) => {
        if (event !== 'PASSWORD_RECOVERY') return;
        setTimeout(() => { if (active) callback(); }, 0);
      });
      return () => { active = false; data.subscription.unsubscribe(); };
    },

    async requestPasswordReset(email) {
      const clean = normalizeEmail(email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('Enter a valid email address.');
      const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}reset-password`;
      const { error } = await sb().auth.resetPasswordForEmail(clean, { redirectTo });
      if (error) throw new Error(error.message);
    },

    async updatePassword(password) {
      if (password.length < 6) throw new Error('Use a password with at least 6 characters.');
      const { error } = await sb().auth.updateUser({ password });
      if (error) throw new Error(error.message);
    },

    async updateEmail(email) {
      const clean = normalizeEmail(email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('Enter a valid email address.');
      const { data, error } = await sb().auth.updateUser({ email: clean });
      if (error) throw new Error(error.message);
      const needsConfirmation = Boolean(data.user && data.user.email !== clean);
      if (!needsConfirmation && data.user) {
        await sb().from('profiles').update({ email: clean, updated_at: new Date().toISOString() }).eq('id', data.user.id);
      }
      return { needsConfirmation };
    },

    async signOutAll() {
      const { error } = await sb().auth.signOut({ scope: 'global' });
      if (error) throw new Error(error.message);
    },

    async deleteAccount() {
      const { error } = await sb().rpc('delete_my_account');
      if (error) throw new Error(error.message);
      await sb().auth.signOut();
    },

    async getProfile(userId) {
      const { data, error } = await sb().from('profiles').select('*').eq('id', userId).maybeSingle();
      if (error) throw new Error(error.message);
      if (data) return rowToProfile(data);
      const { data: authData } = await sb().auth.getUser();
      if (!authData.user) throw new Error('Profile not found. Sign in again.');
      return ensureProfile(authData.user);
    },

    async updateProfile(userId, patch) {
      const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (patch.displayName !== undefined) row.display_name = patch.displayName.trim();
      if (patch.onboardingComplete !== undefined) row.onboarding_complete = patch.onboardingComplete;
      if (patch.region !== undefined) row.region = patch.region;
      if (patch.timezone !== undefined) row.timezone = patch.timezone;
      if (patch.evaluationConsent !== undefined) row.evaluation_consent = Boolean(patch.evaluationConsent);
      if (patch.taste !== undefined) row.taste = normalizeTaste(patch.taste);
      if (patch.email !== undefined) row.email = normalizeEmail(patch.email);
      const { data, error } = await sb().from('profiles').update(row).eq('id', userId).select('*').single();
      if (error) throw new Error(error.message);
      return rowToProfile(data);
    },

    async getCoupleForUser(userId) {
      const { data, error } = await sb().from('couples').select('*')
        .or(`member_a.eq.${userId},member_b.eq.${userId}`).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? rowToCouple(data) : null;
    },

    async updateCouple(coupleId, patch) {
      const row: Record<string, unknown> = {};
      if (patch.sharedWatchlist !== undefined || patch.priorityWatchlist !== undefined || patch.sharedAddedBy !== undefined || patch.sharedRequests !== undefined || patch.sharedResponses !== undefined) {
        row.shared_watchlist = encodeSharedWatchlist(patch.sharedWatchlist ?? [], patch.priorityWatchlist ?? [], patch.sharedAddedBy ?? {}, patch.sharedRequests ?? {}, patch.sharedResponses ?? {});
      }
      if (patch.jointWatched !== undefined) row.joint_watched = patch.jointWatched;
      if (patch.successful !== undefined) row.successful = patch.successful;
      const { data, error } = await sb().from('couples').update(row).eq('id', coupleId).select('*').single();
      if (error) throw new Error(error.message);
      return rowToCouple(data);
    },

    async createInvite(userId) {
      let couple = await backend.getCoupleForUser(userId);
      if (couple && couple.memberIds.length >= 2) throw new Error('You already have a partner connected.');
      if (!couple) {
        const { data, error } = await sb().from('couples').insert({ member_a: userId, created_by: userId }).select('*').single();
        if (error) throw new Error(error.message);
        couple = rowToCouple(data);
      }
      await sb().from('couple_invites').delete().eq('couple_id', couple.id).eq('inviter_id', userId);
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = makeRoomCode();
        const { error } = await sb().from('couple_invites').insert({
          code, couple_id: couple.id, inviter_id: userId,
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        });
        if (!error) return code;
        if (!/duplicate|unique/i.test(error.message)) throw new Error(error.message);
      }
      throw new Error('Could not create an invite code. Try again.');
    },

    async joinCoupleByCode(_userId, code) {
      const clean = code.trim().toUpperCase();
      if (clean.length < 4) throw new Error('Enter the full invite code.');
      const { error } = await sb().rpc('join_couple_with_code', { p_code: clean });
      if (error) {
        const message = error.message.includes('own invite') ? 'That is your own invite code. Ask your partner for theirs.'
          : error.message.includes('already been used') ? 'This invite code has already been used.'
          : error.message.includes('already have a partner') ? 'You already have a partner connected.'
          : error.message.includes('not valid') || error.message.includes('expired') ? 'That invite code is not valid or has expired.'
          : error.message;
        throw new Error(message);
      }
      const couple = await backend.getCoupleForUser(_userId);
      if (!couple) throw new Error('Could not load your couple profile.');
      return couple;
    },

    async listSessions(_userId) {
      const { data, error } = await sb().from('sessions').select('*').order('updated_at', { ascending: false }).limit(60);
      if (error) throw new Error(error.message);
      return (data || []).map(rowToSession).filter((session) => isUuid(session.id) && !isExpiredSession(session));
    },

    async getSession(id) {
      // Old local demo rooms used night-... IDs. They are not valid Supabase uuid values.
      if (!isUuid(id)) return null;
      const { data, error } = await sb().from('sessions').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const session = rowToSession(data);
      return isExpiredSession(session) ? null : session;
    },

    async getSessionByCode(code) {
      const clean = code.trim().toUpperCase();
      if (!clean) return null;
      const { data, error } = await sb().from('sessions').select('*').eq('code', clean).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const session = rowToSession(data);
      return isExpiredSession(session) ? null : session;
    },

    async createSession(session) {
      // Repair an old cached room ID instead of sending invalid text to a Postgres uuid column.
      const safeSession = isUuid(session.id) ? session : { ...session, id: makeUuid() };
      const { data, error } = await sb().from('sessions').insert(sessionToRow(safeSession)).select('*').single();
      if (error) throw new Error(error.message);
      return rowToSession(data);
    },

    async updateSession(id, patch) {
      assertSessionId(id);
      const row = patchToRow(patch);
      row.updated_at = patch.updatedAt || new Date().toISOString();
      const { data, error } = await sb().from('sessions').update(row).eq('id', id).select('*').single();
      if (error) throw new Error(error.message);
      return rowToSession(data);
    },

    async deleteSession(sessionId, _userId) {
      assertSessionId(sessionId);
      const { error } = await sb().rpc('delete_session', { p_session_id: sessionId });
      if (error) {
        const message = error.message.includes('host') ? 'Only the host can delete this room.'
          : error.message.includes('confirmed') ? 'Completed nights stay in your history.'
          : error.message.includes('expired') ? 'This room has expired.'
          : error.message;
        throw new Error(message);
      }
    },

    async touchPresence(sessionId, userId, seenAt) {
      if (!isUuid(sessionId)) return null;
      const { error } = await sb().rpc('session_touch_presence', { p_session_id: sessionId, p_user_id: userId, p_seen_at: seenAt });
      if (error) throw new Error(error.message);
      return backend.getSession(sessionId);
    },

    async joinSessionByInvite(sessionId, _userId) {
      assertSessionId(sessionId);
      const { error } = await sb().rpc('join_session_by_invite', { p_session_id: sessionId });
      if (error) {
        const message = error.message.includes('expired') ? 'This room has expired.' : error.message;
        throw new Error(message);
      }
      const session = await backend.getSession(sessionId);
      if (!session) throw new Error('Could not load this night after joining.');
      return session;
    },

    async addSwipe(sessionId, swipe: SwipeRecord & { userId: string }) {
      assertSessionId(sessionId);
      const { error } = await sb().rpc('session_add_swipe', { p_session_id: sessionId, p_swipe: swipe });
      if (error) throw new Error(error.message);
      return backend.getSession(sessionId);
    },

    async removeSwipe(sessionId, userId, movieId) {
      assertSessionId(sessionId);
      const { error } = await sb().rpc('session_remove_swipe', { p_session_id: sessionId, p_user_id: userId, p_movie_id: movieId });
      if (error) throw new Error(error.message);
      return backend.getSession(sessionId);
    },

    async syncSameDeviceTaste(sessionId, userId, taste) {
      assertSessionId(sessionId);
      const { error } = await sb().rpc('session_sync_partner_taste', { p_session_id: sessionId, p_user_id: userId, p_taste: normalizeTaste(taste) });
      if (error) throw new Error(error.message);
    },

    subscribeSession(sessionId, callback) {
      if (!isUuid(sessionId)) return () => undefined;
      const channel = sb().channel(`session-${sessionId}-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sessionId}` }, () => callback())
        .subscribe();
      return () => { void sb().removeChannel(channel); };
    },

    subscribeUser(userId, callback, scope) {
      // RLS lets each member read their own profile, their partner's profile, and their couple row.
      const channel = sb().channel(`user-${userId}-${Math.random().toString(36).slice(2)}`);
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` }, () => callback());
      if (scope?.partnerId && scope.partnerId !== userId) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${scope.partnerId}` }, () => callback());
      }
      if (scope?.coupleId) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table: 'couples', filter: `id=eq.${scope.coupleId}` }, () => callback());
      }
      // RLS limits session rows to movie nights the signed-in user belongs to.
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, () => callback());
      channel.subscribe();
      return () => { void sb().removeChannel(channel); };
    },

    async savePushSubscription(subscription: PushSubscriptionPayload) {
      const { error } = await sb().rpc('save_push_subscription', {
        p_endpoint: subscription.endpoint,
        p_p256dh: subscription.keys.p256dh,
        p_auth: subscription.keys.auth,
      });
      if (error) throw new Error(error.message);
    },

    async deletePushSubscription(endpoint: string) {
      const { error } = await sb().from('push_subscriptions').delete().eq('endpoint', endpoint);
      if (error) throw new Error(error.message);
    },

    async listPushSubscriptions(userId: string) {
      const { data, error } = await sb().from('push_subscriptions')
        .select('endpoint, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      return (data || []).map((row: any) => ({
        endpoint: row.endpoint,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    },

    async sendPartnerNotification(payload: PartnerPushPayload) {
      const { error } = await sb().functions.invoke('send-push', { body: payload });
      if (error) throw new Error(error.message);
    },
  };

  return backend;
}
