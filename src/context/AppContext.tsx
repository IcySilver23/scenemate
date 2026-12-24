import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  AppNotification, AuthUser, Couple, EngineWeights, JointWatch, Movie, MovieSession, NightFilters, ReasonScope, RejectReason,
  SwipeRecord, TasteProfile, UserProfile, Decision, SessionResult,
} from '../types';
import { defaultFilters, normalizeTaste } from '../lib/constants';
import { isCloudConfigured } from '../lib/cloudConfig';
import { createLazyCloudBackend } from '../lib/lazyCloudBackend';
import { createLocalBackend } from '../lib/localBackend';
import { isUuid, makeSessionId, type DataBackend, type PartnerPushPayload, type SignUpResult } from '../lib/backend';
import { detectMovieSource, getSeedMovieMap, loadSeedCatalog, type MovieSourceMode } from '../lib/movieService';
import {
  applySwipeToTaste, deleteReviewInTaste, rateMovieInTaste, revertSwipeFromTaste, saveReviewInTaste, setInProgressInTaste, toggleDislikeInTaste, toggleFavoriteInTaste, toggleUpcomingWatchlistInTaste, toggleWatchlistInTaste,
} from '../lib/preferences';
import type { MovieMap } from '../lib/recommendation';
import { effectiveWeights } from '../lib/weights';
import { buildEvaluationLog, type EvaluationLog } from '../lib/evaluation';
import { buildAccountDataExport, type AccountDataExport } from '../lib/dataExport';
import { withPresenceSeenAt } from '../lib/presence';
import { isOnlineNow, readOfflineSnapshot, saveOfflineSnapshot } from '../lib/offline';
import { detectNotificationEvents, type NotificationSnapshot } from '../lib/notificationEvents';
import { getNotificationPreference, showNotificationEvents } from '../lib/notifications';
import { subscribeToPush, unsubscribeBrowserPush, unsubscribeFromPush } from '../lib/push';
import { clearAllLocalAppData, clearCachedMovieData, clearLocalUserData } from '../lib/privacy';
import {
  canQueueOfflineSwipe, enqueueOfflineSwipe, flushOfflineSwipes, offlineSwipeId,
  readOfflineSwipes, removeOfflineSwipe, type OfflineFlushResult,
} from '../lib/offlineQueue';
import { browserTimeZone, normalizeTimeZone } from '../lib/schedule';
import { configureErrorReporting, reportError } from '../lib/errorReporting';
import { AUTH_TIMEOUT_MS, TimeoutError, withTimeout } from '../lib/withTimeout';

interface SwipeInput {
  movieId: string;
  decision: Decision;
  reason?: RejectReason;
  scope?: ReasonScope;
  at?: number;
  /** Used by same-device mode when one partner swipes on behalf of the other. */
  userId?: string;
}

export interface CreateSessionInput {
  mode: MovieSession['mode'];
  filters: NightFilters;
  mood: { text: string; tags: string[]; maxRuntime?: number };
  catalog?: Movie[];
  weights?: Partial<EngineWeights>;
  surprise?: boolean;
  scheduledFor?: string;
}

interface AppContextValue {
  backendMode: 'demo' | 'cloud';
  movieSource: MovieSourceMode;
  movieSourceReady: boolean;
  seedCatalogReady: boolean;
  booting: boolean;
  passwordRecovery: boolean;
  user: AuthUser | null;
  profile: UserProfile | null;
  partner: UserProfile | null;
  couple: Couple | null;
  sessions: MovieSession[];
  region: string;
  engineCatalog: MovieMap;
  notifications: AppNotification[];

  notify(message: string, tone?: AppNotification['tone']): void;
  dismissNotification(id: string): void;
  enablePushNotifications(): Promise<boolean>;
  disablePushNotifications(): Promise<void>;
  clearBrowserData(): Promise<void>;
  signIn(email: string, password: string): Promise<{ user: AuthUser; profile: UserProfile }>;
  signUp(email: string, password: string, displayName: string): Promise<SignUpResult>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  updateEmail(email: string): Promise<{ needsConfirmation: boolean }>;
  signOutAll(): Promise<void>;
  deleteAccount(): Promise<void>;
  exportMyData(): Promise<AccountDataExport>;
  enterDemoCouple(): Promise<void>;
  refresh(): Promise<void>;
  updateProfile(patch: Partial<UserProfile>): Promise<void>;
  setEvaluationConsent(enabled: boolean): Promise<void>;
  saveTaste(taste: TasteProfile, onboardingComplete?: boolean): Promise<void>;
  setRegion(region: string): Promise<void>;
  rememberMovie(movie: Movie): void;

  createInviteCode(): Promise<string>;
  joinCouple(code: string): Promise<Couple>;
  joinSessionByInvite(sessionId: string): Promise<MovieSession>;
  leaveCouple?(): Promise<void>;

  createSession(input: CreateSessionInput): Promise<MovieSession>;
  updateSession(id: string, patch: Partial<MovieSession>): Promise<MovieSession>;
  deleteSession(id: string): Promise<void>;
  touchPresence(id: string, userId: string, seenAt: number): Promise<MovieSession | null>;
  findSessionByCode(code: string): Promise<MovieSession | null>;
  getSession(id: string): Promise<MovieSession | null>;
  subscribeSession(id: string, callback: () => void): () => void;
  submitSwipe(sessionId: string, input: SwipeInput): Promise<MovieSession>;
  undoLastSwipe(sessionId: string, swipe: SwipeRecord, actingUserId?: string): Promise<MovieSession>;
  confirmSelection(sessionId: string, movieId?: string, actingUserId?: string): Promise<MovieSession>;
  chooseMovie(sessionId: string, movieId: string): Promise<MovieSession>;
  resetSessionToSwiping(sessionId: string): Promise<MovieSession>;
  finalizeSession(sessionId: string, patch: { status: MovieSession['status']; result?: SessionResult; selectedMovieId?: string; alternatives?: string[]; shortlist?: string[]; confirmations?: string[] }): Promise<MovieSession>;

  markWatched(movieId: string, sessionId?: string): Promise<void>;
  rateMovie(movieId: string, rating: number): Promise<void>;
  saveReview(movieId: string, text: string): Promise<void>;
  deleteReview(movieId: string): Promise<void>;
  toggleWatchlist(movieId: string, shared?: boolean, priority?: boolean): Promise<void>;
  toggleUpcomingWatchlist(movieId: string): Promise<void>;
  /** Ask the partner to accept a title into the shared watchlist. */
  requestSharedMovie(movieId: string, priority?: boolean): Promise<void>;
  /** Accept or deny a partner's request to share a title. */
  respondToSharedRequest(movieId: string, accept: boolean): Promise<void>;
  /** Clear a partner's accept or deny answer after the requester has seen it. */
  dismissSharedResponse(movieId: string): Promise<void>;
  toggleFavorite(movieId: string): Promise<void>;
  toggleFavoritePerson(name: string, role: 'director' | 'actor'): Promise<void>;
  toggleDislike(movieId: string): Promise<void>;
  setWatched(movieId: string, watched?: boolean): Promise<void>;
  setInProgress(movieId: string, inProgress?: boolean): Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const backendRef = useRef<DataBackend | null>(null);
  if (!backendRef.current) backendRef.current = isCloudConfigured ? createLazyCloudBackend() : createLocalBackend();
  const backend = backendRef.current;

  const [movieSource, setMovieSource] = useState<MovieSourceMode>('demo');
  const [movieSourceReady, setMovieSourceReady] = useState(false);
  const [seedMap, setSeedMap] = useState<MovieMap>({});
  const [seedCatalogReady, setSeedCatalogReady] = useState(false);
  const [booting, setBooting] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [partner, setPartner] = useState<UserProfile | null>(null);
  const [couple, setCouple] = useState<Couple | null>(null);
  const [sessions, setSessions] = useState<MovieSession[]>([]);
  const sessionsRef = useRef<MovieSession[]>([]);
  const [knownMovies, setKnownMovies] = useState<Record<string, Movie>>({});
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const userRef = useRef<AuthUser | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const partnerRef = useRef<UserProfile | null>(null);
  const coupleRef = useRef<Couple | null>(null);
  const writeChain = useRef<Promise<unknown>>(Promise.resolve());
  const mutationVersion = useRef(0);
  const flushingRef = useRef<Promise<OfflineFlushResult> | null>(null);
  const notificationSnapshotRef = useRef<NotificationSnapshot | null>(null);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const notify = useCallback((message: string, tone: AppNotification['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setNotifications((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => setNotifications((prev) => prev.filter((n) => n.id !== id)), 4600);
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const authAttemptRef = useRef<{ attempt: number; state: 'idle' | 'pending' | 'timed_out' }>({ attempt: 0, state: 'idle' });

  const setProfileBoth = useCallback((next: UserProfile | null) => {
    profileRef.current = next;
    setProfile(next);
  }, []);

  const setPartnerBoth = useCallback((next: UserProfile | null) => {
    partnerRef.current = next;
    setPartner(next);
  }, []);

  const setCoupleBoth = useCallback((next: Couple | null) => {
    coupleRef.current = next;
    setCouple(next);
  }, []);

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = writeChain.current.then(task, task);
    writeChain.current = next.then(() => undefined, () => undefined);
    return next;
  }, []);

  const clearAuthState = useCallback(() => {
    const previousId = userRef.current?.id;
    if (previousId) clearLocalUserData(previousId);
    void unsubscribeBrowserPush();
    userRef.current = null;
    setPasswordRecovery(false);
    setUser(null);
    setProfileBoth(null);
    setCoupleBoth(null);
    setPartnerBoth(null);
    setSessions([]);
    notificationSnapshotRef.current = null;
  }, [setCoupleBoth, setPartnerBoth, setProfileBoth]);

  const refreshUserData = useCallback(async (userId: string) => {
    try {
      const versionAtStart = mutationVersion.current;
      const [loadedProfile, c, list] = await Promise.all([
        backend.getProfile(userId),
        backend.getCoupleForUser(userId),
        backend.listSessions(userId),
      ]);
      let p = loadedProfile;
      if (!normalizeTimeZone(loadedProfile.timezone)) {
        const zone = browserTimeZone();
        try {
          p = await backend.updateProfile(userId, { timezone: zone });
        } catch {
          p = { ...loadedProfile, timezone: zone };
        }
      }
      if (userRef.current?.id !== userId) return;
      // Do not let a slow poll overwrite a newer optimistic taste update.
      writeChain.current = writeChain.current.then(async () => {
        if (userRef.current?.id !== userId) return;
        // A newer local edit happened while this refresh was in flight. Skip the stale snapshot.
        if (mutationVersion.current !== versionAtStart) return;
        setProfileBoth(p);
        setCoupleBoth(c);
        setSessions(list);
        let otherPartner: UserProfile | null = null;
        if (c && c.memberIds.length === 2) {
          const otherId = c.memberIds.find((id) => id !== userId);
          if (otherId) {
            // Keep the current partner on screen during periodic refreshes so the Couple page does not flash to the invite view.
            if (partnerRef.current?.id !== otherId) setPartnerBoth(null);
            try {
              otherPartner = await backend.getProfile(otherId);
              if (userRef.current?.id === userId) setPartnerBoth(otherPartner);
            } catch {
              otherPartner = partnerRef.current?.id === otherId ? partnerRef.current : null;
              if (userRef.current?.id === userId) setPartnerBoth(otherPartner);
            }
          } else {
            setPartnerBoth(null);
          }
        } else {
          setPartnerBoth(null);
        }
        if (userRef.current?.id === userId && backend.mode === 'cloud') {
          saveOfflineSnapshot(userId, { profile: p, couple: c, partner: otherPartner, sessions: list });
        }
        if (userRef.current?.id === userId) {
          const nextSnapshot: NotificationSnapshot = { userId, couple: c, sessions: list };
          const movieTitle = (movieId: string) => {
            for (const session of list) {
              const hit = session.catalog?.find((movie) => movie.id === movieId);
              if (hit) return hit.title;
            }
            return getSeedMovieMap()[movieId]?.title;
          };
          const events = detectNotificationEvents(notificationSnapshotRef.current, nextSnapshot, {
            partnerName: otherPartner?.displayName,
            movieTitle,
          });
          notificationSnapshotRef.current = nextSnapshot;
          if (events.length > 0) showNotificationEvents(userId, events);
        }
      });
      await writeChain.current;
    } catch (error) {
      if (userRef.current?.id !== userId) return;
      if (!isOnlineNow()) {
        const snapshot = readOfflineSnapshot(userId);
        if (snapshot) {
          setProfileBoth(snapshot.profile);
          setCoupleBoth(snapshot.couple);
          setPartnerBoth(snapshot.partner);
          // Drop legacy night-... room IDs that cannot exist in Supabase uuid columns.
          setSessions(backend.mode === 'cloud' ? snapshot.sessions.filter((s) => isUuid(s.id)) : snapshot.sessions);
          return;
        }
      }
      notify(error instanceof Error ? error.message : 'Could not refresh your data.', 'error');
    }
  }, [backend, notify, setCoupleBoth, setPartnerBoth, setProfileBoth]);

  const flushQueuedOfflineSwipes = useCallback(async (userId: string, tasteOverride?: TasteProfile | null): Promise<OfflineFlushResult | null> => {
    if (backend.mode !== 'cloud' || !isOnlineNow()) return null;
    if (flushingRef.current) return flushingRef.current;
    const run = (async () => {
      const result = await flushOfflineSwipes({
        userId,
        backend,
        getTaste: () => tasteOverride || (profileRef.current?.id === userId ? profileRef.current.taste : null),
        online: isOnlineNow,
        onSynced: (session) => {
          setSessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
        },
      });
      if (result.synced > 0) {
        notify(`${result.synced} offline swipe${result.synced === 1 ? '' : 's'} synced.`, 'success');
      }
      if (result.dropped > 0) {
        notify(`${result.dropped} offline swipe${result.dropped === 1 ? ' could not sync and was' : 's could not sync and were'} removed.`, 'error');
      }
      if (!result.stopped && (result.synced > 0 || result.dropped > 0)) {
        await refreshUserData(userId);
      }
      return result;
    })();
    flushingRef.current = run;
    try {
      return await run;
    } finally {
      flushingRef.current = null;
    }
  }, [backend, notify, refreshUserData]);

  const loadCatalog = useCallback(async () => {
    await loadSeedCatalog();
    setSeedMap(getSeedMovieMap());
    setSeedCatalogReady(true);
  }, []);

  const adoptAuthUser = useCallback((next: AuthUser | null) => {
    if (!next) {
      clearAuthState();
      return;
    }
    if (!seedCatalogReady) void loadCatalog().catch((error) => {
      console.error('Seed catalog load failed', error);
      reportError(error, { source: 'catalog' });
    });
    const changed = userRef.current?.id !== next.id;
    userRef.current = next;
    setUser(next);
    if (changed) void refreshUserData(next.id);
  }, [clearAuthState, refreshUserData, loadCatalog, seedCatalogReady]);

  // Boot: restore the signed-in user. Movie source detection runs in parallel so
  // the guest landing page does not wait for a network check or the seed catalog.
  useEffect(() => {
    let alive = true;
    // Demo mode is local-only, so error reports stay on this device. Cloud accounts may send sanitized reports to the Worker.
    configureErrorReporting({ remote: backend.mode === 'cloud' });
    const unsubscribeRecovery = backend.onPasswordRecovery?.(() => setPasswordRecovery(true));
    void detectMovieSource().then((source) => {
      if (!alive) return;
      setMovieSource(source);
      setMovieSourceReady(true);
    });
    (async () => {
      try {
        const existing = await backend.init();
        if (!alive) return;
        if (existing) {
          userRef.current = existing;
          setUser(existing);
          await loadCatalog();
          if (backend.mode === 'cloud' && isOnlineNow() && readOfflineSwipes(existing.id).length > 0) {
            const snapshot = readOfflineSnapshot(existing.id);
            await flushQueuedOfflineSwipes(existing.id, snapshot?.profile.taste ?? null);
          }
          await refreshUserData(existing.id);
        }
      } catch (error) {
        console.error('Auth restore failed', error);
        reportError(error, { source: 'auth' });
      } finally {
        if (alive) setBooting(false);
      }
    })();
    const unsubscribe = backend.onAuthChange((next) => {
      if (next && authAttemptRef.current.state !== 'idle') {
        if (authAttemptRef.current.state === 'timed_out') void backend.signOut().catch(() => undefined);
        return;
      }
      adoptAuthUser(next);
    });
    return () => { alive = false; unsubscribe(); unsubscribeRecovery?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh on focus and on a short interval so partner joins appear even without an open room.
  useEffect(() => {
    if (!user) return;
    const onFocus = () => { if (document.visibilityState === 'visible' && userRef.current && isOnlineNow()) void refreshUserData(userRef.current.id); };
    const onVisible = () => { if (document.visibilityState === 'visible' && userRef.current && isOnlineNow()) void refreshUserData(userRef.current.id); };
    const onReconnect = () => {
      const curUser = userRef.current;
      if (!curUser) return;
      if (backend.mode === 'cloud') {
        void flushQueuedOfflineSwipes(curUser.id).then((result) => {
          if (userRef.current?.id === curUser.id && (!result || (result.synced === 0 && result.dropped === 0))) void refreshUserData(curUser.id);
        });
      } else {
        void refreshUserData(curUser.id);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onReconnect);
    const interval = window.setInterval(onFocus, 15000);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onReconnect);
      window.clearInterval(interval);
    };
  }, [user, backend, refreshUserData, flushQueuedOfflineSwipes]);

  // Realtime updates for shared watchlist and partner ratings. Demo uses BroadcastChannel; cloud uses Supabase Realtime.
  useEffect(() => {
    if (!user) return;
    let timer: number | undefined;
    const unsubscribe = backend.subscribeUser(user.id, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (userRef.current && isOnlineNow()) void refreshUserData(userRef.current.id);
      }, 180);
    }, { coupleId: couple?.id ?? null, partnerId: partner?.id ?? null });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [user, backend, couple?.id, partner?.id, refreshUserData]);

  const sendPush = useCallback((payload: PartnerPushPayload) => {
    if (backend.mode !== 'cloud' || !backend.sendPartnerNotification) return;
    void backend.sendPartnerNotification(payload).catch(() => undefined);
  }, [backend]);

  const stopBackgroundPush = useCallback(async () => {
    if (backend.mode !== 'cloud' || !userRef.current) return;
    try { await unsubscribeFromPush(backend); } catch { /* ignore */ }
  }, [backend]);

  const enablePushNotifications = useCallback(async () => {
    if (backend.mode !== 'cloud') return false;
    const subscription = await subscribeToPush(backend);
    return Boolean(subscription);
  }, [backend]);

  const disablePushNotifications = useCallback(async () => {
    await unsubscribeFromPush(backend);
  }, [backend]);

  const clearBrowserData = useCallback(async () => {
    const curUser = userRef.current;
    if (!curUser) throw new Error('Sign in first.');
    if (backend.mode === 'cloud') {
      await stopBackgroundPush();
      clearLocalUserData(curUser.id);
      await clearCachedMovieData();
      notify('Browser data cleared on this device. Your cloud account is still active.', 'success');
      return;
    }
    clearAllLocalAppData();
    await clearCachedMovieData();
    await backend.signOut();
    clearAuthState();
    notify('Demo data cleared on this device.', 'success');
  }, [backend, clearAuthState, notify, stopBackgroundPush]);

  const signIn = useCallback(async (email: string, password: string) => {
    const attempt = ++authAttemptRef.current.attempt;
    const controller = new AbortController();
    authAttemptRef.current.state = 'pending';
    try {
      const result = await withTimeout((async () => {
        const auth = await backend.signIn(email, password, controller.signal);
        const loaded = await backend.getProfile(auth.id);
        return { auth, loaded };
      })(), AUTH_TIMEOUT_MS, 'Sign in is taking too long. Check your connection, then try again.');
      if (attempt !== authAttemptRef.current.attempt || authAttemptRef.current.state !== 'pending') {
        throw new Error('Sign in was replaced by a newer attempt.');
      }
      adoptAuthUser(result.auth);
      authAttemptRef.current.state = 'idle';
      return { user: result.auth, profile: result.loaded };
    } catch (error) {
      if (attempt === authAttemptRef.current.attempt) {
        if (error instanceof TimeoutError) {
          controller.abort();
          authAttemptRef.current.state = 'timed_out';
          void backend.signOut().catch(() => undefined);
        } else {
          authAttemptRef.current.state = 'idle';
        }
      }
      throw error;
    }
  }, [backend, adoptAuthUser]);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const result = await backend.signUp(email, password, displayName);
    if (!result.needsConfirmation && result.user) {
      authAttemptRef.current.state = 'idle';
      adoptAuthUser(result.user);
    }
    return result;
  }, [backend, adoptAuthUser]);

  const signOut = useCallback(async () => {
    authAttemptRef.current.attempt += 1;
    authAttemptRef.current.state = 'idle';
    await stopBackgroundPush();
    await backend.signOut();
    clearAuthState();
  }, [backend, clearAuthState, stopBackgroundPush]);

  const requestPasswordReset = useCallback(async (email: string) => {
    await backend.requestPasswordReset(email);
  }, [backend]);

  const updatePassword = useCallback(async (password: string) => {
    await backend.updatePassword(password);
    setPasswordRecovery(false);
  }, [backend]);

  const updateEmail = useCallback(async (email: string) => {
    const result = await backend.updateEmail(email);
    if (!result.needsConfirmation) {
      const cur = profileRef.current;
      if (cur) setProfileBoth({ ...cur, email: email.trim().toLowerCase() });
    }
    return result;
  }, [backend, setProfileBoth]);

  const signOutAll = useCallback(async () => {
    authAttemptRef.current.attempt += 1;
    authAttemptRef.current.state = 'idle';
    await stopBackgroundPush();
    await backend.signOutAll();
    clearAuthState();
  }, [backend, clearAuthState, stopBackgroundPush]);

  const deleteAccount = useCallback(async () => {
    authAttemptRef.current.attempt += 1;
    authAttemptRef.current.state = 'idle';
    await stopBackgroundPush();
    await backend.deleteAccount();
    clearAuthState();
  }, [backend, clearAuthState, stopBackgroundPush]);

  const exportMyData = useCallback(async () => {
    const curUser = userRef.current;
    if (!curUser) throw new Error('Sign in first.');
    const [freshProfile, freshCouple, freshSessions, pushSubscriptions] = await Promise.all([
      backend.getProfile(curUser.id),
      backend.getCoupleForUser(curUser.id),
      backend.listSessions(curUser.id),
      backend.listPushSubscriptions ? backend.listPushSubscriptions(curUser.id).catch(() => []) : Promise.resolve([]),
    ]);
    let freshPartner: UserProfile | null = null;
    if (freshCouple && freshCouple.memberIds.length === 2) {
      const otherId = freshCouple.memberIds.find((id) => id !== curUser.id);
      if (otherId) {
        try { freshPartner = await backend.getProfile(otherId); } catch { freshPartner = null; }
      }
    }
    return buildAccountDataExport({
      user: curUser,
      profile: freshProfile,
      partner: freshPartner,
      couple: freshCouple,
      sessions: freshSessions,
      pushSubscriptions,
      notificationsEnabled: getNotificationPreference(curUser.id),
      pendingOfflineSwipes: backend.mode === 'cloud' ? readOfflineSwipes(curUser.id) : [],
    });
  }, [backend]);

  const enterDemoCouple = useCallback(async () => {
    if (!backend.signInDemo) throw new Error('Demo sign-in is only available in local demo mode.');
    await backend.signInDemo();
  }, [backend]);

  const refresh = useCallback(async () => {
    if (userRef.current) await refreshUserData(userRef.current.id);
  }, [refreshUserData]);

  const updateProfile = useCallback(async (patch: Partial<UserProfile>) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const clean: Partial<UserProfile> = { ...patch };
    if (clean.displayName !== undefined) {
      const name = clean.displayName.trim();
      if (name.length < 2) throw new Error('Name must have at least 2 characters.');
      clean.displayName = name;
    }
    const optimistic = { ...cur, ...clean };
    mutationVersion.current += 1;
    setProfileBoth(optimistic);
    try {
      await enqueue(() => backend.updateProfile(cur.id, clean));
    } catch (error) {
      await refreshUserData(cur.id);
      throw error;
    }
  }, [backend, enqueue, refreshUserData, setProfileBoth]);

  // Turning consent off removes evaluation snapshots from this user's sessions.
  const setEvaluationConsent = useCallback(async (enabled: boolean) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    await updateProfile({ evaluationConsent: enabled });
    if (!enabled) {
      const logged = sessionsRef.current.filter((s) => s.evaluationLog && s.memberIds.includes(curUser.id));
      for (const session of logged) {
        const saved = await backend.updateSession(session.id, { evaluationLog: undefined });
        setSessions((prev) => prev.map((item) => (item.id === session.id ? saved : item)));
      }
    }
  }, [backend, updateProfile]);

  const saveTaste = useCallback(async (taste: TasteProfile, onboardingComplete?: boolean) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const patch: Partial<UserProfile> = { taste: normalizeTaste(taste) };
    if (onboardingComplete !== undefined) patch.onboardingComplete = onboardingComplete;
    await updateProfile(patch);
  }, [updateProfile]);

  const setRegion = useCallback(async (region: string) => {
    const cur = profileRef.current;
    if (!cur) return;
    await updateProfile({ region });
  }, [updateProfile]);

  const rememberMovie = useCallback((movie: Movie) => {
    setKnownMovies((prev) => {
      const existing = prev[movie.id];
      if (!existing) return { ...prev, [movie.id]: movie };
      const hasSummary = (item: Movie) => Boolean(item.overview && item.overview.trim() && item.overview !== 'No synopsis is available yet.');
      if (hasSummary(existing) && !hasSummary(movie)) return prev;
      return { ...prev, [movie.id]: { ...existing, ...movie } };
    });
  }, []);

  const createInviteCode = useCallback(async () => {
    if (!userRef.current) throw new Error('Sign in first.');
    const code = await backend.createInvite(userRef.current.id);
    await refreshUserData(userRef.current.id);
    return code;
  }, [backend, refreshUserData]);

  const joinCouple = useCallback(async (code: string) => {
    if (!userRef.current) throw new Error('Sign in first.');
    const result = await backend.joinCoupleByCode(userRef.current.id, code);
    await refreshUserData(userRef.current.id);
    sendPush({ event: 'invite', coupleId: result.id });
    return result;
  }, [backend, refreshUserData, sendPush]);

  const joinSessionByInvite = useCallback(async (sessionId: string) => {
    const curUser = userRef.current;
    if (!curUser) throw new Error('Sign in first.');
    const saved = await backend.joinSessionByInvite(sessionId, curUser.id);
    await refreshUserData(curUser.id);
    setSessions((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()));
    sendPush({ event: 'room_join', sessionId: saved.id });
    return saved;
  }, [backend, refreshUserData, sendPush]);

  const createSession = useCallback(async (input: CreateSessionInput) => {
    const curUser = userRef.current;
    const curProfile = profileRef.current;
    if (!curUser || !curProfile) throw new Error('Sign in first.');
    const curCouple = coupleRef.current;
    const now = Date.now();
    const memberIds = input.mode === 'solo' || !curCouple || curCouple.memberIds.length < 2
      ? [curUser.id]
      : curCouple.memberIds;
    if (input.mode === 'same_device' && memberIds.length < 2) throw new Error('Connect your partner before starting a same-device night.');
    const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    const participants: MovieSession['participants'] = {};
    for (const id of memberIds) {
      participants[id] = {
        ready: id === curUser.id,
        mood: id === curUser.id ? input.mood : { text: '', tags: [] },
        lastSeenAt: id === curUser.id ? now : 0,
      };
    }
    const filters: NightFilters = { ...defaultFilters(), ...input.filters };
    if (input.mood.maxRuntime && input.mood.maxRuntime < filters.maxRuntime) filters.maxRuntime = input.mood.maxRuntime;
    const session: MovieSession = {
      id: makeSessionId(),
      code,
      hostId: curUser.id,
      memberIds,
      coupleId: input.mode === 'solo' ? null : curCouple?.id || null,
      mode: input.mode,
      status: 'lobby',
      filters,
      participants,
      swipes: [],
      catalog: input.catalog,
      confirmations: [],
      surprise: input.surprise,
      weights: input.weights,
      ...(input.scheduledFor ? {
        scheduledFor: input.scheduledFor,
        scheduledBy: curUser.id,
        scheduledTimeZones: Object.fromEntries(memberIds.flatMap((memberId) => {
          const zone = memberId === curUser.id
            ? normalizeTimeZone(curProfile.timezone) || browserTimeZone()
            : partnerRef.current?.id === memberId
              ? normalizeTimeZone(partnerRef.current.timezone)
              : null;
          return zone ? [[memberId, zone]] : [];
        })),
      } : {}),
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    };
    const saved = await backend.createSession(session);
    setSessions((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
    if (saved.mode === 'couple' && saved.memberIds.length > 1) {
      sendPush({ event: 'room_invite', sessionId: saved.id });
    }
    return saved;
  }, [backend, sendPush]);

  const evaluationPatch = useCallback((session: MovieSession): Pick<Partial<MovieSession>, 'evaluationLog'> => {
    const memberIds = session.memberIds || [];
    if (!memberIds.length || memberIds.length > 2) return {};
    const me = profileRef.current;
    const partnerProfile = partnerRef.current;
    const allConsented = memberIds.every((id) => {
      if (id === me?.id) return Boolean(me.evaluationConsent);
      if (id === partnerProfile?.id) return Boolean(partnerProfile.evaluationConsent);
      return false;
    });
    if (!allConsented) return {};
    if (!session.result && !session.selectedMovieId) return {};
    if (!['ready', 'revealed', 'confirmed', 'needs_choice'].includes(session.status)) return {};
    const log: EvaluationLog = buildEvaluationLog(session, effectiveWeights(session));
    return { evaluationLog: log };
  }, []);

  const updateSession = useCallback(async (id: string, patch: Partial<MovieSession>) => {
    let previous = sessionsRef.current.find((s) => s.id === id);
    if (!previous && backend.mode === 'cloud' && patch.status === 'swiping') {
      try { previous = (await backend.getSession(id)) || undefined; } catch { previous = undefined; }
    }
    const cleanPatch = { ...patch };
    // A reopened deck starts a new evaluation snapshot.
    if (cleanPatch.status === 'swiping' && !('evaluationLog' in cleanPatch)) cleanPatch.evaluationLog = undefined;
    const saved = await backend.updateSession(id, cleanPatch);
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === id);
      const next = exists ? prev.map((s) => (s.id === id ? saved : s)) : [saved, ...prev];
      return next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    });
    if (patch.status === 'swiping' && previous?.status === 'lobby' && saved.mode !== 'same_device') {
      sendPush({ event: 'night_start', sessionId: id });
    }
    return saved;
  }, [backend, sendPush]);

  const deleteSession = useCallback(async (id: string) => {
    const curUser = userRef.current;
    if (!curUser) throw new Error('Sign in first.');
    await backend.deleteSession(id, curUser.id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
  }, [backend]);

  const touchPresence = useCallback(async (id: string, userId: string, seenAt: number) => {
    const saved = await backend.touchPresence(id, userId, seenAt);
    if (saved) {
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...withPresenceSeenAt(s, userId, seenAt), updatedAt: saved.updatedAt } : s)));
    }
    return saved;
  }, [backend]);

  const findSessionByCode = useCallback(async (code: string) => backend.getSessionByCode(code), [backend]);
  const getSession = useCallback(async (id: string) => {
    if (backend.mode === 'cloud' && !isUuid(id)) return null;
    const cached = () => {
      const curUser = userRef.current;
      return sessionsRef.current.find((s) => s.id === id)
        || (curUser ? readOfflineSnapshot(curUser.id)?.sessions.find((s) => s.id === id) : undefined)
        || null;
    };
    if (backend.mode === 'cloud' && !isOnlineNow()) {
      const hit = cached();
      if (hit) return hit;
    }
    try {
      return await backend.getSession(id);
    } catch (error) {
      if (backend.mode === 'cloud') {
        const hit = cached();
        if (hit) return hit;
      }
      throw error;
    }
  }, [backend]);
  const subscribeSession = useCallback((id: string, callback: () => void) => backend.subscribeSession(id, callback), [backend]);

  const submitSwipe = useCallback(async (sessionId: string, input: SwipeInput) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const actingId = input.userId || curUser.id;
    const isSelf = actingId === curUser.id;
    const swipe: SwipeRecord = {
      movieId: input.movieId,
      decision: input.decision,
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.scope ? { scope: input.scope } : {}),
      userId: actingId,
      sessionId,
      at: input.at ?? Date.now(),
    };
    if (backend.mode === 'cloud' && !isOnlineNow()) {
      const session = sessionsRef.current.find((s) => s.id === sessionId) || readOfflineSnapshot(curUser.id)?.sessions.find((s) => s.id === sessionId && isUuid(s.id)) || null;
      if (!session) throw new Error('Night not found.');
      const check = canQueueOfflineSwipe({ session, actingUserId: actingId, signedInUserId: curUser.id, online: false, cloud: true });
      if (!check.ok) throw new Error(check.reason || 'Reconnect to save this swipe.');
      const nextTaste = applySwipeToTaste(cur.taste, swipe);
      const nextProfile = { ...cur, taste: nextTaste };
      mutationVersion.current += 1;
      setProfileBoth(nextProfile);
      enqueueOfflineSwipe(curUser.id, sessionId, swipe as SwipeRecord & { userId: string });
      const nextSession: MovieSession = {
        ...session,
        swipes: [
          ...session.swipes.filter((s) => !(s.movieId === swipe.movieId && s.userId === swipe.userId)),
          swipe,
        ],
        status: 'swiping',
        updatedAt: new Date().toISOString(),
      };
      const nextSessions = sessionsRef.current.some((s) => s.id === sessionId)
        ? sessionsRef.current.map((s) => (s.id === sessionId ? nextSession : s))
        : [nextSession, ...sessionsRef.current];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      saveOfflineSnapshot(curUser.id, { profile: nextProfile, couple: coupleRef.current, partner: partnerRef.current, sessions: nextSessions });
      notify('Saved offline. This swipe will sync when you reconnect.', 'info');
      return nextSession;
    }
    const previousTaste = cur.taste;
    let tasteWrite: Promise<unknown> = Promise.resolve();
    if (isSelf) {
      const nextTaste = applySwipeToTaste(previousTaste, swipe);
      mutationVersion.current += 1;
      setProfileBoth({ ...cur, taste: nextTaste });
      tasteWrite = enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
    }
    // Same-device nights run on one sign-in. A swipe made for the other person must still train their taste.
    let partnerTasteBefore: TasteProfile | null = null;
    if (!isSelf) {
      const fresh = await backend.getSession(sessionId);
      const p = partnerRef.current;
      if (fresh?.mode === 'same_device' && p && p.id === actingId && fresh.memberIds.includes(actingId)) {
        partnerTasteBefore = p.taste;
        const nextPartnerTaste = applySwipeToTaste(p.taste, swipe);
        mutationVersion.current += 1;
        setPartnerBoth({ ...p, taste: nextPartnerTaste });
        await enqueue(() => backend.syncSameDeviceTaste(sessionId, actingId, nextPartnerTaste)).catch(() => undefined);
      }
    }
    try {
      const session = await backend.addSwipe(sessionId, swipe as SwipeRecord & { userId: string });
      if (!session) throw new Error('Night not found.');
      await tasteWrite.catch(() => undefined);
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? session : s)));
      return session;
    } catch (error) {
      if (isSelf) {
        setProfileBoth({ ...(profileRef.current || cur), taste: previousTaste });
        await enqueue(() => backend.updateProfile(cur.id, { taste: previousTaste })).catch(() => undefined);
      }
      if (partnerTasteBefore && partnerRef.current?.id === actingId) {
        mutationVersion.current += 1;
        setPartnerBoth({ ...partnerRef.current, taste: partnerTasteBefore });
        await enqueue(() => backend.syncSameDeviceTaste(sessionId, actingId, partnerTasteBefore as TasteProfile)).catch(() => undefined);
      }
      throw error;
    }
  }, [backend, enqueue, setPartnerBoth, setProfileBoth]);

  const undoLastSwipe = useCallback(async (sessionId: string, swipe: SwipeRecord, actingUserId?: string) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const actingId = actingUserId || curUser.id;
    const isSelf = actingId === curUser.id;
    if (backend.mode === 'cloud' && !isOnlineNow()) {
      const session = sessionsRef.current.find((s) => s.id === sessionId) || readOfflineSnapshot(curUser.id)?.sessions.find((s) => s.id === sessionId && isUuid(s.id)) || null;
      if (!session) throw new Error('Night not found.');
      const check = canQueueOfflineSwipe({ session, actingUserId: actingId, signedInUserId: curUser.id, online: false, cloud: true });
      if (!check.ok) throw new Error(check.reason || 'Reconnect to undo that swipe.');
      const pendingId = offlineSwipeId(sessionId, { ...swipe, userId: actingId });
      const pending = readOfflineSwipes(curUser.id).find((item) => item.id === pendingId);
      if (!pending) throw new Error('Reconnect to undo a swipe that was already saved.');
      const nextTaste = revertSwipeFromTaste(cur.taste, { ...swipe, userId: curUser.id, sessionId });
      const nextProfile = { ...cur, taste: nextTaste };
      mutationVersion.current += 1;
      setProfileBoth(nextProfile);
      removeOfflineSwipe(curUser.id, pendingId);
      const nextSession: MovieSession = {
        ...session,
        swipes: session.swipes.filter((s) => !(s.movieId === swipe.movieId && s.userId === actingId)),
        updatedAt: new Date().toISOString(),
      };
      const nextSessions = sessionsRef.current.map((s) => (s.id === sessionId ? nextSession : s));
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      saveOfflineSnapshot(curUser.id, { profile: nextProfile, couple: coupleRef.current, partner: partnerRef.current, sessions: nextSessions });
      notify('Offline swipe removed.', 'info');
      return nextSession;
    }
    let tasteWrite: Promise<unknown> = Promise.resolve();
    if (isSelf) {
      const nextTaste = revertSwipeFromTaste(cur.taste, { ...swipe, userId: curUser.id, sessionId });
      mutationVersion.current += 1;
      setProfileBoth({ ...cur, taste: nextTaste });
      tasteWrite = enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
    }
    let partnerTasteBefore: TasteProfile | null = null;
    if (!isSelf) {
      const fresh = await backend.getSession(sessionId);
      const p = partnerRef.current;
      if (fresh?.mode === 'same_device' && p && p.id === actingId && fresh.memberIds.includes(actingId)) {
        partnerTasteBefore = p.taste;
        const nextPartnerTaste = revertSwipeFromTaste(p.taste, { ...swipe, userId: actingId, sessionId });
        mutationVersion.current += 1;
        setPartnerBoth({ ...p, taste: nextPartnerTaste });
        await enqueue(() => backend.syncSameDeviceTaste(sessionId, actingId, nextPartnerTaste)).catch(() => undefined);
      }
    }
    try {
      const session = await backend.removeSwipe(sessionId, actingId, swipe.movieId);
      await tasteWrite.catch(() => undefined);
      if (!session) throw new Error('Night not found.');
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? session : s)));
      return session;
    } catch (error) {
      if (partnerTasteBefore && partnerRef.current?.id === actingId) {
        mutationVersion.current += 1;
        setPartnerBoth({ ...partnerRef.current, taste: partnerTasteBefore });
        await enqueue(() => backend.syncSameDeviceTaste(sessionId, actingId, partnerTasteBefore as TasteProfile)).catch(() => undefined);
      }
      throw error;
    }
  }, [backend, enqueue, setPartnerBoth, setProfileBoth]);

  const confirmSelection = useCallback(async (sessionId: string, movieId?: string, actingUserId?: string) => {
    const curUser = userRef.current;
    if (!curUser) throw new Error('Sign in first.');
    const fresh = await backend.getSession(sessionId);
    if (!fresh) throw new Error('Night not found.');
    const selected = movieId || fresh.selectedMovieId;
    if (!selected) throw new Error('There is no selected movie to confirm yet.');
    // Two-device rooms confirm for the signed-in user. Same-device rooms confirm on behalf of the person holding the phone.
    const confirmer = fresh.mode === 'same_device' && actingUserId && fresh.memberIds.includes(actingUserId) ? actingUserId : curUser.id;
    if (!fresh.memberIds.includes(confirmer)) throw new Error('You are not part of this night.');
    const nextConfirmations = [...new Set([...(fresh.confirmations || []), confirmer])];
    const required = fresh.memberIds.length ? fresh.memberIds : [fresh.hostId];
    const allConfirmed = required.every((id) => nextConfirmations.includes(id));
    const patch: Partial<MovieSession> = {
      selectedMovieId: selected,
      confirmations: nextConfirmations,
      status: allConfirmed ? 'confirmed' : 'revealed',
    };
    if (selected !== fresh.selectedMovieId) patch.result = fresh.result ? { ...fresh.result, movieId: selected } : fresh.result;
    Object.assign(patch, evaluationPatch({ ...fresh, ...patch }));
    const newlyConfirmed = !(fresh.confirmations || []).includes(confirmer);
    const saved = await backend.updateSession(sessionId, patch);
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? saved : s)));
    if (newlyConfirmed && fresh.mode !== 'same_device') {
      sendPush({ event: 'confirmation', sessionId });
    }
    return saved;
  }, [backend, evaluationPatch, sendPush]);

  const chooseMovie = useCallback(async (sessionId: string, movieId: string) => {
    const fresh = await backend.getSession(sessionId);
    if (!fresh) throw new Error('Night not found.');
    const patch: Partial<MovieSession> = {
      selectedMovieId: movieId,
      confirmations: [],
      status: 'revealed',
    };
    if (fresh.result) patch.result = { ...fresh.result, movieId };
    Object.assign(patch, evaluationPatch({ ...fresh, ...patch }));
    const saved = await backend.updateSession(sessionId, patch);
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? saved : s)));
    return saved;
  }, [backend, evaluationPatch]);

  const resetSessionToSwiping = useCallback(async (sessionId: string) => {
    const fresh = await backend.getSession(sessionId);
    const saved = await backend.updateSession(sessionId, {
      status: 'swiping', confirmations: [], result: undefined, selectedMovieId: undefined, alternatives: undefined, shortlist: undefined,
      reopenedAtSwipes: fresh?.swipes.length ?? 0, evaluationLog: undefined,
    });
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? saved : s)));
    return saved;
  }, [backend]);

  const finalizeSession = useCallback(async (sessionId: string, patch: { status: MovieSession['status']; result?: SessionResult; selectedMovieId?: string; alternatives?: string[]; shortlist?: string[]; confirmations?: string[] }) => {
    const fresh = await backend.getSession(sessionId);
    if (!fresh) throw new Error('Night not found.');
    // Once a session is confirmed, a late recompute must not reopen it.
    if (fresh.status === 'confirmed' && patch.status !== 'confirmed') return fresh;
    const nextPatch = { ...patch, ...evaluationPatch({ ...fresh, ...patch }) };
    const saved = await backend.updateSession(sessionId, nextPatch);
    if (saved.status === 'confirmed') {
      // No automatic taste updates here; ratings handle the feedback loop.
    }
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? saved : s)));
    return saved;
  }, [backend, evaluationPatch]);

  const markWatched = useCallback(async (movieId: string, sessionId?: string) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const watched = cur.taste.watched.includes(movieId) ? cur.taste.watched : [...cur.taste.watched, movieId];
    const watchlist = cur.taste.watchlist.filter((id) => id !== movieId);
    const nextTaste = {
      ...cur.taste,
      watched,
      watchlist,
      priorityWatchlist: (cur.taste.priorityWatchlist ?? []).filter((id) => id !== movieId),
      inProgress: (cur.taste.inProgress ?? []).filter((id) => id !== movieId),
    };
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
    const c = coupleRef.current;
    if (c) {
      const existing = c.jointWatched.find((j) => j.movieId === movieId);
      if (!existing) {
        const entry: JointWatch = { movieId, watchedAt: new Date().toISOString(), ...(sessionId ? { sessionId } : {}) };
        const updated: Couple = {
          ...c,
          jointWatched: [entry, ...c.jointWatched],
          sharedWatchlist: c.sharedWatchlist.filter((id) => id !== movieId),
          priorityWatchlist: (c.priorityWatchlist ?? []).filter((id) => id !== movieId),
          sharedAddedBy: Object.fromEntries(Object.entries(c.sharedAddedBy ?? {}).filter(([id]) => id !== movieId)),
          sharedRequests: Object.fromEntries(Object.entries(c.sharedRequests ?? {}).filter(([id]) => id !== movieId)),
          sharedResponses: Object.fromEntries(Object.entries(c.sharedResponses ?? {}).filter(([id]) => id !== movieId)),
        };
        setCoupleBoth(updated);
        await enqueue(() => backend.updateCouple(c.id, {
          jointWatched: updated.jointWatched,
          sharedWatchlist: updated.sharedWatchlist,
          priorityWatchlist: updated.priorityWatchlist,
          sharedAddedBy: updated.sharedAddedBy,
          sharedRequests: updated.sharedRequests,
          sharedResponses: updated.sharedResponses,
        }));
      }
    }
  }, [backend, enqueue, setCoupleBoth, setProfileBoth]);

  const rateMovie = useCallback(async (movieId: string, rating: number) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const nextTaste = rateMovieInTaste(cur.taste, movieId, rating);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
    const c = coupleRef.current;
    if (c && c.memberIds.includes(curUser.id) && c.jointWatched.some((j) => j.movieId === movieId)) {
      const jointWatched = c.jointWatched.map((entry) => {
        if (entry.movieId !== movieId) return entry;
        const isFirst = c.memberIds[0] === curUser.id;
        return isFirst ? { ...entry, ratingA: rating } : { ...entry, ratingB: rating };
      });
      const updatedEntry = jointWatched.find((j) => j.movieId === movieId);
      const bothLiked = Boolean(updatedEntry && updatedEntry.ratingA !== undefined && updatedEntry.ratingB !== undefined && updatedEntry.ratingA >= 4 && updatedEntry.ratingB >= 4);
      const hasSuccess = c.successful.some((s) => s.movieId === movieId);
      let successful = c.successful;
      if (bothLiked && !hasSuccess) successful = [{ movieId, at: new Date().toISOString(), sessionId: updatedEntry?.sessionId }, ...successful];
      if (!bothLiked && hasSuccess) successful = successful.filter((s) => s.movieId !== movieId);
      const updated: Couple = { ...c, jointWatched, successful };
      setCoupleBoth(updated);
      await enqueue(() => backend.updateCouple(c.id, { jointWatched, successful }));
    }
  }, [backend, enqueue, setCoupleBoth, setProfileBoth]);

  const saveReview = useCallback(async (movieId: string, text: string) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const nextTaste = saveReviewInTaste(cur.taste, movieId, text);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const deleteReview = useCallback(async (movieId: string) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const nextTaste = deleteReviewInTaste(cur.taste, movieId);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const requestSharedMovie = useCallback(async (movieId: string, priority = false) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const c = coupleRef.current;
    if (!c) throw new Error('Connect a partner to use a shared watchlist.');
    if (c.memberIds.length < 2) throw new Error('Your partner must connect first.');
    if (c.sharedWatchlist.includes(movieId)) {
      // Already shared: a priority save moves it to the top without a new request.
      if (!priority) return;
      const currentPriority = c.priorityWatchlist ?? [];
      if (currentPriority[0] === movieId) return;
      const priorityWatchlist = [movieId, ...currentPriority.filter((id) => id !== movieId)];
      const updated = { ...c, priorityWatchlist };
      setCoupleBoth(updated);
      try {
        await enqueue(() => backend.updateCouple(c.id, {
          sharedWatchlist: c.sharedWatchlist,
          priorityWatchlist,
          sharedAddedBy: c.sharedAddedBy ?? {},
          sharedRequests: c.sharedRequests ?? {},
          sharedResponses: c.sharedResponses ?? {},
        }));
      } catch (error) {
        setCoupleBoth(c);
        throw error;
      }
      return;
    }
    const existing = c.sharedRequests?.[movieId];
    if (existing) {
      if (!priority || existing.priority) return;
      const sharedRequests = { ...(c.sharedRequests ?? {}), [movieId]: { ...existing, priority: true } };
      const updated = { ...c, sharedRequests };
      setCoupleBoth(updated);
      try {
        await enqueue(() => backend.updateCouple(c.id, {
          sharedWatchlist: c.sharedWatchlist,
          priorityWatchlist: c.priorityWatchlist ?? [],
          sharedAddedBy: c.sharedAddedBy ?? {},
          sharedRequests,
          sharedResponses: c.sharedResponses ?? {},
        }));
      } catch (error) {
        setCoupleBoth(c);
        throw error;
      }
      return;
    }
    const sharedRequests = {
      ...(c.sharedRequests ?? {}),
      [movieId]: { by: cur.id, at: new Date().toISOString(), ...(priority ? { priority: true } : {}) },
    };
    const sharedResponses = Object.fromEntries(Object.entries(c.sharedResponses ?? {}).filter(([id]) => id !== movieId));
    const updated = { ...c, sharedRequests, sharedResponses };
    setCoupleBoth(updated);
    try {
      await enqueue(() => backend.updateCouple(c.id, {
        sharedWatchlist: c.sharedWatchlist,
        priorityWatchlist: c.priorityWatchlist ?? [],
        sharedAddedBy: c.sharedAddedBy ?? {},
        sharedRequests,
        sharedResponses,
      }));
    } catch (error) {
      setCoupleBoth(c);
      throw error;
    }
    sendPush({ event: 'watchlist_request', coupleId: c.id, movieId });
  }, [backend, enqueue, sendPush, setCoupleBoth]);

  const toggleWatchlist = useCallback(async (movieId: string, shared = false, priority = false) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    if (shared) {
      const c = coupleRef.current;
      if (!c) throw new Error('Connect a partner to use a shared watchlist.');
      // Every new title for the shared list waits for the partner to accept it.
      if (!c.sharedWatchlist.includes(movieId)) {
        await requestSharedMovie(movieId, priority);
        return;
      }
      const currentPriority = c.priorityWatchlist ?? [];
      // Priority saves are explicit: clicking priority again keeps the title in the shared
      // list and moves it to the top. Removing it happens through the normal shared toggle.
      const sharedWatchlist = priority ? c.sharedWatchlist : c.sharedWatchlist.filter((id) => id !== movieId);
      const priorityWatchlist = priority
        ? [movieId, ...currentPriority.filter((id) => id !== movieId)]
        : currentPriority.filter((id) => id !== movieId);
      const existingAddedBy = c.sharedAddedBy ?? {};
      const sharedAddedBy = priority
        ? existingAddedBy
        : Object.fromEntries(Object.entries(existingAddedBy).filter(([id]) => id !== movieId));
      const updated = { ...c, sharedWatchlist, priorityWatchlist, sharedAddedBy };
      setCoupleBoth(updated);
      await enqueue(() => backend.updateCouple(c.id, {
        sharedWatchlist,
        priorityWatchlist,
        sharedAddedBy,
        sharedRequests: c.sharedRequests ?? {},
        sharedResponses: c.sharedResponses ?? {},
      }));
      return;
    }
    if (priority) {
      const currentPriority = cur.taste.priorityWatchlist ?? [];
      const watchlist = cur.taste.watchlist.includes(movieId) ? cur.taste.watchlist : [...cur.taste.watchlist, movieId];
      const priorityWatchlist = [movieId, ...currentPriority.filter((id) => id !== movieId)];
      const nextTaste = { ...cur.taste, watchlist, priorityWatchlist };
      mutationVersion.current += 1;
      setProfileBoth({ ...cur, taste: nextTaste });
      await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
      return;
    }
    const nextTaste = toggleWatchlistInTaste(cur.taste, movieId);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, requestSharedMovie, setCoupleBoth, setProfileBoth]);

  const toggleUpcomingWatchlist = useCallback(async (movieId: string) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const nextTaste = toggleUpcomingWatchlistInTaste(cur.taste, movieId);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const respondToSharedRequest = useCallback(async (movieId: string, accept: boolean) => {
    const cur = profileRef.current;
    const curUser = userRef.current;
    if (!cur || !curUser) throw new Error('Sign in first.');
    const c = coupleRef.current;
    if (!c) throw new Error('Connect a partner to use a shared watchlist.');
    const request = c.sharedRequests?.[movieId];
    if (!request) return;
    const sharedRequests = Object.fromEntries(Object.entries(c.sharedRequests ?? {}).filter(([id]) => id !== movieId));
    const sharedWatchlist = accept && !c.sharedWatchlist.includes(movieId) ? [...c.sharedWatchlist, movieId] : c.sharedWatchlist;
    const sharedAddedBy = accept
      ? { ...(c.sharedAddedBy ?? {}), [movieId]: request.by || cur.id }
      : c.sharedAddedBy ?? {};
    const priorityWatchlist = accept && request.priority
      ? [movieId, ...(c.priorityWatchlist ?? []).filter((id) => id !== movieId)]
      : c.priorityWatchlist ?? [];
    const sharedResponses = {
      ...(c.sharedResponses ?? {}),
      [movieId]: { by: cur.id, accepted: accept, at: new Date().toISOString() },
    };
    const updated = { ...c, sharedWatchlist, sharedAddedBy, priorityWatchlist, sharedRequests, sharedResponses };
    setCoupleBoth(updated);
    try {
      await enqueue(() => backend.updateCouple(c.id, {
        sharedWatchlist,
        priorityWatchlist,
        sharedAddedBy,
        sharedRequests,
        sharedResponses,
      }));
    } catch (error) {
      setCoupleBoth(c);
      throw error;
    }
    sendPush({ event: 'watchlist_response', coupleId: c.id, movieId, accepted: accept });
  }, [backend, enqueue, sendPush, setCoupleBoth]);

  const dismissSharedResponse = useCallback(async (movieId: string) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const c = coupleRef.current;
    if (!c || !c.sharedResponses?.[movieId]) return;
    const sharedResponses = Object.fromEntries(Object.entries(c.sharedResponses).filter(([id]) => id !== movieId));
    const updated = { ...c, sharedResponses };
    setCoupleBoth(updated);
    try {
      await enqueue(() => backend.updateCouple(c.id, {
        sharedWatchlist: c.sharedWatchlist,
        priorityWatchlist: c.priorityWatchlist ?? [],
        sharedAddedBy: c.sharedAddedBy ?? {},
        sharedRequests: c.sharedRequests ?? {},
        sharedResponses,
      }));
    } catch (error) {
      setCoupleBoth(c);
      throw error;
    }
  }, [backend, enqueue, setCoupleBoth]);

  const toggleFavorite = useCallback(async (movieId: string) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const nextTaste = toggleFavoriteInTaste(cur.taste, movieId);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const toggleFavoritePerson = useCallback(async (name: string, role: 'director' | 'actor') => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const key = role === 'director' ? 'favoriteDirectors' : 'favoriteActors';
    const current = cur.taste[key];
    const next = current.includes(name) ? current.filter((person) => person !== name) : [...current, name];
    const nextTaste = { ...cur.taste, [key]: next };
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const toggleDislike = useCallback(async (movieId: string) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const nextTaste = toggleDislikeInTaste(cur.taste, movieId);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const setWatched = useCallback(async (movieId: string, watched = true) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const list = watched ? [...new Set([...cur.taste.watched, movieId])] : cur.taste.watched.filter((id) => id !== movieId);
    const nextTaste = {
      ...cur.taste,
      watched: list,
      inProgress: watched ? (cur.taste.inProgress ?? []).filter((id) => id !== movieId) : (cur.taste.inProgress ?? []),
      watchlist: watched ? cur.taste.watchlist.filter((id) => id !== movieId) : cur.taste.watchlist,
      priorityWatchlist: watched ? (cur.taste.priorityWatchlist ?? []).filter((id) => id !== movieId) : (cur.taste.priorityWatchlist ?? []),
    };
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const setInProgress = useCallback(async (movieId: string, inProgress = true) => {
    const cur = profileRef.current;
    if (!cur) throw new Error('Sign in first.');
    const nextTaste = setInProgressInTaste(cur.taste, movieId, inProgress);
    mutationVersion.current += 1;
    setProfileBoth({ ...cur, taste: nextTaste });
    await enqueue(() => backend.updateProfile(cur.id, { taste: nextTaste }));
  }, [backend, enqueue, setProfileBoth]);

  const engineCatalog = useMemo<MovieMap>(() => ({ ...seedMap, ...knownMovies }), [seedMap, knownMovies]);

  const value = useMemo<AppContextValue>(() => ({
    backendMode: backend.mode,
    movieSource,
    movieSourceReady,
    seedCatalogReady,
    booting,
    passwordRecovery,
    user,
    profile,
    partner,
    couple,
    sessions,
    region: profile?.region || 'US',
    engineCatalog,
    notifications,
    notify,
    dismissNotification,
    enablePushNotifications,
    disablePushNotifications,
    clearBrowserData,
    signIn,
    signUp,
    signOut,
    requestPasswordReset,
    updatePassword,
    updateEmail,
    signOutAll,
    deleteAccount,
    exportMyData,
    enterDemoCouple,
    refresh,
    updateProfile,
    setEvaluationConsent,
    saveTaste,
    setRegion,
    rememberMovie,
    createInviteCode,
    joinCouple,
    joinSessionByInvite,
    createSession,
    updateSession,
    deleteSession,
    touchPresence,
    findSessionByCode,
    getSession,
    subscribeSession,
    submitSwipe,
    undoLastSwipe,
    confirmSelection,
    chooseMovie,
    resetSessionToSwiping,
    finalizeSession,
    markWatched,
    rateMovie,
    saveReview,
    deleteReview,
    toggleWatchlist,
    toggleUpcomingWatchlist,
    requestSharedMovie,
    respondToSharedRequest,
    dismissSharedResponse,
    toggleFavorite,
    toggleFavoritePerson,
    toggleDislike,
    setWatched,
    setInProgress,
  }), [
    backend.mode, movieSource, movieSourceReady, seedCatalogReady, booting, passwordRecovery, user, profile, partner, couple, sessions, engineCatalog,
    notifications, notify, dismissNotification, enablePushNotifications, disablePushNotifications, clearBrowserData, signIn, signUp, signOut, requestPasswordReset, updatePassword, updateEmail, signOutAll, deleteAccount, exportMyData, enterDemoCouple, refresh, updateProfile, setEvaluationConsent,
    saveTaste, setRegion, rememberMovie, createInviteCode, joinCouple, joinSessionByInvite, createSession, updateSession, deleteSession, touchPresence, findSessionByCode,
    getSession, subscribeSession, submitSwipe, undoLastSwipe, confirmSelection, chooseMovie, resetSessionToSwiping, finalizeSession, markWatched,
    rateMovie, saveReview, deleteReview, toggleWatchlist, toggleUpcomingWatchlist, requestSharedMovie, respondToSharedRequest, dismissSharedResponse, toggleFavorite, toggleFavoritePerson, toggleDislike, setWatched, setInProgress,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
