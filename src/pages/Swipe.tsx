import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import {
  Ban, Bookmark, Check, ChevronRight, Clock, Eye, Heart, HelpCircle, Info, Pause, Play, RotateCcw, Sparkles, Star, Users, X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isOnlineNow } from '../lib/offline';
import { useSession } from '../hooks/useSession';
import { usePresenceHeartbeat } from '../hooks/usePresenceHeartbeat';
import { MoviePoster, Backdrop } from '../components/MoviePoster';
import { ProviderChips } from '../components/ProviderChips';
import { TrailerModal } from '../components/MovieBits';
import { Avatar, EmptyState, ErrorBanner, LoadingBlock, Modal, Spinner } from '../components/Ui';
import type { CandidateScore, Decision, MediaKind, Movie, MovieSession, ReasonScope, RejectReason } from '../types';
import { REJECT_REASONS, featureLabel, kindLabel, mediaKindOf } from '../lib/constants';
import { REOPEN_EXTRA_SWIPES, buildSessionResult, evaluateCompletion, participantIds, remainingForUser, type RankOutput, type RankParams } from '../lib/recommendation';
import { describeMood } from '../lib/moodParser';
import { fetchTvmazeShow, getCachedTvmazeShow, getSeedItems, imageUrl, isTvmazeShowId, posterUrl } from '../lib/movieService';
import { formatShortDate, formatTitleRuntime, percentage } from '../lib/format';
import { isPresenceOnline, lastSeenText, withPresenceSeenAt } from '../lib/presence';

type SwipeDirection = 'left' | 'right' | 'up';

function hasRealSummary(movie: Movie): boolean {
  return Boolean(movie.overview && movie.overview.trim() && movie.overview !== 'No synopsis is available yet.');
}

/** Keeps a full summary over a compact card, even when the compact card comes from the saved session catalog. */
function preferRicherMovie(current: Movie | null | undefined, next: Movie | null | undefined): Movie | undefined {
  if (!next) return current || undefined;
  if (!current) return next;
  if (hasRealSummary(current) && !hasRealSummary(next)) return current;
  return next;
}

interface CardProps {
  movie: Movie;
  isTop: boolean;
  exitDir: SwipeDirection | null;
  region: string;
  onSwipe: (direction: SwipeDirection) => void;
  onTrailer: (movie: Movie) => void;
  onInfo: (movie: Movie) => void;
  note?: string;
}

function SwipeCard({ movie, isTop, exitDir, region, onSwipe, onTrailer, onInfo, note }: CardProps) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-260, 0, 260], [-11, 0, 11]);
  const passOpacity = useTransform(x, [-140, -30, 0], [1, 0, 0]);
  const likeOpacity = useTransform(x, [0, 30, 140], [0, 0, 1]);
  const superOpacity = useTransform(y, [-130, -30, 0], [1, 0, 0]);
  const [imageFailed, setImageFailed] = useState(false);
  const providers = movie.providers?.[region] || movie.providers?.US || [];
  const src = posterUrl(movie, 'w780') || imageUrl(movie.backdropPath, 'w1280');

  const exit = exitDir === 'left'
    ? { x: -520, y: 20, opacity: 0, rotate: -16, transition: { duration: 0.22, ease: 'easeOut' as const } }
    : exitDir === 'right'
      ? { x: 520, y: 20, opacity: 0, rotate: 16, transition: { duration: 0.22, ease: 'easeOut' as const } }
      : exitDir === 'up'
        ? { x: 0, y: -680, opacity: 0, transition: { duration: 0.24, ease: 'easeOut' as const } }
        : { opacity: 0, transition: { duration: 0.18 } };

  return (
    <motion.div
      className="swipe-card"
      style={{ x, y, rotate, zIndex: isTop ? 20 : 10 }}
      drag={isTop}
      dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }}
      dragElastic={0.82}
      dragSnapToOrigin
      dragMomentum={false}
      onDragEnd={(_, info) => {
        if (!isTop) return;
        const { offset, velocity } = info;
        if (offset.y < -110 || velocity.y < -650) onSwipe('up');
        else if (offset.x > 100 || velocity.x > 600) onSwipe('right');
        else if (offset.x < -100 || velocity.x < -600) onSwipe('left');
      }}
      initial={{ scale: isTop ? 1 : 0.95, y: isTop ? 0 : 12, opacity: isTop ? 1 : 0.75 }}
      animate={{ scale: isTop ? 1 : 0.95, y: isTop ? 0 : 12, opacity: isTop ? 1 : 0.8 }}
      exit={exit}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
    >
      {src && !imageFailed ? (
        <img
          src={src}
          alt={`${movie.title} poster`}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          draggable={false}
          loading={isTop ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={isTop ? 'high' : undefined}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="absolute inset-0"><MoviePoster movie={movie} className="!h-full !rounded-none" /></div>
      )}
      <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(5,5,8,.42) 0%, rgba(5,5,8,0) 24%, rgba(5,5,8,.12) 48%, rgba(5,5,8,.9) 80%, rgba(5,5,8,.99) 100%)' }} />

      {isTop && (
        <>
          <motion.span className="stamp stamp-pass" style={{ opacity: passOpacity }}>Nope</motion.span>
          <motion.span className="stamp stamp-like" style={{ opacity: likeOpacity }}>Interested</motion.span>
          <motion.span className="stamp stamp-super" style={{ opacity: superOpacity }}>Really want this</motion.span>
        </>
      )}

      <div className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {movie.voteAverage > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1.5 text-[11.5px] font-bold text-cream backdrop-blur-md">
              <Star size={12} className="text-amber" fill="currentColor" /> {movie.voteAverage.toFixed(1)}
            </span>
          )}
          {movie.contentRating && <span className="badge !bg-black/50 !text-[10px] text-cream/85 backdrop-blur-md">{movie.contentRating}</span>}
          {movie.kind === 'show' && <span className="badge !bg-brand/85 !text-[10px] !text-[#19090f] backdrop-blur-md">TV show</span>}
          {note && <span className="badge badge-brand !bg-black/55 !text-[10px] backdrop-blur-md"><Sparkles size={10} /> {note}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onTrailer(movie); }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-cream backdrop-blur-md transition-colors hover:bg-black/70"
            aria-label={`Play trailer for ${movie.title}`}
            title="Trailer"
          >
            <Play size={16} fill="currentColor" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onInfo(movie); }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-cream backdrop-blur-md transition-colors hover:bg-black/70"
            aria-label={`More information about ${movie.title}`}
            title="More information"
          >
            <Info size={17} />
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-4 pb-5 sm:p-5 sm:pb-6">
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
          {movie.genres.slice(0, 3).map((g) => <span key={g} className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10.5px] font-bold text-cream/90 backdrop-blur-sm">{g}</span>)}
        </div>
        <h2 className="font-display text-balance text-[1.95rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[2.25rem]">{movie.title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] font-semibold text-cream/75">
          <span>{movie.year}</span>
          <span className="inline-flex items-center gap-1"><Clock size={12} className="text-cream/70" /> {formatTitleRuntime(movie)}</span>
          {movie.kind === 'show' && movie.seasons ? <span>{movie.seasons} season{movie.seasons === 1 ? '' : 's'}</span> : null}
          {movie.kind === 'show' && movie.network ? <span>{movie.network}</span> : null}
          {movie.originalLanguage && movie.originalLanguage !== 'en' && <span className="uppercase">{movie.originalLanguage}</span>}
          {movie.director && movie.kind !== 'show' && <span className="inline-flex items-center gap-1 text-cream/75">· Directed by {movie.director}</span>}
          {movie.director && movie.kind === 'show' && <span className="inline-flex items-center gap-1 text-cream/75">· Created by {movie.director}</span>}
        </div>
        <p className="mt-2.5 line-clamp-4 text-[13px] leading-relaxed text-cream/80">{movie.overview}</p>
        {movie.cast && movie.cast.length > 0 && (
          <p className="mt-2 line-clamp-1 text-[11.5px] text-cream/70">With {movie.cast.slice(0, 3).join(', ')}</p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-cream/70">Streaming</span>
          <ProviderChips providers={providers} max={3} compact emptyLabel="Not listed in your region" className="!gap-1" />
        </div>
      </div>
    </motion.div>
  );
}

export function SwipePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session, setSession, loading, error, refresh } = useSession(id);
  const {
    backendMode, user, profile, partner, couple, engineCatalog, region, movieSource, rememberMovie, submitSwipe, undoLastSwipe, finalizeSession, touchPresence, notify,
  } = useApp();

  const [submitting, setSubmitting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [exitDir, setExitDir] = useState<SwipeDirection | null>(null);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [pendingPass, setPendingPass] = useState<Movie | null>(null);
  const [selectedReason, setSelectedReason] = useState<RejectReason | null>(null);
  const [reasonScope, setReasonScope] = useState<ReasonScope>('session');
  const [trailerMovie, setTrailerMovie] = useState<Movie | null>(null);
  const [infoMovie, setInfoMovie] = useState<Movie | null>(null);
  const [sameDeviceActor, setSameDeviceActor] = useState<string | null>(() => {
    try { return id ? sessionStorage.getItem(`scenemate.sameDeviceTurn.${id}`) : null; } catch { return null; }
  });
  const [actionError, setActionError] = useState('');
  const submittingRef = useRef(false);
  const finalizingRef = useRef(false);

  usePresenceHeartbeat({
    sessionId: id,
    userId: user?.id,
    session,
    active: session?.status === 'swiping',
    blocked: () => submittingRef.current || finalizingRef.current,
    touchPresence,
    onSaved: (seenAt) => {
      const me = user?.id;
      if (!me || submittingRef.current) return;
      setSession((prev) => (prev ? withPresenceSeenAt(prev, me, seenAt) : prev));
    },
  });

  const isSolo = session?.mode === 'solo';
  const isSameDevice = session?.mode === 'same_device';
  const actor = session ? (isSameDevice ? (sameDeviceActor && session.memberIds.includes(sameDeviceActor) ? sameDeviceActor : session.hostId) : user?.id || session.hostId) : null;

  const resolveProfile = useCallback((uid: string | undefined) => {
    if (!uid) return null;
    if (uid === user?.id) return profile;
    if (partner?.id === uid) return partner;
    return null;
  }, [user?.id, profile, partner]);

  const canonicalA = session?.memberIds[0];
  const canonicalB = session?.memberIds[1] || session?.memberIds[0];
  const profileA = resolveProfile(canonicalA);
  const profileB = resolveProfile(canonicalB);
  const paramsReady = Boolean(session && user && profileA && profileB);

  const sessionKind: MediaKind = session?.filters?.kind === 'show' ? 'show' : 'movie';
  const noun = kindLabel(sessionKind);
  const nounPlural = kindLabel(sessionKind, true);

  // Full-catalog shows start with compact data. Their TVMaze summary and cast load ahead of time
  // and stay remembered in memory and localStorage, so returning cards never show a placeholder.
  const [hydrated, setHydrated] = useState<Record<string, Movie>>({});
  const hydratingRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const catalogMap = useMemo(() => {
    const map: Record<string, Movie> = { ...engineCatalog };
    if (session?.catalog?.length) {
      for (const m of session.catalog) {
        const cached = isTvmazeShowId(m.id) ? getCachedTvmazeShow(m.id) : null;
        map[m.id] = preferRicherMovie(map[m.id], preferRicherMovie(cached, m))!;
      }
    }
    for (const m of Object.values(hydrated)) {
      map[m.id] = preferRicherMovie(map[m.id], m)!;
    }
    return map;
  }, [session?.catalog, engineCatalog, hydrated]);

  const sessionMovies = useMemo(() => {
    if (session?.catalog?.length) return session.catalog;
    const all = Object.values(engineCatalog).filter((m) => mediaKindOf(m) === sessionKind && m.posterPath && m.backdropPath && m.runtime > 0 && m.genres.length > 0 && m.overview);
    return all.length ? all : getSeedItems().filter((m) => mediaKindOf(m) === sessionKind);
  }, [session?.catalog, engineCatalog, sessionKind]);

  const makeParams = useCallback((sess: MovieSession): RankParams | null => {
    if (!profileA || !profileB) return null;
    return { movies: sessionMovies, session: sess, profileA, profileB, couple, catalog: catalogMap };
  }, [sessionMovies, profileA, profileB, couple, catalogMap]);

  const built = useMemo(() => {
    if (!session || !paramsReady) return null;
    const params = makeParams(session);
    return params ? buildSessionResult(params) : null;
  }, [session, paramsReady, makeParams]);

  const output: RankOutput | null = built?.output || null;
  const counts = output?.models.session.swipesByUser || {};
  const actorProfile = resolveProfile(actor || undefined);
  const actorInProgress = sessionKind === 'show' ? new Set(actorProfile?.taste.inProgress ?? []) : null;
  const remaining = session && output && actor
    ? remainingForUser(output.ranked, session, actor).filter((c) => !actorInProgress?.has(c.movieId))
    : [];
  const stack: Movie[] = remaining.slice(0, 2).map((c) => catalogMap[c.movieId]).filter(Boolean);
  const topCandidate: CandidateScore | undefined = remaining[0];
  const topMovie = stack[0] || null;

  const upcomingKey = remaining.slice(0, 3).map((c) => c.movieId).join('|');
  useEffect(() => {
    if (sessionKind !== 'show' || movieSource !== 'demo') return;
    // Load the top card and the next two cards together, so the next show is ready before it reaches the top.
    for (const candidate of remaining.slice(0, 3)) {
      const movie = catalogMap[candidate.movieId];
      if (!movie || !isTvmazeShowId(movie.id)) continue;
      if (hasRealSummary(movie)) continue;
      if (hydrated[movie.id] || hydratingRef.current.has(movie.id)) continue;
      hydratingRef.current.add(movie.id);
      fetchTvmazeShow(movie.id, region)
        .then((full) => {
          if (!mountedRef.current || !hasRealSummary(full)) return;
          setHydrated((prev) => ({ ...prev, [full.id]: full }));
          rememberMovie(full);
        })
        .catch(() => { /* Keep the compact card when TVMaze details are unavailable. */ })
        .finally(() => { hydratingRef.current.delete(movie.id); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upcomingKey, catalogMap, sessionKind, movieSource, region, hydrated, rememberMovie]);
  const lastOwnSwipe = useMemo(() => {
    if (!session || !actor) return null;
    return [...session.swipes].filter((s) => s.userId === actor).sort((a, b) => b.at - a.at)[0] || null;
  }, [session, actor]);

  const participantNames: Record<string, string> = {};
  for (const uid of session?.memberIds || []) {
    participantNames[uid] = uid === user?.id ? profile?.displayName || 'You' : partner?.displayName || 'Partner';
  }
  const firstName = (uid: string) => (participantNames[uid] || 'They').split(' ')[0];
  const otherId = session?.memberIds.find((uid) => uid !== actor);
  const otherParticipant = otherId ? session?.participants?.[otherId] : undefined;
  const partnerOnline = isPresenceOnline(otherParticipant);
  const partnerPresence = lastSeenText(otherParticipant);
  const passDevice = (nextActorId: string) => {
    setSameDeviceActor(nextActorId);
    try { if (id) sessionStorage.setItem(`scenemate.sameDeviceTurn.${id}`, nextActorId); } catch { /* ignore */ }
  };
  const minSwipes = isSolo ? 8 : 10;
  const ids = session ? participantIds(session) : [];
  const totalCount = ids.reduce((sum, uid) => sum + (counts[uid] || 0), 0);
  const requiredPerUser = ids.map((uid) => {
    if (!session || session.reopenedAtSwipes === undefined) return minSwipes;
    const beforeReopen = session.swipes.slice(0, session.reopenedAtSwipes).filter((swipe) => swipe.userId === uid).length;
    return Math.max(minSwipes, beforeReopen + REOPEN_EXTRA_SWIPES);
  });
  const totalRequired = requiredPerUser.reduce((sum, value) => sum + value, 0) || minSwipes;
  const progress = Math.min(1, totalCount / totalRequired);
  const topScore = topCandidate ? output?.ranked.find((c) => c.movieId === topCandidate.movieId) : null;
  const infoCandidate = infoMovie && output ? output.ranked.find((c) => c.movieId === infoMovie.id) : null;
  const remainingForOther = session && output && otherId ? remainingForUser(output.ranked, session, otherId).length : 0;

  // Redirect if the room state moved on.
  useEffect(() => {
    if (!session) return;
    if (session.status === 'lobby') navigate(`/night/${session.id}/lobby`, { replace: true });
    else if (['ready', 'revealed', 'needs_choice', 'confirmed'].includes(session.status)) navigate(`/night/${session.id}/reveal`, { replace: true });
  }, [session, navigate]);

  // Intelligent completion check after every swipe or profile update.
  useEffect(() => {
    if (!session || session.status !== 'swiping' || !paramsReady || submitting || finalizingRef.current) return;
    // Cloud rooms cannot finalize offline. Queued swipes finish after reconnect and refresh.
    if (backendMode === 'cloud' && !isOnlineNow()) return;
    const params = makeParams(session);
    if (!params) return;
    const decision = evaluateCompletion(params);
    const noEligible = decision.output.eligibleCount === 0;
    const allExhausted = session.memberIds.every((uid) => remainingForUser(decision.output.ranked, session, uid).length === 0);
    const justReopened = session.reopenedAtSwipes !== undefined && session.reopenedAtSwipes === session.swipes.length;
    if (justReopened && !allExhausted && decision.output.eligibleCount > 0) return;
    let patch: Parameters<typeof finalizeSession>[1] | null = null;

    if (decision.status === 'ready' && decision.result) {
      patch = {
        status: 'ready', result: decision.result, selectedMovieId: decision.result.movieId,
        alternatives: decision.result.alternatives, shortlist: decision.result.shortlist, confirmations: [],
      };
    } else if (decision.status === 'needs_choice') {
      patch = decision.result
        ? {
          status: 'needs_choice', result: decision.result, selectedMovieId: decision.result.movieId,
          alternatives: decision.result.alternatives, shortlist: decision.result.shortlist, confirmations: [],
        }
        : { status: 'needs_choice', result: undefined, selectedMovieId: undefined, alternatives: [], shortlist: [], confirmations: [] };
    } else if (noEligible) {
      patch = { status: 'needs_choice', result: undefined, selectedMovieId: undefined, alternatives: [], shortlist: [], confirmations: [] };
    } else if (allExhausted && (session.swipes.length > 0 || noEligible)) {
      patch = decision.result
        ? {
          status: decision.result.strong ? 'ready' : 'needs_choice', result: decision.result, selectedMovieId: decision.result.movieId,
          alternatives: decision.result.alternatives, shortlist: decision.result.shortlist, confirmations: [],
        }
        : { status: 'needs_choice', result: undefined, selectedMovieId: undefined, alternatives: [], shortlist: [], confirmations: [] };
    }
    if (!patch) return;

    finalizingRef.current = true;
    setFinalizing(true);
    finalizeSession(session.id, patch)
      .then((saved) => {
        setSession(saved);
        navigate(`/night/${saved.id}/reveal`, { replace: true });
      })
      .catch((e) => {
        finalizingRef.current = false;
        setFinalizing(false);
        notify(e instanceof Error ? e.message : 'Could not finish the session.', 'error');
      });
  }, [session, paramsReady, submitting, makeParams, finalizeSession, navigate, setSession, notify, backendMode]);

  const commitDecision = useCallback(async (movie: Movie, decision: Decision, reason?: RejectReason, scope?: ReasonScope) => {
    if (!session || !actor || submittingRef.current || finalizingRef.current) return false;
    const previousSession = session;
    submittingRef.current = true;
    setSubmitting(true);
    setActionError('');
    const direction: SwipeDirection | null = decision === 'like' || decision === 'save' || decision === 'maybe' || decision === 'watched' || decision === 'in_progress'
      ? 'right'
      : decision === 'super' ? 'up' : decision === 'pass' || decision === 'never' ? 'left' : null;
    if (direction) setExitDir(direction);
    const at = Date.now();
    const optimistic = {
      ...session,
      swipes: [...session.swipes, { movieId: movie.id, userId: actor, decision, ...(reason ? { reason } : {}), ...(scope ? { scope } : {}), at, sessionId: session.id }],
      status: 'swiping' as const,
    };
    setSession(optimistic);
    setReasonOpen(false);
    setPendingPass(null);
    try {
      const saved = await submitSwipe(session.id, { movieId: movie.id, decision, reason, scope, at, userId: actor });
      setSession(saved);
      return true;
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not save that swipe.');
      setSession(previousSession);
      await refresh(true);
      return false;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [session, actor, submitSwipe, setSession, refresh]);

  const markInProgress = useCallback(async (movie: Movie) => {
    if (sessionKind !== 'show') return;
    if (await commitDecision(movie, 'in_progress')) notify('Marked as in progress.', 'success');
  }, [sessionKind, commitDecision, notify]);

  const openPassSheet = useCallback((movie: Movie) => {
    if (submittingRef.current || finalizingRef.current) return;
    setPendingPass(movie);
    setSelectedReason(null);
    setReasonScope('session');
    setReasonOpen(true);
  }, []);

  const handleUndo = useCallback(async () => {
    if (!session || !actor || !lastOwnSwipe || submittingRef.current || finalizingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setActionError('');
    setExitDir(null);
    try {
      const saved = await undoLastSwipe(session.id, lastOwnSwipe, actor);
      setSession(saved);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not undo that swipe.');
      setSession(session);
      await refresh(true);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [session, actor, lastOwnSwipe, undoLastSwipe, setSession, refresh]);

  const handleEarlyFinish = useCallback(async () => {
    if (!session || submittingRef.current || finalizingRef.current) return;
    setActionError('');
    if (session.swipes.length < 1) {
      notify('Swipe at least once first, then ask us to decide early.', 'info');
      return;
    }
    finalizingRef.current = true;
    setFinalizing(true);
    try {
      const params = makeParams(session);
      if (!params) throw new Error('Taste profiles are still loading.');
      const decision = evaluateCompletion(params);
      if (!decision.result) {
        const saved = await finalizeSession(session.id, { status: 'needs_choice', result: undefined, selectedMovieId: undefined, alternatives: [], shortlist: [], confirmations: [] });
        setSession(saved);
        navigate(`/night/${saved.id}/reveal`, { replace: true });
        return;
      }
      const result = decision.result;
      const saved = await finalizeSession(session.id, {
        status: 'ready', result, selectedMovieId: result.movieId, alternatives: result.alternatives, shortlist: result.shortlist, confirmations: [],
      });
      setSession(saved);
      navigate(`/night/${saved.id}/reveal`, { replace: true });
    } catch (e) {
      finalizingRef.current = false;
      setFinalizing(false);
      notify(e instanceof Error ? e.message : 'Could not finish the session.', 'error');
    }
  }, [session, makeParams, finalizeSession, setSession, navigate, notify]);

  const canSwipe = Boolean(topMovie && !submitting && !finalizing && session?.status === 'swiping');

  // Keyboard shortcuts.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || reasonOpen || trailerMovie || infoMovie) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!canSwipe || !topMovie) return;
      const key = event.key;
      if (key === 'ArrowRight') { event.preventDefault(); void commitDecision(topMovie, 'like'); }
      else if (key === 'ArrowLeft') { event.preventDefault(); openPassSheet(topMovie); }
      else if (key === 'ArrowUp') { event.preventDefault(); void commitDecision(topMovie, 'super'); }
      else if (key === 'm' || key === 'M') { event.preventDefault(); void commitDecision(topMovie, 'maybe'); }
      else if (sessionKind === 'show' && (key === 'p' || key === 'P')) { event.preventDefault(); void markInProgress(topMovie); }
      else if (key === 'w' || key === 'W') { event.preventDefault(); void commitDecision(topMovie, 'watched'); }
      else if (key === 'b' || key === 'B') { event.preventDefault(); void commitDecision(topMovie, 'save'); }
      else if (key === 'n' || key === 'N') { event.preventDefault(); void commitDecision(topMovie, 'never'); }
      else if (key === 'u' || key === 'U' || key === 'z' || key === 'Z') { event.preventDefault(); void handleUndo(); }
      else if (key === 'i' || key === 'I') { event.preventDefault(); setInfoMovie(topMovie); }
      else if (key === 't' || key === 'T') { event.preventDefault(); setTrailerMovie(topMovie); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSwipe, topMovie, reasonOpen, trailerMovie, infoMovie, sessionKind, commitDecision, markInProgress, openPassSheet, handleUndo]);

  if (!user) return null;
  if (loading && !session) {
    return <div className="flex h-[100dvh] items-center justify-center bg-canvas"><LoadingBlock label="Shuffling tonight’s queue…" /></div>;
  }
  if (error || !session) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-lg">
          <EmptyState icon={X} title="This movie night is not available" text={error || 'The room may have ended, or you are not part of it.'} action={<button type="button" onClick={() => void refresh()} className="btn btn-primary">Try again</button>} />
        </div>
      </div>
    );
  }
  if (!session.memberIds.includes(user.id)) return <EmptyState icon={X} title="Not your room" text="This movie night belongs to another couple." className="min-h-[80dvh]" />;
  if (!isSolo && (!partner || !profileA || !profileB)) {
    return <div className="flex h-[100dvh] items-center justify-center bg-canvas"><LoadingBlock label="Loading both taste profiles…" /></div>;
  }
  if (session.status !== 'swiping') {
    return <div className="flex h-[100dvh] items-center justify-center bg-canvas"><LoadingBlock label={finalizing || finalizingRef.current ? 'Reading the room…' : 'Opening the moment of truth…'} /></div>;
  }

  const backdropMovie = topMovie || session.catalog?.[0] || session.catalog?.[session.catalog.length - 1] || null;
  const displayNameFor = (uid: string | null | undefined) => (uid ? firstName(uid) : 'Partner');
  const actorName = displayNameFor(actor);
  const otherHasCards = remainingForOther > 0;
  const partnerCount = otherId ? counts[otherId] || 0 : 0;
  const myCount = actor ? counts[actor] || 0 : 0;

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-canvas text-cream">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {/* Blurred cinematic backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {backdropMovie && <Backdrop movie={backdropMovie} className="h-full w-full scale-110 object-cover opacity-25 blur-3xl" size="w1280" />}
        <div className="absolute inset-0" style={{ background: 'radial-gradient(80% 60% at 50% 0%, rgba(155,123,255,.12), transparent 60%), linear-gradient(180deg, rgba(8,8,11,.65) 0%, rgba(8,8,11,.82) 55%, rgba(8,8,11,.98) 100%)' }} />
      </div>

      {/* Header */}
      <header className="safe-top relative z-30 flex-none px-4 pt-3 sm:px-6">
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => { notify('Movie night paused. Continue any time from Home.', 'info'); navigate('/'); }}
            className="flex h-10 items-center gap-2 rounded-full border border-white/10 bg-black/35 px-3 text-[12px] font-semibold text-cream/85 backdrop-blur-md transition-colors hover:bg-black/55"
            aria-label="Pause and leave room"
          >
            <Pause size={14} /> <span className="hidden sm:inline">Pause</span>
          </button>

          <div className="min-w-0 text-center">
            <p className="eyebrow !text-[10px] tracking-[0.2em]">{isSolo ? `Solo ${sessionKind} night` : `Room ${session.code}`}</p>
            <p className="mt-0.5 flex items-center justify-center gap-1.5 truncate text-[12.5px] font-bold text-cream">
              {isSameDevice ? (
                <><Avatar name={actorName} size="sm" className="!h-5 !w-5 !text-[9px]" /> {actorName}’s turn</>
              ) : isSolo ? (
                <>Yours, {firstName(user.id)}</>
              ) : (
                <>
                  <span className={`h-1.5 w-1.5 rounded-full ${partnerOnline ? 'bg-mint' : 'bg-amber'}`} />
                  <span title={partnerOnline ? 'Online now' : partnerPresence}>
                    {partnerOnline ? `${displayNameFor(otherId)} is online` : `${displayNameFor(otherId)} is offline`}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleEarlyFinish()}
            disabled={submitting || finalizing || totalCount < 1}
            className="flex h-10 items-center gap-1.5 rounded-full border border-brand/35 bg-brand/15 px-3 text-[12px] font-bold text-brand-soft backdrop-blur-md transition-colors hover:bg-brand/25 disabled:opacity-40"
            title={totalCount < 1 ? 'Swipe at least once first' : 'Ask SceneMate to pick now'}
          >
            <Sparkles size={14} /> <span>Decide now</span>
          </button>
        </div>

        {/* Progress (counts only; never shows which way someone swiped) */}
        <div className="mx-auto mt-3 w-full max-w-[460px]">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-cream/75">
            {isSolo ? (
              <span><strong className="text-cream">{myCount}</strong> swipe{myCount === 1 ? '' : 's'} · about {minSwipes} for a confident pick</span>
            ) : (
              <>
                <span className={actor === user.id || isSameDevice ? '' : 'text-cream/70'}><strong className={actor === partner?.id || isSameDevice ? 'text-cream' : 'text-cream/80'}>{isSameDevice ? actorName : 'You'}</strong> {isSameDevice ? myCount : counts[user.id] || 0}</span>
                <span className="inline-flex items-center gap-1 text-faint"><Users size={11} /> {isSameDevice ? 'choices stay hidden' : 'private swipes'}</span>
                <span><strong className="text-cream">{displayNameFor(otherId)}</strong> {isSameDevice ? partnerCount : counts[otherId || ''] || 0}</span>
              </>
            )}
          </div>
          <div className="meter !h-1.5"><span style={{ width: `${Math.max(3, progress * 100)}%`, transition: 'width .4s ease' }} /></div>
        </div>
      </header>

      {actionError && <div className="relative z-30 mx-auto mt-2 w-full max-w-[460px] px-4"><ErrorBanner message={actionError} onRetry={() => void refresh(true)} /></div>}

      {/* Deck */}
      <main id="main-content" tabIndex={-1} className="relative z-10 flex min-h-0 flex-1 flex-col px-4 pt-3 sm:px-6">
        <p className="sr-only">Keyboard shortcuts: Right arrow Interested. Left arrow Not interested. Up arrow Super like. M Maybe. W Already watched.{sessionKind === 'show' ? ' P In progress.' : ''} B Save for later. N Never recommend. U Undo. I More information. T Trailer.</p>
        <div className="relative mx-auto min-h-0 w-full max-w-[420px] flex-1">
          <AnimatePresence initial={false}>
            {stack.length > 0 ? (
              [...stack].reverse().map((movie) => {
                const isTop = movie.id === topMovie?.id;
                return (
                  <SwipeCard
                    key={movie.id}
                    movie={movie}
                    isTop={isTop && canSwipe}
                    exitDir={exitDir}
                    region={region}
                    onSwipe={(dir) => {
                      if (!isTop || !canSwipe) return;
                      if (dir === 'right') void commitDecision(movie, 'like');
                      else if (dir === 'up') void commitDecision(movie, 'super');
                      else openPassSheet(movie);
                    }}
                    onTrailer={(m) => setTrailerMovie(m)}
                    onInfo={(m) => setInfoMovie(m)}
                    note={isTop && topScore && topScore.parts.session > 0.64 && (counts[actor || ''] || 0) > 0 ? 'Following tonight’s swipes' : undefined}
                  />
                );
              })
            ) : (
              <motion.div key="empty-deck" className="absolute inset-0 flex flex-col items-center justify-center rounded-[1.75rem] border border-white/[0.08] bg-white/[0.035] px-6 text-center backdrop-blur" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                {finalizing || submitting ? (
                  <>
                    <Spinner className="h-7 w-7 text-brand" />
                    <p className="font-display mt-4 text-[1.7rem] font-medium leading-tight tracking-[-0.02em]">Reading the room…</p>
                    <p className="mt-2 max-w-[280px] text-[12.5px] leading-relaxed text-muted">Weighing both tastes, tonight’s swipes and the best remaining {nounPlural}.</p>
                  </>
                ) : (
                  <>
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand/15 text-brand"><Users size={24} /></span>
                    <h2 className="font-display mt-4 text-[1.8rem] font-medium leading-tight tracking-[-0.02em]">{isSameDevice && otherHasCards ? `${actorName} has seen every ${noun} here.` : isSolo ? `You have seen every ${noun} here.` : `You have seen every ${noun} here, ${firstName(user.id)}.`}</h2>
                    <p className="mt-2 max-w-[300px] text-[12.5px] leading-relaxed text-muted">
                      {isSameDevice && otherHasCards
                        ? `Pass the device to ${displayNameFor(otherId)} so they can finish their stack. Your swipes are already shaping the queue.`
                        : isSolo
                          ? 'We are checking whether there is enough signal to pick. If not, you can relax a filter or choose from the shortlist.'
                          : `${displayNameFor(otherId)} still has ${nounPlural} to review. The result appears for both of you as soon as the room is ready.`}
                    </p>
                    {isSameDevice && otherHasCards && otherId && (
                      <button type="button" onClick={() => passDevice(otherId)} className="btn btn-primary mt-5"><RotateCcw size={15} /> Pass device to {displayNameFor(otherId)}</button>
                    )}
                    {!isSameDevice && !isSolo && (
                      <button type="button" onClick={() => void handleEarlyFinish()} disabled={submitting || finalizing} className="btn btn-primary mt-5"><Sparkles size={15} /> Decide now with current signal</button>
                    )}
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Actions */}
      <footer className="safe-bottom relative z-30 flex-none px-4 pb-2 pt-2.5 sm:px-6">
        <div className="mx-auto w-full max-w-[420px]">
          {isSameDevice && otherId && (
            <button
              type="button"
              onClick={() => passDevice(otherId)}
              className="mx-auto mb-2.5 flex items-center gap-2 rounded-full border border-plum/30 bg-plum/10 px-3.5 py-2 text-[11.5px] font-bold text-plum transition-colors hover:bg-plum/20"
            >
              <RotateCcw size={13} /> Pass device to {displayNameFor(otherId)}
            </button>
          )}

          <div className="flex items-center justify-center gap-4 sm:gap-5">
            <button type="button" className="swipe-action swipe-pass !h-[54px] !w-[54px]" onClick={() => topMovie && openPassSheet(topMovie)} disabled={!canSwipe} aria-label="Not interested" title="Not interested (←)" aria-keyshortcuts="ArrowLeft">
              <X size={25} strokeWidth={2.4} />
            </button>
            <button type="button" className="swipe-action swipe-maybe !h-[46px] !w-[46px]" onClick={() => topMovie && void commitDecision(topMovie, 'maybe')} disabled={!canSwipe} aria-label="Maybe" title="Maybe (M)" aria-keyshortcuts="M">
              <HelpCircle size={20} />
            </button>
            <button type="button" className="swipe-action swipe-super !h-[54px] !w-[54px]" onClick={() => topMovie && void commitDecision(topMovie, 'super')} disabled={!canSwipe} aria-label="Super like: really want to watch" title="Really want to watch (↑)" aria-keyshortcuts="ArrowUp">
              <Star size={24} fill="currentColor" strokeWidth={1.4} />
            </button>
            <button type="button" className="swipe-action swipe-like !h-[58px] !w-[58px]" onClick={() => topMovie && void commitDecision(topMovie, 'like')} disabled={!canSwipe} aria-label="Interested" title="Interested (→)" aria-keyshortcuts="ArrowRight">
              <Heart size={26} fill="currentColor" strokeWidth={1.5} />
            </button>
          </div>

          <div className={`mt-3 grid ${sessionKind === 'show' ? 'grid-cols-5 gap-1' : 'grid-cols-4 gap-1.5'}`}>
            <button type="button" onClick={() => void handleUndo()} disabled={!lastOwnSwipe || submitting || finalizing} className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.035] py-2 text-[11px] font-semibold text-muted transition-colors hover:bg-white/[0.08] hover:text-cream disabled:opacity-30" title="Undo last swipe (U)" aria-label="Undo last swipe" aria-keyshortcuts="U">
              <RotateCcw size={13} /> Undo
            </button>
            <button type="button" onClick={() => topMovie && void commitDecision(topMovie, 'watched')} disabled={!canSwipe} className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.035] py-2 text-[11px] font-semibold text-muted transition-colors hover:bg-white/[0.08] hover:text-cream disabled:opacity-30" title="Already watched (W)" aria-label="Already watched" aria-keyshortcuts="W">
              <Eye size={13} /> Seen
            </button>
            {sessionKind === 'show' && (
              <button type="button" onClick={() => topMovie && void markInProgress(topMovie)} disabled={!canSwipe} className="flex items-center justify-center gap-1 whitespace-nowrap rounded-full border border-white/[0.08] bg-white/[0.035] py-2 text-[10.5px] font-semibold text-muted transition-colors hover:bg-white/[0.08] hover:text-cream disabled:opacity-30 sm:text-[11px]" title="Mark as in progress (P)" aria-label="Mark as in progress" aria-keyshortcuts="P">
                <Play size={12} /> Watching
              </button>
            )}
            <button type="button" onClick={() => topMovie && void commitDecision(topMovie, 'save')} disabled={!canSwipe} className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.035] py-2 text-[11px] font-semibold text-muted transition-colors hover:bg-white/[0.08] hover:text-cream disabled:opacity-30" title="Save for later (B)" aria-label="Save for later" aria-keyshortcuts="B">
              <Bookmark size={13} /> Save
            </button>
            <button type="button" onClick={() => topMovie && void commitDecision(topMovie, 'never')} disabled={!canSwipe} className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.035] py-2 text-[11px] font-semibold text-muted transition-colors hover:bg-danger/15 hover:text-red-200 disabled:opacity-30" title="Never recommend this film (N)" aria-label="Never recommend" aria-keyshortcuts="N">
              <Ban size={13} /> Never
            </button>
          </div>

          <p className="mt-2 hidden text-center text-[10.5px] leading-relaxed text-faint md:block">
            Drag or use keys: ← not interested · → interested · ↑ really want · M maybe · {sessionKind === 'show' ? 'P in progress · ' : ''}W seen · B save · N never · U undo · I info · T trailer
          </p>
        </div>
      </footer>

      {/* Reject reason sheet */}
      <Modal
        open={reasonOpen && Boolean(pendingPass)}
        onClose={() => { setReasonOpen(false); setPendingPass(null); }}
        eyebrow="Not interested"
        title={pendingPass ? `Why not ${pendingPass.title}?` : 'Why not this one?'}
      >
        <p className="text-[13px] leading-relaxed text-muted">This is optional. A quick reason helps tonight’s queue learn, and permanent reasons shape your long-term taste too.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {REJECT_REASONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => { setSelectedReason(r.id); setReasonScope(r.defaultScope); }}
              className={`chip chip-sm ${selectedReason === r.id ? '!border-danger/50 !bg-danger/15 !text-red-100' : ''}`}
              aria-pressed={selectedReason === r.id}
            >
              {r.label}
            </button>
          ))}
        </div>
        {selectedReason && (
          <div className="mt-5 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
            <p className="text-[12px] font-bold text-cream">How long should this reason count?</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setReasonScope('session')} aria-pressed={reasonScope === 'session'} className={`rounded-xl border px-3 py-2.5 text-left ${reasonScope === 'session' ? 'border-brand/50 bg-brand/10' : 'border-white/10'}`}>
                <span className="block text-[12px] font-bold text-cream">Just tonight</span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-faint">Only changes this night.</span>
              </button>
              <button type="button" onClick={() => setReasonScope('permanent')} aria-pressed={reasonScope === 'permanent'} className={`rounded-xl border px-3 py-2.5 text-left ${reasonScope === 'permanent' ? 'border-brand/50 bg-brand/10' : 'border-white/10'}`}>
                <span className="block text-[12px] font-bold text-cream">Always for me</span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-faint">Also trains your long-term profile.</span>
              </button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-faint">
              {reasonScope === 'permanent'
                ? `We will remember “${REJECT_REASONS.find((r) => r.id === selectedReason)?.label.toLowerCase()}” as a lasting preference.`
                : 'We will only use this for tonight. Your long-term profile barely moves.'}
            </p>
          </div>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => { setReasonOpen(false); setPendingPass(null); }} className="btn btn-ghost">Keep it in the deck</button>
          <button type="button" onClick={() => pendingPass && void commitDecision(pendingPass, 'pass')} className="btn btn-secondary">
            {selectedReason ? 'Skip reason & pass' : 'Not interested'}
          </button>
          {selectedReason && (
            <button type="button" onClick={() => pendingPass && void commitDecision(pendingPass, 'pass', selectedReason, reasonScope)} className="btn btn-primary">
              <Check size={15} /> Pass with reason
            </button>
          )}
        </div>
      </Modal>

      {/* More info */}
      <Modal open={Boolean(infoMovie)} onClose={() => setInfoMovie(null)} eyebrow={infoMovie ? `${infoMovie.year} · ${infoMovie.genres.join(' / ')}` : undefined} title={infoMovie?.title} wide>
        {infoMovie && (
          <div className="grid gap-5 sm:grid-cols-[140px_1fr]">
            <div>
              <MoviePoster movie={infoMovie} className="!rounded-2xl" />
              <div className="mt-3 space-y-1.5 text-[11.5px] text-faint">
                <p><Clock size={11} className="mr-1 inline" /> {formatTitleRuntime(infoMovie)}</p>
                {infoMovie.voteAverage > 0 && <p><Star size={11} className="mr-1 inline text-amber" fill="currentColor" /> {infoMovie.voteAverage.toFixed(1)} from {Math.round(infoMovie.voteCount).toLocaleString()} TMDB votes</p>}
              </div>
            </div>
            <div>
              <p className="text-[13.5px] leading-relaxed text-cream/85">{infoMovie.overview}</p>
              <dl className="mt-4 grid grid-cols-[90px_1fr] gap-x-3 gap-y-2.5 text-[12px]">
                {infoMovie.director && <><dt className="text-faint">{infoMovie.kind === 'show' ? 'Created by' : 'Director'}</dt><dd className="text-cream/90">{infoMovie.director}</dd></>}
                {infoMovie.cast && infoMovie.cast.length > 0 && <><dt className="text-faint">Cast</dt><dd className="leading-relaxed text-cream/90">{infoMovie.cast.slice(0, 5).join(', ')}</dd></>}
                {infoMovie.tagline && <><dt className="text-faint">Tagline</dt><dd className="italic text-cream/75">“{infoMovie.tagline}”</dd></>}
                <dt className="text-faint">Streaming</dt><dd><ProviderChips providers={infoMovie.providers?.[region] || infoMovie.providers?.US || []} max={5} compact emptyLabel="No provider listed for your region" /></dd>
              </dl>
              {infoCandidate && (
                <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                  <p className="eyebrow !text-[10px]">Why it is in the queue</p>
                  <div className="mt-2.5 grid grid-cols-2 gap-3 text-[11.5px]">
                    <div>
                      <div className="mb-1 flex justify-between"><span className="text-faint">{profileA?.displayName.split(' ')[0] || 'You'} fit</span><span className="font-bold text-cream">{percentage(infoCandidate.tasteA)}</span></div>
                      <div className="meter"><span style={{ width: `${infoCandidate.tasteA * 100}%` }} /></div>
                    </div>
                    {!isSolo && (
                      <div>
                        <div className="mb-1 flex justify-between"><span className="text-faint">{profileB?.displayName.split(' ')[0] || 'Partner'} fit</span><span className="font-bold text-cream">{percentage(infoCandidate.tasteB)}</span></div>
                        <div className="meter"><span style={{ width: `${infoCandidate.tasteB * 100}%` }} /></div>
                      </div>
                    )}
                  </div>
                  {infoCandidate.topSharedFeatures.length > 0 && (
                    <p className="mt-3 text-[12px] leading-relaxed text-muted">Matches {infoCandidate.topSharedFeatures.slice(0, 3).map((f) => featureLabel(f)).join(', ')}.</p>
                  )}
                </div>
              )}
              <Link to={`/movie/${infoMovie.id}`} className="btn btn-secondary btn-sm mt-4" onClick={() => setInfoMovie(null)}>Open full {kindLabel(mediaKindOf(infoMovie))} page <ChevronRight size={14} /></Link>
            </div>
          </div>
        )}
      </Modal>

      <TrailerModal movie={trailerMovie} open={Boolean(trailerMovie)} onClose={() => setTrailerMovie(null)} />
    </div>
  );
}
