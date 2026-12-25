import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight, Bookmark, Check, ChevronRight, Clock, ExternalLink, Eye, Heart, Home, Play, RefreshCw, RotateCcw, SlidersHorizontal, Sparkles, Star, Users, Wifi, WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useSession } from '../hooks/useSession';
import { usePresenceHeartbeat } from '../hooks/usePresenceHeartbeat';
import { Logo, LogoMark } from '../components/Logo';
import { MoviePoster, Backdrop } from '../components/MoviePoster';
import { ProviderChips } from '../components/ProviderChips';
import { RatingStars } from '../components/RatingStars';
import { TrailerModal } from '../components/MovieBits';
import { Avatar, EmptyState, ErrorBanner, LoadingBlock, Spinner } from '../components/Ui';
import type { CandidateScore, ConfidenceComponents, Movie, MovieSession, NightFilters } from '../types';
import { defaultFilters, featureLabel, kindLabel, mediaKindOf, STRONG_CONFIDENCE } from '../lib/constants';
import {
  buildSessionResult, combineMoods, type RankParams,
} from '../lib/recommendation';
import { getMovieFeatures } from '../lib/features';
import { formatRuntime, formatShortDate, formatTitleRuntime, joinWithAnd, percentage, safeWatchUrl } from '../lib/format';
import { isPresenceOnline, lastSeenText, withPresenceSeenAt } from '../lib/presence';
import { matchesMoodTopic, moodFeatures, moodLabel, moodTopicLabel } from '../lib/moodParser';
import { fetchTvmazeShow, getSeedItems, isTvmazeShowId, refreshMovieProviders } from '../lib/movieService';

function RevealCurtain({ movie, names, onDone }: { movie: Movie; names: string; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 2900);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-hidden bg-[#050507] px-6 text-center"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.65, ease: 'easeInOut' } }}
      role="dialog"
      aria-modal="true"
      aria-label="Revealing tonight's pick"
    >
      <div className="absolute inset-0">
        <Backdrop movie={movie} className="h-full w-full scale-110 object-cover opacity-20 blur-2xl" size="w1280" />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 55% 55% at 50% 46%, rgba(255,92,138,.2), transparent 65%), radial-gradient(ellipse 80% 80% at 50% 50%, transparent 30%, rgba(5,5,7,.92) 100%)' }} />
      </div>
      <motion.div
        className="absolute inset-x-0 top-0 h-[46%] origin-top bg-[#07070a]"
        initial={{ scaleY: 1 }}
        animate={{ scaleY: 0 }}
        transition={{ delay: 0.35, duration: 1.05, ease: [0.76, 0, 0.24, 1] }}
        style={{ boxShadow: '0 30px 80px rgba(0,0,0,.8)' }}
      />
      <motion.div
        className="absolute inset-x-0 bottom-0 h-[46%] origin-bottom bg-[#07070a]"
        initial={{ scaleY: 1 }}
        animate={{ scaleY: 0 }}
        transition={{ delay: 0.35, duration: 1.05, ease: [0.76, 0, 0.24, 1] }}
      />

      <div className="relative z-10 flex flex-col items-center">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.6 }}>
          <LogoMark size={38} />
        </motion.div>
        <motion.p
          className="eyebrow mt-7 !text-[11px] tracking-[0.28em]"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.65, duration: 0.55 }}
        >
          The room has spoken
        </motion.p>
        <motion.div
          className="relative mt-5 w-[190px] sm:w-[220px]"
          initial={{ opacity: 0, scale: 0.78, y: 24, rotate: -3 }}
          animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
          transition={{ delay: 0.95, type: 'spring', stiffness: 170, damping: 18 }}
        >
          <div className="absolute -inset-6 rounded-[2rem] bg-brand/25 blur-3xl" />
          <div className="relative overflow-hidden rounded-[1.4rem] border border-white/20 shadow-[0_36px_80px_-20px_rgba(0,0,0,.95)]">
            <MoviePoster movie={movie} eager sizes="(min-width: 640px) 240px, 200px" className="!rounded-[1.4rem]" />
          </div>
        </motion.div>
        <motion.h2
          className="font-display mt-7 max-w-[680px] text-balance text-[2.2rem] font-medium leading-[1.02] tracking-[-0.035em] text-cream sm:text-[3.1rem]"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.35, duration: 0.65 }}
        >
          {movie.title}
        </motion.h2>
        <motion.p
          className="mt-2.5 text-[13px] font-semibold text-cream/75"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.65, duration: 0.5 }}
        >
          Tonight’s pick for {names} · {movie.year} · {formatTitleRuntime(movie)}
        </motion.p>
      </div>

      <button type="button" onClick={onDone} autoFocus className="absolute bottom-8 z-20 rounded-full border border-white/20 bg-white/[0.08] px-4 py-2 text-[12px] font-semibold text-cream/85 backdrop-blur transition-colors hover:bg-white/[0.12] hover:text-cream">
        Skip intro
      </button>
    </motion.div>
  );
}

function ConfidenceRow({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div title={hint}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[11.5px]">
        <span className="font-semibold text-cream/80">{label}</span>
        <span className="font-bold text-cream">{percentage(value)}</span>
      </div>
      <div className="meter !h-1.5"><span style={{ width: `${Math.max(2, value * 100)}%` }} /></div>
    </div>
  );
}

const COMPONENT_COPY: { key: keyof ConfidenceComponents; label: string; hint: string }[] = [
  { key: 'profileDepth', label: 'Taste profile depth', hint: 'How much rating, favorite and swipe data exists for both of you.' },
  { key: 'sessionEvidence', label: 'Tonight’s signal', hint: 'How many swipes the room has collected so far.' },
  { key: 'mutualFit', label: 'Strength of the match', hint: 'How highly the selected title scores after all weights are applied.' },
  { key: 'fairness', label: 'Fairness to both', hint: 'Geometric mean of both predicted fit scores. Low if one person is settling.' },
  { key: 'topMargin', label: 'Lead over second place', hint: 'How far the pick is ahead of the next candidate.' },
  { key: 'consistency', label: 'Swipe consistency', hint: 'How often swipes tonight were positive rather than passes.' },
  { key: 'candidatePool', label: 'Viable options', hint: 'How many eligible titles remain in the pool.' },
  { key: 'explicitMatch', label: 'Mutual like', hint: 'Both of you liked or super-liked this exact title tonight.' },
];

export function RevealPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session, setSession, loading, error, refresh } = useSession(id);
  const {
    user, profile, partner, couple, engineCatalog, region, movieSource, rememberMovie,
    confirmSelection, chooseMovie, resetSessionToSwiping, finalizeSession, touchPresence, updateSession, markWatched, rateMovie, toggleWatchlist, notify,
  } = useApp();

  const [confirming, setConfirming] = useState(false);
  const [choosingId, setChoosingId] = useState<string | null>(null);
  const [relaxing, setRelaxing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [marking, setMarking] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [curtainChecked, setCurtainChecked] = useState(false);
  const [curtainDone, setCurtainDone] = useState(true);
  const [freshMovie, setFreshMovie] = useState<Movie | null>(null);
  const alternativesRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const hadCurtain = useRef(false);
  const confirmGuard = useRef(false);

  useEffect(() => {
    if (!curtainDone) { hadCurtain.current = true; return; }
    if (hadCurtain.current) {
      hadCurtain.current = false;
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [curtainDone]);

  const isSolo = session?.mode === 'solo';
  const isCoupleMode = session?.mode === 'couple';
  const isSameDevice = session?.mode === 'same_device';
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

  const sessionKind = session?.filters?.kind === 'show' ? 'show' : 'movie';
  const noun = kindLabel(sessionKind);
  const nounPlural = kindLabel(sessionKind, true);

  const catalogMap = useMemo(() => {
    if (session?.catalog?.length) return { ...engineCatalog, ...Object.fromEntries(session.catalog.map((m) => [m.id, m])) };
    return engineCatalog;
  }, [session?.catalog, engineCatalog]);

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

  const output = built?.output || null;
  const engineResult = built?.result || null;
  const selectedId = session?.selectedMovieId || session?.result?.movieId || engineResult?.movieId || null;
  const baseSelectedMovie = selectedId ? catalogMap[selectedId] || null : null;
  const selectedMovie = freshMovie && baseSelectedMovie && freshMovie.id === baseSelectedMovie.id ? freshMovie : baseSelectedMovie;
  const selectedKind = selectedMovie ? mediaKindOf(selectedMovie) : sessionKind;

  useEffect(() => {
    if (movieSource !== 'live' || !selectedMovie) return;
    let alive = true;
    refreshMovieProviders(selectedMovie, region)
      .then((updated) => {
        if (!alive || updated === selectedMovie) return;
        setFreshMovie(updated);
        rememberMovie(updated);
      })
      .catch(() => { /* Keep the saved provider data when the refresh fails. */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMovie?.id, movieSource, region]);

  // A full-catalog TVMaze pick starts as a compact card. Load its summary and cast for the reveal screen.
  useEffect(() => {
    if (movieSource !== 'demo' || !selectedMovie || !isTvmazeShowId(selectedMovie.id)) return;
    if (selectedMovie.overview && selectedMovie.overview !== 'No synopsis is available yet.') return;
    let alive = true;
    fetchTvmazeShow(selectedMovie.id, region)
      .then((full) => {
        if (!alive) return;
        if (full.overview && full.overview !== 'No synopsis is available yet.') {
          setFreshMovie(full);
          rememberMovie(full);
        }
      })
      .catch(() => { /* Keep the compact card when TVMaze details are unavailable. */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMovie?.id, movieSource, region]);

  const selectedCandidate: CandidateScore | undefined = selectedId ? output?.ranked.find((c) => c.movieId === selectedId) : undefined;
  const isTopPick = Boolean(engineResult && selectedId === engineResult.movieId);
  const partnerId = session?.memberIds.find((uid) => uid !== user?.id);
  const pendingConfirmers = session?.memberIds.filter((uid) => !(session.confirmations || []).includes(uid)) || [];
  const sameDeviceConfirmerId = pendingConfirmers[0] || session?.memberIds[0] || user?.id;
  const confirmActorId = isSameDevice ? sameDeviceConfirmerId : user?.id;
  const confirmActorProfile = confirmActorId ? resolveProfile(confirmActorId) : null;
  const confirmActorName = confirmActorProfile?.displayName.split(' ')[0] || 'You';
  const confirmActorIsMe = confirmActorId === user?.id;
  const sameDeviceOtherName = session?.memberIds.filter((uid) => uid !== confirmActorId).map((uid) => resolveProfile(uid)?.displayName.split(' ')[0] || 'Partner')[0] || 'the other person';
  const partnerParticipant = partnerId ? session?.participants?.[partnerId] : undefined;
  const partnerOnline = isPresenceOnline(partnerParticipant);
  const partnerConfirmed = Boolean(partnerId && (session?.confirmations || []).includes(partnerId));

  usePresenceHeartbeat({
    sessionId: id,
    userId: user?.id,
    session,
    active: Boolean(session && ['ready', 'revealed', 'needs_choice'].includes(session.status)),
    blocked: () => confirming,
    touchPresence,
    onSaved: (seenAt) => {
      const me = user?.id;
      if (!me) return;
      setSession((prev) => (prev ? withPresenceSeenAt(prev, me, seenAt) : prev));
    },
  });

  // Curtain intro: play once per user and room.
  useEffect(() => {
    if (!session || !user || curtainChecked) return;
    setCurtainChecked(true);
    const key = `scenemate.intro.${session.id}.${user.id}`;
    let seen = false;
    try { seen = sessionStorage.getItem(key) === '1'; } catch { /* ignore */ }
    const hasPick = Boolean(session.selectedMovieId || session.result?.movieId);
    const mightPlay = !seen && hasPick && ['ready', 'needs_choice', 'revealed'].includes(session.status) && !(session.confirmations || []).includes(user.id);
    setCurtainDone(!mightPlay);
  }, [session, user, curtainChecked]);

  const finishCurtain = useCallback(() => {
    setCurtainDone(true);
    if (session && user) {
      try { sessionStorage.setItem(`scenemate.intro.${session.id}.${user.id}`, '1'); } catch { /* ignore */ }
    }
  }, [session, user]);

  // Redirect to the right room state if needed.
  useEffect(() => {
    if (!session) return;
    if (session.status === 'lobby') navigate(`/night/${session.id}/lobby`, { replace: true });
    else if (session.status === 'swiping') navigate(`/night/${session.id}/swipe`, { replace: true });
  }, [session, navigate]);

  const names = useMemo(() => {
    if (!session || !profileA) return '';
    if (isSolo || !profileB || profileA.id === profileB.id) return profileA.displayName.split(' ')[0];
    return `${profileA.displayName.split(' ')[0]} & ${profileB.displayName.split(' ')[0]}`;
  }, [session, profileA, profileB, isSolo]);

  const selectedReasons = useMemo(() => {
    if (!selectedMovie || !selectedCandidate || !session) return [];
    if (isTopPick && engineResult) return engineResult.reasons;
    const reasons: string[] = [];
    const film = getMovieFeatures(selectedMovie);
    const mood = combineMoods(session);
    const matched = mood.tags.filter((tag) => moodFeatures([tag]).some((feat) => (film.features[feat] || 0) > 0.25)).map(moodLabel);
    const topicMatched = (mood.requiredTopics || []).filter((topic) => matchesMoodTopic(topic, selectedMovie)).map(moodTopicLabel);
    const moodCues = [...new Set([...topicMatched, ...matched])];
    const share = [...new Set([...profileA!.taste.favoriteGenres.filter((g) => profileB!.taste.favoriteGenres.includes(g) && selectedMovie.genres.includes(g)), ...selectedCandidate.topSharedFeatures])];
    if (selectedCandidate.individual.a.raw > 0.12 || selectedCandidate.individual.b.raw > 0.12) {
      if (selectedMovie.genres.some((g) => profileA!.taste.favoriteGenres.includes(g) && profileB!.taste.favoriteGenres.includes(g))) {
        reasons.push(`You both picked ${selectedMovie.genres.filter((g) => profileA!.taste.favoriteGenres.includes(g) && profileB!.taste.favoriteGenres.includes(g)).slice(0, 2).join(' and ')} as favorite genres.`);
      }
    }
    if (share.length) reasons.push(`It connects with ${joinWithAnd(share.slice(0, 2))} in your joint taste.`);
    if (selectedCandidate.parts.session > 0.56) reasons.push('It follows the direction of tonight’s swipes.');
    if (moodCues.length) reasons.push(`It fits tonight’s mood: ${joinWithAnd(moodCues.slice(0, 3))}.`);
    if (selectedCandidate.parts.mood > 0.62 && !matched.length && session.filters.preferredGenres.length) reasons.push('It leans into the genres you chose for tonight.');
    if (selectedMovie.voteAverage >= 7.3) reasons.push(`Audiences rate it ${selectedMovie.voteAverage.toFixed(1)}/10 from ${Math.round(selectedMovie.voteCount).toLocaleString()} TMDB votes.`);
    if (!reasons.length) reasons.push('You chose it from the alternatives, and both of you can still confirm or keep swiping.');
    return reasons.slice(0, 4);
  }, [selectedMovie, selectedCandidate, session, isTopPick, engineResult, profileA, profileB]);

  const selectedSharedInterests = useMemo(() => {
    if (!selectedMovie || !selectedCandidate) return [];
    if (isTopPick && engineResult) return engineResult.sharedInterests;
    const list = [...selectedCandidate.topSharedFeatures];
    const bothGenres = selectedMovie.genres.filter((g) => profileA?.taste.favoriteGenres.includes(g) && profileB?.taste.favoriteGenres.includes(g));
    bothGenres.forEach((g) => { if (!list.includes(g)) list.push(g); });
    return list.slice(0, 5);
  }, [selectedMovie, selectedCandidate, isTopPick, engineResult, profileA, profileB]);

  const bridgeLine = useMemo(() => {
    if (!selectedMovie || !selectedCandidate) return '';
    if (isTopPick && engineResult) return engineResult.bridge;
    const fitA = percentage(selectedCandidate.tasteA);
    const fitB = percentage(selectedCandidate.tasteB);
    if (isSolo) return `A hand-picked alternative with a predicted fit of ${fitA} for you.`;
    return `A hand-picked alternative: predicted fit of ${fitA} for ${profileA?.displayName.split(' ')[0]} and ${fitB} for ${profileB?.displayName.split(' ')[0]}.`;
  }, [selectedMovie, selectedCandidate, isTopPick, engineResult, isSolo, profileA, profileB]);

  const alternatives = useMemo(() => {
    if (!output) return [];
    return output.ranked.filter((c) => c.movieId !== selectedId && catalogMap[c.movieId]).slice(0, 2).map((c) => ({ candidate: c, movie: catalogMap[c.movieId] }));
  }, [output, selectedId, catalogMap]);

  const shortlist = useMemo(() => {
    if (!output || !session) return [];
    const ids = (engineResult?.shortlist || session?.shortlist || output.ranked.slice(0, 6).map((c) => c.movieId)).filter((mid) => mid !== selectedId);
    return ids.map((mid) => ({ candidate: output.ranked.find((c) => c.movieId === mid), movie: catalogMap[mid] })).filter((x): x is { candidate: CandidateScore; movie: Movie } => Boolean(x.candidate && x.movie)).slice(0, 5);
  }, [output, session, engineResult, selectedId, catalogMap]);

  const relaxOptions = useMemo(() => {
    if (!session) return [] as { label: string; changes: Partial<NightFilters> }[];
    const f = session.filters;
    const opts: { label: string; changes: Partial<NightFilters> }[] = [];
    if (f.maxRuntime < 240) opts.push({ label: `Allow up to ${formatRuntime(Math.min(240, f.maxRuntime + 30))}`, changes: { maxRuntime: Math.min(240, f.maxRuntime + 30) } });
    if (!f.allowRewatches) opts.push({ label: `Allow ${nounPlural} you have already seen`, changes: { allowRewatches: true } });
    if (f.excludedGenres.length) opts.push({ label: `Un-exclude ${f.excludedGenres.slice(0, 3).join(', ')}`, changes: { excludedGenres: [] } });
    if (f.services.length) opts.push({ label: 'Search every streaming service', changes: { services: [] } });
    if (f.content !== 'any') opts.push({ label: 'Relax content comfort to “Anything”', changes: { content: 'any' } });
    if (f.language !== 'any') opts.push({ label: 'Allow any language', changes: { language: 'any' } });
    if (f.yearFrom > 1950) opts.push({ label: `Include films from ${f.yearFrom - 10}`, changes: { yearFrom: Math.max(1920, f.yearFrom - 10) } });
    if (f.yearTo < new Date().getFullYear() + 2) opts.push({ label: 'Include newer releases', changes: { yearTo: new Date().getFullYear() + 2 } });
    return opts.slice(0, 5);
  }, [session, nounPlural]);

  if (!user) return null;
  if (loading && !session) {
    return <div className="flex min-h-[100dvh] items-center justify-center bg-canvas"><LoadingBlock label="Setting the stage…" /></div>;
  }
  if (error || !session) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4">
        <EmptyState icon={Sparkles} title="This reveal is not available" text={error || 'The room may have ended, or you are not part of it.'} action={<button type="button" onClick={() => void refresh()} className="btn btn-primary">Try again</button>} />
      </div>
    );
  }
  if (!session.memberIds.includes(user.id)) return <EmptyState icon={Sparkles} title="Not your room" text="This night belongs to another couple." className="min-h-[80dvh]" />;
  if (!isSolo && (!partner || !profileA || !profileB)) {
    return <div className="flex min-h-[100dvh] items-center justify-center bg-canvas"><LoadingBlock label="Loading both taste profiles…" /></div>;
  }
  if (session.status === 'lobby' || session.status === 'swiping') {
    return <div className="flex min-h-[100dvh] items-center justify-center bg-canvas"><LoadingBlock label="Opening the room…" /></div>;
  }

  async function handleConfirm() {
    if (!session || !selectedId || confirmGuard.current) return;
    confirmGuard.current = true;
    setConfirming(true);
    setActionError('');
    try {
      const saved = await confirmSelection(session.id, selectedId, isSameDevice ? confirmActorId : undefined);
      setSession(saved);
      if (saved.status === 'confirmed') notify('It’s official. Enjoy the watch together.', 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not confirm your choice.');
    } finally {
      confirmGuard.current = false;
      setConfirming(false);
    }
  }

  async function handleChoose(movie: Movie) {
    if (!session || choosingId) return;
    setChoosingId(movie.id);
    setActionError('');
    try {
      const saved = await chooseMovie(session.id, movie.id);
      setSession(saved);
      notify(`Tonight’s pick is now ${movie.title}. Both of you need to confirm again.`, 'info');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not switch the pick.');
    } finally {
      setChoosingId(null);
    }
  }

  async function handleKeepSwiping() {
    if (!session) return;
    setActionError('');
    try {
      const saved = await resetSessionToSwiping(session.id);
      setSession(saved);
      navigate(`/night/${session.id}/swipe`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not reopen the deck.');
    }
  }

  async function handleRelax(changes: Partial<NightFilters>) {
    if (!session || relaxing) return;
    setRelaxing(true);
    setActionError('');
    try {
      const nextFilters = { ...defaultFilters(), ...session.filters, ...changes };
      await updateSession(session.id, {
        filters: nextFilters, status: 'swiping', result: undefined, selectedMovieId: undefined, alternatives: undefined, shortlist: undefined, confirmations: [], reopenedAtSwipes: session.swipes.length, evaluationLog: undefined,
      });
      navigate(`/night/${session.id}/swipe`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not relax the filters.');
      setRelaxing(false);
    }
  }

  async function handleSave() {
    if (!session || !selectedId || saving) return;
    setSaving(true);
    setActionError('');
    try {
      const soloNight = isSolo;
      const sharedPriority = Boolean(couple && partner);
      const priorityAction = sharedPriority || soloNight;
      const wasPriority = Boolean((sharedPriority && (couple?.priorityWatchlist ?? []).includes(selectedId)) || session.result?.closedByPriority);
      if (priorityAction) {
        // A solo priority belongs in the personal list too. Couple nights keep the shared priority flow.
        const alreadyShared = Boolean(couple?.sharedWatchlist.includes(selectedId));
        if (soloNight) await toggleWatchlist(selectedId, false, true);
        // Shared titles wait for the partner to accept. Already shared titles move to priority directly.
        if (sharedPriority) await toggleWatchlist(selectedId, true, true);
        // Saving a priority is a decision for this room: close it so it does not stay open.
        const priorityResult = session.result
          ? { ...session.result, movieId: selectedId, closedByPriority: true }
          : engineResult ? { ...engineResult, closedByPriority: true } : undefined;
        const saved = await finalizeSession(session.id, {
          status: 'confirmed',
          selectedMovieId: selectedId,
          result: priorityResult,
          confirmations: session.memberIds,
        });
        setSession(saved);
        notify(
          wasPriority
            ? 'Kept as top priority for your next night. This room is now closed.'
            : soloNight || alreadyShared
              ? 'Saved as top priority for your next night. This room is now closed.'
              : `Priority share request sent to ${partner?.displayName.split(' ')[0] || 'your partner'}. This room is now closed.`,
          'success',
        );
        navigate(soloNight ? '/watchlist' : '/watchlist?tab=shared');
        return;
      }
      await toggleWatchlist(selectedId, false, false);
      notify('Your watchlist is updated.', 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update the watchlist.');
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkWatched() {
    if (!session || !selectedId || marking) return;
    setMarking(true);
    setActionError('');
    try {
      await markWatched(selectedId, session.id);
      notify(`Marked as watched. Rate it below to improve your next ${sessionKind} night.`, 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : `Could not mark the ${noun} as watched.`);
    } finally {
      setMarking(false);
    }
  }

  async function handleRate(value: number) {
    if (!selectedId || !value) return;
    setRatingBusy(true);
    try {
      await rateMovie(selectedId, value);
      notify('Rating saved. Future picks will use it.', 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not save your rating.');
    } finally {
      setRatingBusy(false);
    }
  }

  // No recommendation could be produced: relax, keep swiping, or start over.
  if (!selectedMovie || !selectedCandidate) {
    return (
      <div className="relative min-h-[100dvh] overflow-hidden bg-canvas">
        <div className="pointer-events-none absolute inset-0"><div className="absolute left-1/2 top-[-200px] h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-brand/10 blur-[130px]" /></div>
        <TopBar />
        <div className="relative mx-auto w-full max-w-[760px] px-4 pb-20 pt-10 sm:px-6">
          <div className="panel p-6 sm:p-9">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand/15 text-brand"><Sparkles size={25} /></span>
            <p className="eyebrow mb-2 mt-5">No clear pick yet</p>
            <h1 className="font-display text-balance text-[2.2rem] font-medium leading-[1.04] tracking-[-0.03em] text-cream sm:text-[2.8rem]">The filters are a little too tight.</h1>
            <p className="mt-3 max-w-[560px] text-[0.94rem] leading-relaxed text-muted">
              {session.swipes.length === 0
                ? `No ${noun} fits every preference you set for tonight. Relax one filter and we will reopen the deck, or go back and choose from a wider catalog.`
                : `You have been through every ${noun} that fits these preferences, and none stands out enough to call a winner. Relax a filter below, keep swiping with a wider pool, or start a fresh night.`}
            </p>
            {actionError && <div className="mt-4"><ErrorBanner message={actionError} /></div>}

            {relaxOptions.length > 0 && (
              <div className="mt-6">
                <p className="mb-2.5 text-[12px] font-bold uppercase tracking-[0.12em] text-muted">Relax one filter & keep your swipes</p>
                <div className="flex flex-wrap gap-2">
                  {relaxOptions.map((opt) => (
                    <button key={opt.label} type="button" onClick={() => void handleRelax(opt.changes)} disabled={relaxing} className="chip !px-3.5 !py-2.5">
                      {relaxing ? <Spinner className="h-3.5 w-3.5" /> : <SlidersHorizontal size={13} />} {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-7 flex flex-wrap gap-2.5">
              <button type="button" onClick={() => void handleKeepSwiping()} className="btn btn-primary"><RotateCcw size={16} /> Keep swiping</button>
              <Link to="/night/new" className="btn btn-secondary">Start a new night</Link>
              <Link to="/" className="btn btn-ghost"><Home size={15} /> Home</Link>
            </div>
            <p className="mt-5 text-[11.5px] leading-relaxed text-faint">Tonight’s setup: max {formatRuntime(session.filters.maxRuntime)} · {session.filters.excludedGenres.length ? `excluding ${session.filters.excludedGenres.join(', ')}` : 'no excluded genres'} · {session.filters.services.length ? session.filters.services.join(', ') : 'any service'} · rewatches {session.filters.allowRewatches ? 'allowed' : 'skipped'}.</p>
          </div>
        </div>
      </div>
    );
  }

  const confidence: ConfidenceComponents | null = isTopPick && engineResult ? engineResult.confidence : null;
  const strong = confidence ? confidence.overall >= STRONG_CONFIDENCE : false;
  const closeCall = Boolean(session.status === 'needs_choice' || (isTopPick && !strong));
  const confirmations = session.confirmations || [];
  const iConfirmed = confirmations.includes(user.id);
  const remainingConfirmers = session.memberIds.filter((uid) => !confirmations.includes(uid));
  const allConfirmed = session.status === 'confirmed' || (confirmations.length > 0 && remainingConfirmers.length === 0);
  const closedByPriority = Boolean(session.result?.closedByPriority);
  const confirmedNames = confirmations.map((uid) => resolveProfile(uid)?.displayName.split(' ')[0] || 'Partner');
  const inPersonalList = Boolean(profile?.taste.watchlist.includes(selectedMovie.id));
  const inSharedList = couple && partner ? couple.sharedWatchlist.includes(selectedMovie.id) : inPersonalList;
  const isPrioritySave = Boolean(session.result?.closedByPriority || (couple && partner && (couple.priorityWatchlist ?? []).includes(selectedMovie.id)));
  const inListForButton = isSolo ? inPersonalList : inSharedList;
  const jointEntry = couple?.jointWatched.find((j) => j.movieId === selectedMovie.id);
  const alreadyWatched = couple && partner ? Boolean(jointEntry) : Boolean(profile?.taste.watched.includes(selectedMovie.id));
  const myRating = profile?.taste.rated[selectedMovie.id] || 0;
  let partnerRating: number | undefined;
  if (couple && partnerId && jointEntry) partnerRating = couple.memberIds[0] === partnerId ? jointEntry.ratingA : jointEntry.ratingB;
  if (partnerRating === undefined) partnerRating = partner?.taste.rated[selectedMovie.id];
  const providers = selectedMovie.providers?.[region] || selectedMovie.providers?.US || [];
  const watchUrl = safeWatchUrl(selectedMovie);
  const primaryDisabled = confirming || allConfirmed || (!isSameDevice && iConfirmed);
  const partnerName = partner?.displayName.split(' ')[0] || 'your partner';
  const myName = profile?.displayName.split(' ')[0] || 'You';

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-canvas text-cream">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <AnimatePresence>{!curtainDone && <RevealCurtain movie={selectedMovie} names={names} onDone={finishCurtain} />}</AnimatePresence>

      {/* Cinematic backdrop */}
      <div className="pointer-events-none fixed inset-0">
        <Backdrop movie={selectedMovie} className="h-full w-full scale-105 object-cover opacity-45 animate-slow-zoom" size="w1280" eager />
        <div className="absolute inset-0 hidden md:block" style={{ background: 'linear-gradient(90deg, rgba(6,6,9,.97) 0%, rgba(6,6,9,.9) 36%, rgba(6,6,9,.58) 68%, rgba(6,6,9,.42) 100%)' }} />
        <div className="absolute inset-0 md:hidden" style={{ background: 'linear-gradient(180deg, rgba(6,6,9,.5) 0%, rgba(6,6,9,.8) 26%, rgba(6,6,9,.97) 55%, #08080b 100%)' }} />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-canvas to-transparent" />
      </div>

      <TopBar roomCode={session.code} />

      <main ref={mainRef} id="main-content" tabIndex={-1} className="relative z-10 mx-auto w-full max-w-[1220px] px-4 pb-24 pt-5 sm:px-6 md:pt-8">
        {closeCall && (
          <div className="mb-6 rounded-2xl border border-amber/25 bg-amber/[0.08] p-4 backdrop-blur-md">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber/20 text-amber"><Sparkles size={15} /></span>
                <div>
                  <p className="text-sm font-bold text-amber">{session.status === 'needs_choice' ? 'It’s a close call, not a clear winner.' : 'We can pick, but this one is not a slam dunk.'}</p>
                  <p className="mt-1 max-w-[640px] text-[12.5px] leading-relaxed text-cream/70">
                    {selectedCandidate && selectedCandidate.parts.tasteA < 0.5 || selectedCandidate && selectedCandidate.parts.tasteB < 0.5
                      ? 'One of you is less excited about this title than the other. Relax a filter, keep swiping, or pick another title from the shortlist below.'
                      : 'Tonight’s signals are not strong enough to be certain. Relax a filter, keep swiping, or pick another title from the shortlist below.'}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => void handleKeepSwiping()} className="btn btn-secondary btn-sm shrink-0"><RotateCcw size={13} /> Keep swiping</button>
            </div>
            {relaxOptions.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-3.5">
                <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Relax:</span>
                {relaxOptions.slice(0, 4).map((opt) => (
                  <button key={opt.label} type="button" onClick={() => void handleRelax(opt.changes)} disabled={relaxing} className="chip chip-sm">{opt.label}</button>
                ))}
              </div>
            )}
            {shortlist.length > 0 && (
              <div className="mt-4 border-t border-white/[0.07] pt-4">
                <p className="mb-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Shortlist · choose another</p>
                <div className="no-scrollbar -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
                  {shortlist.map(({ movie, candidate }) => (
                    <button key={movie.id} type="button" onClick={() => void handleChoose(movie)} disabled={Boolean(choosingId)} className="group flex w-[160px] shrink-0 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-black/25 p-2 text-left transition-colors hover:border-brand/40">
                      <div className="w-9 shrink-0 overflow-hidden rounded-md"><MoviePoster movie={movie} size="w342" /></div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11.5px] font-bold text-cream">{movie.title}</p>
                        <p className="mt-0.5 text-[10px] text-faint">{formatTitleRuntime(movie)} · {percentage(Math.min(candidate.tasteA, candidate.tasteB))} low fit</p>
                      </div>
                      {choosingId === movie.id ? <Spinner className="h-3.5 w-3.5 text-brand" /> : <ChevronRight size={14} className="shrink-0 text-faint group-hover:text-brand" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {actionError && <div className="mb-5"><ErrorBanner message={actionError} /></div>}
        {allConfirmed && closedByPriority && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-6 flex items-center gap-3 rounded-2xl border border-amber/30 bg-amber/[0.1] px-4 py-3.5 backdrop-blur-md">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber/20 text-amber"><Star size={17} fill="currentColor" /></span>
            <div>
              <p className="text-sm font-bold text-amber">This room was closed by a priority pick.</p>
              <p className="mt-0.5 text-[12px] text-cream/75">{selectedMovie.title} is saved in your shared watchlist for your next night. It is not marked as watched tonight.</p>
            </div>
          </motion.div>
        )}
        {allConfirmed && !closedByPriority && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-6 flex items-center gap-3 rounded-2xl border border-mint/25 bg-mint/[0.09] px-4 py-3.5 backdrop-blur-md">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint/20 text-mint"><Check size={17} strokeWidth={3} /></span>
            <div>
              <p className="text-sm font-bold text-mint">It’s official. {selectedMovie.title} is tonight’s {kindLabel(selectedKind)}.</p>
              <p className="mt-0.5 text-[12px] text-cream/75">{isSolo ? 'Enjoy it.' : isSameDevice ? `${profileA?.displayName.split(' ')[0]} and ${profileB?.displayName.split(' ')[0]} both confirmed.` : `Both you and ${partnerName} confirmed.`} Mark it watched after the credits to rate it together.</p>
            </div>
          </motion.div>
        )}
        <div className="grid gap-8 md:grid-cols-[210px_1fr] lg:grid-cols-[250px_1fr] lg:gap-12">
          {/* Poster column */}
          <div className="hidden md:block">
            <div className="sticky top-6">
              <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: curtainDone ? 0 : 0.1, duration: 0.6 }} className="relative">
                <div className="absolute -inset-5 rounded-[2rem] bg-brand/15 blur-3xl" />
                <div className="relative overflow-hidden rounded-[1.5rem] border border-white/15 shadow-[0_36px_80px_-24px_rgba(0,0,0,.95)]">
                  <MoviePoster movie={selectedMovie} eager sizes="(min-width: 640px) 260px, 200px" className="!rounded-[1.5rem]" />
                </div>
              </motion.div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="badge badge-amber"><Star size={11} fill="currentColor" /> {selectedMovie.voteAverage.toFixed(1)} TMDB</span>
                <span className="badge !bg-white/[0.08] text-cream/80"><Clock size={11} /> {formatTitleRuntime(selectedMovie)}</span>
                {selectedMovie.contentRating && <span className="badge !bg-white/[0.08] text-cream/80">{selectedMovie.contentRating}</span>}
              </div>
              <div className="mt-3">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-faint">Where to watch · {region}</p>
                <ProviderChips
                  providers={providers}
                  max={5}
                  compact
                  link={watchUrl}
                  filmTitle={selectedMovie.title}
                  emptyLabel={movieSource === 'live' ? `Not available in ${region} right now` : 'No provider listed for your region'}
                />
                {watchUrl && (
                  <a href={watchUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm mt-2.5 w-full">
                    <ExternalLink size={13} /> Watch now
                  </a>
                )}
                {movieSource === 'live' && selectedMovie.providersUpdatedAt && (
                  <p className="mt-1.5 text-[10px] leading-snug text-faint/80">Provider data updated {formatShortDate(selectedMovie.providersUpdatedAt)}</p>
                )}
                {movieSource === 'demo' && <p className="mt-1.5 text-[10px] leading-snug text-faint/80">Demo mode uses sample providers. Add TMDB for live regional data.</p>}
              </div>
            </div>
          </div>

          {/* Main details */}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: curtainDone ? 0 : 0.15 }}>
            <div className="flex gap-4">
              <div className="w-[92px] shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-xl md:hidden">
                <MoviePoster movie={selectedMovie} eager sizes="(min-width: 640px) 260px, 200px" />
              </div>
              <div className="min-w-0">
                <p className="eyebrow mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Sparkles size={13} /> {closedByPriority ? 'Priority for next night' : closeCall ? 'A possible pick' : 'Tonight’s pick'} <span className="text-cream/60" aria-hidden="true">·</span> <span className="text-cream/75">for {names}</span>
                </p>
                <h1 className="font-display text-balance text-[2.35rem] font-medium leading-[0.98] tracking-[-0.038em] text-cream sm:text-[3.3rem] lg:text-[4.05rem]">{selectedMovie.title}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] font-semibold text-cream/70">
                  <span>{selectedMovie.year}</span>
                  <span className="inline-flex items-center gap-1"><Clock size={13} className="text-cream/70" /> {formatTitleRuntime(selectedMovie)}</span>
                  {selectedMovie.kind === 'show' && selectedMovie.seasons ? <span>{selectedMovie.seasons} season{selectedMovie.seasons === 1 ? '' : 's'}</span> : null}
                  <span className="text-cream/60">·</span>
                  <span>{selectedMovie.genres.join(' / ')}</span>
                  {selectedMovie.director && <><span className="text-cream/35">·</span><span>{selectedMovie.kind === 'show' ? 'Created by' : 'Directed by'} {selectedMovie.director}</span></>}
                </div>
              </div>
            </div>

            <p className="mt-5 max-w-[680px] text-[0.95rem] leading-relaxed text-cream/80">{selectedMovie.overview}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2 md:hidden">
              <ProviderChips
                providers={providers}
                max={3}
                compact
                link={watchUrl}
                filmTitle={selectedMovie.title}
                emptyLabel={movieSource === 'live' ? `Not available in ${region}` : 'No provider listed'}
              />
              {watchUrl && (
                <a href={watchUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                  <ExternalLink size={13} /> Watch now
                </a>
              )}
              <button type="button" onClick={() => setTrailerOpen(true)} className="btn btn-secondary btn-sm"><Play size={13} /> Trailer</button>
            </div>

            {/* Primary actions */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {!allConfirmed ? (
                iConfirmed && isCoupleMode ? (
                  <button type="button" disabled className="btn btn-primary btn-lg opacity-90">
                    <Spinner className="h-4 w-4" /> Waiting for {partnerName} to confirm
                  </button>
                ) : (
                  <button type="button" onClick={() => void handleConfirm()} disabled={primaryDisabled} className="btn btn-primary btn-lg">
                    {confirming ? <Spinner className="h-3.5 w-3.5" /> : <Heart size={17} fill="currentColor" />} {isSameDevice && !confirmActorIsMe ? `${confirmActorName}, let’s watch it` : 'Let’s watch it'}
                  </button>
                )
              ) : closedByPriority ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-amber/35 bg-amber/[0.1] px-5 py-3.5 text-[13px] font-bold text-amber"><Star size={16} fill="currentColor" /> Closed by priority pick</span>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-mint/30 bg-mint/[0.1] px-5 py-3.5 text-[13px] font-bold text-mint"><Check size={16} strokeWidth={3} /> Confirmed for tonight</span>
              )}
              <button type="button" onClick={() => { setTrailerOpen(true); }} className="btn btn-secondary btn-lg"><Play size={16} /> Watch trailer</button>
            </div>
            {isCoupleMode && partnerId && !allConfirmed && (
              <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={`${partnerName} status`}>
                <span className={`badge ${partnerOnline ? 'badge-mint' : '!bg-white/[0.06] text-faint'}`}>
                  {partnerOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
                  {partnerOnline ? `${partnerName} is online` : `${partnerName} is offline`}
                </span>
                <span className={`badge ${partnerConfirmed ? 'badge-mint' : '!bg-white/[0.06] text-muted'}`}>
                  {partnerConfirmed ? <Check size={11} /> : <Clock size={11} />}
                  {partnerConfirmed ? `${partnerName} confirmed` : `${partnerName} has not confirmed yet`}
                </span>
                {!partnerOnline && <span className="text-[11px] text-faint">{lastSeenText(partnerParticipant)}</span>}
              </div>
            )}
            {iConfirmed && isCoupleMode && !allConfirmed && (
              <p className="mt-2.5 text-[12px] leading-relaxed text-muted">You’re in. {partnerName} needs to tap “Let’s watch it” on their device. This page updates automatically.</p>
            )}
            {isCoupleMode && !iConfirmed && !allConfirmed && (
              <p className="mt-2.5 text-[12px] leading-relaxed text-muted">Both of you confirm this choice. If the other person is not sure, they can pick an alternative or reopen the deck.</p>
            )}
            {isSameDevice && !allConfirmed && (
              <p className="mt-2.5 text-[12px] leading-relaxed text-muted">
                {confirmations.length === 0
                  ? `One phone, two confirmations. ${confirmActorName} confirms first, then pass the phone to ${sameDeviceOtherName}.`
                  : confirmActorIsMe
                    ? `${confirmedNames.join(' and ')} confirmed. Now it’s your turn, ${confirmActorName}: tap “Let’s watch it” if you agree.`
                    : `${confirmedNames.join(' and ')} confirmed. Pass the phone to ${confirmActorName} to confirm.`}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => alternativesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="btn btn-ghost btn-sm"><ArrowRight size={14} /> Show alternatives</button>
              <button type="button" onClick={() => void handleKeepSwiping()} className="btn btn-ghost btn-sm"><RotateCcw size={14} /> Continue swiping</button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className={`btn btn-sm ${isPrioritySave ? 'border-amber/45 bg-amber/15 text-amber' : inListForButton ? 'border-brand/40 bg-brand/15 text-brand-soft' : 'btn-ghost'}`}
                title={isPrioritySave ? (isSolo ? 'Saved as a priority for your next night.' : 'Shown first in your shared watchlist with a gold border.') : isSolo ? 'Save this title to your watchlist as a priority for your next night.' : 'Save this title to your shared watchlist as a priority for your next night.'}
              >
                {saving ? <Spinner className="h-3.5 w-3.5" /> : isPrioritySave ? <Star size={14} fill="currentColor" className="text-amber" /> : <Bookmark size={14} fill={inListForButton ? 'currentColor' : 'none'} />}
                {isPrioritySave ? 'Priority for next night' : isSolo ? (inPersonalList ? 'Saved to watchlist' : 'Save as priority for later') : couple && partner ? (inSharedList ? 'Make priority for next night' : 'Save as priority for later') : inSharedList ? 'Saved to watchlist' : 'Save for later'}
              </button>
              <button type="button" onClick={() => void handleMarkWatched()} disabled={marking || alreadyWatched} className={`btn btn-sm ${alreadyWatched ? 'border-mint/30 bg-mint/10 text-mint' : 'btn-ghost'}`}>
                {marking ? <Spinner className="h-3.5 w-3.5" /> : alreadyWatched ? <Check size={14} /> : <Eye size={14} />} {alreadyWatched ? 'Watched' : 'Mark as watched'}
              </button>
            </div>

            {/* Why this movie */}
            <section className="mt-9 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
              <div className="rounded-2xl border border-white/[0.08] bg-black/25 p-5 backdrop-blur-md sm:p-6">
                <p className="eyebrow mb-1.5">Why this {kindLabel(selectedKind)}</p>
                <h2 className="font-display text-[1.65rem] font-medium leading-tight tracking-[-0.02em] text-cream">The reasoning, not just the result.</h2>
                <ul className="mt-4 space-y-3">
                  {selectedReasons.map((reason, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-cream/82">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand"><Sparkles size={11} /></span>
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-5 border-l-2 border-brand/50 pl-3.5 text-[13px] italic leading-relaxed text-cream/75">{bridgeLine}</p>
                {selectedSharedInterests.length > 0 && (
                  <div className="mt-5">
                    <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-faint">Shared ground</p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedSharedInterests.map((item) => <span key={item} className="badge badge-brand !px-2.5 !py-1.5 !text-[11px]">{featureLabel(item)}</span>)}
                    </div>
                  </div>
                )}
              </div>

              {/* Predicted fit */}
              <div className="rounded-2xl border border-white/[0.08] bg-black/25 p-5 backdrop-blur-md sm:p-6">
                <p className="eyebrow mb-1.5">Predicted fit</p>
                <h2 className="font-display text-[1.65rem] font-medium leading-tight tracking-[-0.02em] text-cream">How each of you should feel</h2>
                <div className="mt-4 space-y-4">
                  {isSolo || !profileB || profileA?.id === profileB.id ? (
                    <FitRow name={profileA?.displayName || 'You'} label="Your predicted fit" value={selectedCandidate.tasteA} matches={selectedCandidate.individual.a.matches} />
                  ) : (
                    <>
                      <FitRow name={profileA?.displayName || 'Partner one'} label="Predicted fit" value={selectedCandidate.tasteA} matches={selectedCandidate.individual.a.matches} />
                      <FitRow name={profileB?.displayName || 'Partner two'} label="Predicted fit" value={selectedCandidate.tasteB} matches={selectedCandidate.individual.b.matches} />
                    </>
                  )}
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-faint">Predicted fit is the engine’s weighted estimate from each person’s profile, not a guarantee. The bars below show which features pulled the score up.</p>
              </div>
            </section>

            {/* Confidence */}
            {confidence ? (
              <section className="mt-4 rounded-2xl border border-white/[0.08] bg-black/25 p-5 backdrop-blur-md sm:p-6">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-center gap-4">
                    <div className="relative flex h-[92px] w-[92px] shrink-0 items-center justify-center">
                      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                        <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="8" />
                        <circle cx="50" cy="50" r="42" fill="none" stroke={strong ? '#74e0c1' : '#f5c16c'} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${Math.max(4, confidence.overall * 263.9)} 263.9`} />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-[1.35rem] font-bold text-cream">{Math.round(confidence.overall * 100)}%</span>
                    </div>
                    <div>
                      <p className="eyebrow mb-1">Recommendation confidence</p>
                      <h2 className="font-display text-[1.6rem] font-medium leading-tight tracking-[-0.02em] text-cream">{strong ? 'A strong, shared match.' : 'Not certain enough to call it a clear winner.'}</h2>
                      <p className="mt-1.5 max-w-[480px] text-[12px] leading-relaxed text-muted">Calculated from the eight signals below. Nothing is made up: every number comes from your profiles, tonight’s swipes and the candidate pool.</p>
                    </div>
                  </div>
                  <span className={`badge shrink-0 !px-3 !py-1.5 ${strong ? 'badge-mint' : 'badge-amber'}`}>{strong ? 'Strong pick' : 'Close call'}</span>
                </div>
                <div className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
                  {COMPONENT_COPY.map((item) => <ConfidenceRow key={item.key} label={item.label} value={Number(confidence[item.key]) || 0} hint={item.hint} />)}
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-faint">A strong pick needs about 68% overall confidence, both people past the minimum swipe count, and a healthy lead over second place. Session signal: {engineResult?.swipesA || 0} swipes from {profileA?.displayName.split(' ')[0]}{!isSolo ? `, ${engineResult?.swipesB || 0} from ${profileB?.displayName.split(' ')[0]}` : ''}.</p>
              </section>
            ) : (
              <section className="mt-4 rounded-2xl border border-plum/25 bg-plum/[0.08] p-4 text-[12.5px] leading-relaxed text-cream/75 backdrop-blur-md">
                You chose this title from the alternatives, so the confidence readout for the original top pick no longer applies. Both of you can still confirm it, choose another alternative or keep swiping.
              </section>
            )}

            {/* Alternatives */}
            <section ref={alternativesRef} className="mt-9 scroll-mt-24">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="eyebrow mb-1">Still deciding?</p>
                  <h2 className="font-display text-[1.75rem] font-medium leading-tight tracking-[-0.025em] text-cream">Two other strong options</h2>
                  <p className="mt-1 text-[12.5px] text-muted">Choosing one resets confirmation for both of you. A different pick never locks you in.</p>
                </div>
              </div>
              {alternatives.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 p-5 text-[12.5px] text-faint">No other eligible film is close behind. Relax a filter or keep swiping to open up more options.</div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {alternatives.map(({ movie, candidate }) => (
                    <div key={movie.id} className="group flex gap-4 rounded-2xl border border-white/[0.08] bg-black/25 p-3.5 backdrop-blur-md transition-colors hover:border-white/15 sm:p-4">
                      <div className="w-[88px] shrink-0 overflow-hidden rounded-xl border border-white/10 sm:w-[104px]"><MoviePoster movie={movie} /></div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <p className="font-display text-[1.25rem] font-medium leading-tight tracking-[-0.02em] text-cream">{movie.title}</p>
                        <p className="mt-1 text-[11px] font-semibold text-faint">{movie.year} · {formatRuntime(movie.runtime)} · {movie.genres.slice(0, 2).join(' / ')}</p>
                        <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-cream/75">{movie.overview}</p>
                        {!isSolo && (
                          <div className="mt-2.5 space-y-1.5">
                            <div className="flex items-center gap-2 text-[10.5px]"><span className="w-10 shrink-0 text-faint">{profileA?.displayName.split(' ')[0]}</span><span className="meter flex-1 !h-1.5"><span style={{ width: `${candidate.tasteA * 100}%` }} /></span><span className="w-8 text-right font-bold text-cream/80">{percentage(candidate.tasteA)}</span></div>
                            <div className="flex items-center gap-2 text-[10.5px]"><span className="w-10 shrink-0 text-faint">{profileB?.displayName.split(' ')[0]}</span><span className="meter flex-1 !h-1.5"><span style={{ width: `${candidate.tasteB * 100}%` }} /></span><span className="w-8 text-right font-bold text-cream/80">{percentage(candidate.tasteB)}</span></div>
                          </div>
                        )}
                        {isSolo && <p className="mt-2 text-[11px] font-bold text-brand">Predicted fit {percentage(candidate.tasteA)}</p>}
                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                          <button type="button" onClick={() => void handleChoose(movie)} disabled={Boolean(choosingId)} className="btn btn-secondary btn-sm">
                            {choosingId === movie.id ? <Spinner className="h-3.5 w-3.5" /> : <ArrowRight size={13} />} Choose instead
                          </button>
                          <Link to={`/movie/${movie.id}`} className="text-[11.5px] font-bold text-faint hover:text-cream">Details</Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Post-movie feedback */}
            <section className="mt-9 rounded-2xl border border-white/[0.08] bg-black/25 p-5 backdrop-blur-md sm:p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="eyebrow mb-1.5">Post-movie feedback</p>
                  <h2 className="font-display text-[1.7rem] font-medium leading-tight tracking-[-0.02em] text-cream">{alreadyWatched ? 'How was it for you?' : 'After the credits roll'}</h2>
                  <p className="mt-1.5 max-w-[500px] text-[12.5px] leading-relaxed text-muted">
                    {alreadyWatched
                      ? 'Your rating feeds directly into future recommendations — and your shared history as a couple.'
                      : 'Mark the title as watched once you finish it. Then both of you can rate it, and SceneMate learns what worked for next time.'}
                  </p>
                </div>
                {!alreadyWatched && (
                  <button type="button" onClick={() => void handleMarkWatched()} disabled={marking} className="btn btn-primary shrink-0">
                    {marking ? <Spinner className="h-4 w-4" /> : <Check size={15} />} We watched it
                  </button>
                )}
              </div>
              {alreadyWatched && (
                <div className="mt-5 grid gap-4 border-t border-white/[0.07] pt-5 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={profile?.displayName || 'You'} size="sm" />
                      <span className="text-[12.5px] font-bold text-cream">{profile?.displayName} <span className="font-semibold text-brand">· you</span></span>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <RatingStars value={myRating} onChange={(v) => void handleRate(v)} size={27} />
                      {ratingBusy && <Spinner className="h-4 w-4 text-brand" />}
                    </div>
                    <p className="mt-2.5 text-[11.5px] text-faint">{myRating ? myRating >= 4 ? 'Loved it. More films like this will rise.' : myRating >= 3 ? 'It was fine. We will look for a stronger fit next time.' : 'Not for you. Similar films will be pushed down.' : 'Tap a star to rate, or tap its left half for a half star.'}</p>
                  </div>
                  {!isSolo && (
                    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={partner?.displayName || 'Partner'} size="sm" />
                        <span className="text-[12.5px] font-bold text-cream">{partner?.displayName}</span>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        {partnerRating ? <RatingStars value={partnerRating} size={27} readOnly /> : <span className="text-[12.5px] text-faint">No rating yet</span>}
                      </div>
                      <p className="mt-2.5 text-[11.5px] text-faint">{partnerRating ? partnerRating >= 4 ? `${partnerName} loved it too. It counts as a successful pick if you both rate 4+.` : `${partnerName} rated it ${partnerRating}/5.` : `${partnerName} can rate it from their own device. This panel updates automatically.`}</p>
                    </div>
                  )}
                </div>
              )}
            </section>

            <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-faint">
              <span>{movieSource === 'live' ? 'Movie data and watch providers from TMDB.' : 'Demo mode: real movie metadata and artwork from TMDB; sample regional providers.'} Not endorsed or certified by TMDB.</span>
              <div className="flex items-center gap-4">
                <Link to="/history" className="link">Movie night history</Link>
                <Link to="/" className="inline-flex items-center gap-1 font-semibold text-muted hover:text-cream"><Home size={12} /> Home</Link>
              </div>
            </footer>
          </motion.div>
        </div>
      </main>

      <TrailerModal movie={selectedMovie} open={trailerOpen} onClose={() => setTrailerOpen(false)} />
    </div>
  );
}

function TopBar({ roomCode }: { roomCode?: string }) {
  return (
    <header className="glass safe-top sticky top-0 z-40">
      <div className="mx-auto flex h-[56px] w-full max-w-[1220px] items-center justify-between px-4 sm:px-6">
        <Logo />
        <div className="flex items-center gap-2.5">
          {roomCode && <span className="badge !bg-white/[0.06] !px-3 !py-1.5 text-cream/75">Room {roomCode}</span>}
          <Link to="/" className="btn btn-ghost btn-sm"><Home size={14} /> <span className="hidden sm:inline">Home</span></Link>
        </div>
      </div>
    </header>
  );
}

function FitRow({ name, label, value, matches }: { name: string; label: string; value: number; matches: { label: string; value: number }[] }) {
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Avatar name={name} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12.5px] font-bold text-cream">{name}</span>
            <span className="text-[15px] font-bold text-brand">{percentage(value)}</span>
          </div>
          <p className="text-[10.5px] text-faint">{label}</p>
        </div>
      </div>
      <div className="meter mt-2"><span style={{ width: `${Math.max(3, value * 100)}%` }} /></div>
      {matches.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {matches.slice(0, 3).map((m) => (
            <span key={m.label} className={`badge !px-2 !py-1 !text-[10px] ${m.value > 0 ? 'badge-mint' : '!bg-danger/15 !text-red-200'}`}>
              {m.value > 0 ? '+' : ''}{m.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
