import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, Ban, Bookmark, Check, Clock, ExternalLink, Eye, Film, Heart, MessageSquare, Pencil, Play, Share2, Sparkles, Star, Trash2, Users, X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Backdrop, MoviePoster } from '../components/MoviePoster';
import { ProviderChips } from '../components/ProviderChips';
import { RatingStars } from '../components/RatingStars';
import { TrailerModal } from '../components/MovieBits';
import { MovieCard, MovieRow, RowItem } from '../components/MovieCard';
import { Avatar, EmptyState, ErrorBanner, LoadingBlock, Spinner } from '../components/Ui';
import type { Movie } from '../types';
import { getMovieById, isShowId, refreshMovieProviders } from '../lib/movieService';
import { cosine, getMovieFeatures } from '../lib/features';
import { buildUserModel, fitUser } from '../lib/recommendation';
import { appUrl, formatLongDate, formatRuntime, formatShortDate, formatTitleRuntime, isUpcomingTitle, percentage, safeWatchUrl } from '../lib/format';
import { LANGUAGE_LABELS, kindLabel, mediaKindOf } from '../lib/constants';
import { MAX_REVIEW_LENGTH } from '../lib/preferences';

export function MovieDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    profile, partner, couple, engineCatalog, movieSource, region, rememberMovie,
    toggleWatchlist, toggleUpcomingWatchlist, requestSharedMovie, respondToSharedRequest, toggleFavorite, toggleFavoritePerson, toggleDislike, setWatched, setInProgress, rateMovie, saveReview, deleteReview, notify,
  } = useApp();
  const [movie, setMovie] = useState<Movie | null>(() => (id ? engineCatalog[id] || null : null));
  const [loading, setLoading] = useState(!movie);
  const [error, setError] = useState('');
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [editingReview, setEditingReview] = useState(false);
  const [reviewDraft, setReviewDraft] = useState('');
  const [reviewBusy, setReviewBusy] = useState<'' | 'save' | 'delete'>('');
  const [reviewError, setReviewError] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setError('');
    const cached = engineCatalog[id] || null;
    if (movieSource === 'demo') {
      if (cached) { setMovie(cached); setLoading(false); return; }
      try {
        const full = await getMovieById(id, 'demo', region);
        setMovie(full);
        // Remember only titles with a real synopsis so a basic catalog card can be enriched next time.
        if (full.overview && full.overview !== 'No synopsis is available yet.') rememberMovie(full);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Title not found.');
      } finally { setLoading(false); }
      return;
    }
    if (cached?.runtime) { setMovie(cached); setLoading(false); }
    else setLoading(true);
    try {
      const full = await getMovieById(id, 'live', region);
      setMovie(full);
      rememberMovie(full);
      setLoading(false);
      void refreshMovieProviders(full, region)
        .then((updated) => {
          if (updated === full) return;
          rememberMovie(updated);
          setMovie((prev) => (prev && prev.id === updated.id ? updated : prev));
        })
        .catch(() => { /* Keep the saved provider data when the refresh fails. */ });
    } catch (e) {
      if (cached?.runtime) {
        setMovie(cached);
        setError('Live details could not be refreshed. Showing the saved information.');
      } else {
        setError(e instanceof Error ? e.message : 'Title not found.');
      }
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, movieSource, region, rememberMovie]);

  useEffect(() => {
    setMovie(id ? engineCatalog[id] || null : null);
    setEditingReview(false);
    setReviewDraft('');
    setReviewError('');
    setLoading(true);
    void load();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, movieSource, region]);

  const similar = useMemo(() => {
    if (!movie) return [];
    const all = Object.values(engineCatalog).filter((m) => m.id !== movie.id && mediaKindOf(m) === mediaKindOf(movie) && m.posterPath && m.runtime > 0 && m.genres.length > 0);
    if (!all.length) return [];
    const target = getMovieFeatures(movie);
    return all
      .map((m) => {
        const f = getMovieFeatures(m);
        const genreBonus = m.genres.filter((g) => movie.genres.includes(g)).length * 0.035;
        return { movie: m, score: cosine(target.embedding, f.embedding) + genreBonus };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((x) => x.movie);
  }, [movie, engineCatalog]);

  const fits = useMemo(() => {
    if (!movie || !profile || !movie.runtime) return null;
    if (!engineCatalog[movie.id]) return null;
    const catalog = { ...engineCatalog, [movie.id]: movie };
    const a = fitUser(buildUserModel(profile, catalog), movie).score;
    const b = partner ? fitUser(buildUserModel(partner, catalog), movie).score : null;
    return { a, b };
  }, [movie, profile, partner, engineCatalog]);

  if (loading && !movie) {
    return <div className="page-wrap py-10"><LoadingBlock label="Loading details…" /></div>;
  }
  if (!movie) {
    return (
      <div className="page-wrap py-16">
        <EmptyState icon={Film} title="We could not find that title" text={error || 'It may not be in the current catalog.'} action={<Link to="/discover" className="btn btn-primary">Browse titles</Link>} />
      </div>
    );
  }

  const isSolo = !partner || !couple;
  const inWatchlist = Boolean(profile?.taste.watchlist.includes(movie.id));
  const inUpcoming = Boolean((profile?.taste.upcomingWatchlist ?? []).includes(movie.id));
  const upcomingTitle = isUpcomingTitle(movie);
  const inShared = Boolean(couple?.sharedWatchlist.includes(movie.id));
  const shareRequest = couple?.sharedRequests?.[movie.id];
  const incomingShareRequest = shareRequest && shareRequest.by !== profile?.id && !inShared ? shareRequest : null;
  const outgoingShareRequest = shareRequest && shareRequest.by === profile?.id ? shareRequest : null;
  const isFavorite = Boolean(profile?.taste.favoriteMovies.includes(movie.id));
  const isFavoritePerson = (name: string, role: 'director' | 'actor') => Boolean(
    (role === 'director' ? profile?.taste.favoriteDirectors : profile?.taste.favoriteActors)?.includes(name),
  );
  const isDisliked = Boolean(profile?.taste.dislikedMovies.includes(movie.id));
  const isWatched = Boolean(profile?.taste.watched.includes(movie.id));
  const isInProgress = Boolean((profile?.taste.inProgress ?? []).includes(movie.id));
  const myRating = profile?.taste.rated[movie.id] || 0;
  const partnerRating = partner?.taste.rated[movie.id];
  const myReview = profile?.taste.reviews?.[movie.id];
  const partnerReview = partner?.taste.reviews?.[movie.id];
  const providers = movie.providers?.[region] || movie.providers?.US || [];
  const watchUrl = safeWatchUrl(movie);
  const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const kind = mediaKindOf(movie);
  const isShow = kind === 'show';
  const noun = kindLabel(kind);
  const crewRefs = movie.crewCredits ?? [];
  const castRefs = movie.castCredits ?? [];
  const personIdForCrew = (name: string, jobs: string[]) => crewRefs.find((c) => c.name === name && jobs.includes(c.job))?.id;
  const personIdForCast = (name: string) => castRefs.find((c) => c.name === name)?.id;

  async function runAction(key: string, action: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(key);
    setActionError('');
    try {
      await action();
      if (success) notify(success, 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  async function handleRate(value: number) {
    if (!movie || !value) return;
    setRatingBusy(true);
    setActionError('');
    try {
      await rateMovie(movie.id, value);
      notify(partner ? 'Rating saved for both your profile and your shared history.' : 'Rating saved. Future picks will use it.', 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not save your rating.');
    } finally { setRatingBusy(false); }
  }

  async function handleSaveReview(event: FormEvent) {
    event.preventDefault();
    if (!movie || reviewBusy) return;
    const text = reviewDraft.trim();
    if (!text) { setReviewError('Write something before you post your review.'); return; }
    setReviewBusy('save');
    setReviewError('');
    try {
      await saveReview(movie.id, text);
      setEditingReview(false);
      notify(myReview ? 'Review updated.' : 'Review posted.', 'success');
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : 'Could not save your review.');
    } finally { setReviewBusy(''); }
  }

  async function handleDeleteReview() {
    if (!movie || reviewBusy) return;
    setReviewBusy('delete');
    setReviewError('');
    try {
      await deleteReview(movie.id);
      setReviewDraft('');
      setEditingReview(false);
      notify('Review deleted.', 'success');
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : 'Could not delete your review.');
    } finally { setReviewBusy(''); }
  }

  async function shareMovie() {
    if (!movie) return;
    const url = appUrl(`movie/${movie.id}`);
    try {
      if (navigator.share) await navigator.share({ title: `${movie.title} (${movie.year})`, text: `Watch ${movie.title} on SceneMate`, url });
      else { await navigator.clipboard.writeText(url); notify('Link copied.', 'success'); }
    } catch { /* user dismissed the share sheet */ }
  }

  return (
    <div className="pb-10">
      {/* Cinematic hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0">
          <Backdrop movie={movie} className="h-full w-full object-cover object-top animate-slow-zoom" size="w1280" eager />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(8,8,11,.28) 0%, rgba(8,8,11,.55) 38%, rgba(8,8,11,.9) 78%, #08080b 100%)' }} />
          <div className="absolute inset-0 hidden md:block" style={{ background: 'linear-gradient(90deg, rgba(8,8,11,.75) 0%, rgba(8,8,11,.1) 55%, transparent 100%)' }} />
        </div>

        <div className="page-wrap relative z-10 pb-8 pt-4 sm:pt-6">
          <button type="button" onClick={() => navigate(-1)} className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3.5 py-2 text-[12px] font-semibold text-cream/85 backdrop-blur-md transition-colors hover:bg-black/60">
            <ArrowLeft size={15} /> Back
          </button>

          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-8">
            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="relative w-[148px] shrink-0 sm:w-[200px] lg:w-[236px]">
              <div className="absolute -inset-4 rounded-[2rem] bg-brand/15 blur-3xl" />
              <div className="relative overflow-hidden rounded-[1.4rem] border border-white/15 shadow-[0_36px_80px_-24px_rgba(0,0,0,.95)]">
                <MoviePoster movie={movie} eager sizes="(min-width: 1024px) 236px, (min-width: 640px) 200px, 148px" className="!rounded-[1.4rem]" />
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.08 }} className="min-w-0 flex-1">
              {movie.tagline && <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.15em] text-brand-soft/80">{movie.tagline}</p>}
              <h1 className="font-display text-balance text-[2.5rem] font-medium leading-[0.97] tracking-[-0.038em] text-cream sm:text-[3.4rem] lg:text-[4.2rem]">{movie.title}</h1>
              {movie.originalTitle && movie.originalTitle !== movie.title && <p className="mt-1.5 text-[13px] italic text-cream/70">{movie.originalTitle}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px] font-semibold text-cream/75">
                <span>{movie.year}</span>
                {movie.runtime > 0 && <span className="inline-flex items-center gap-1"><Clock size={13} className="text-cream/70" /> {formatTitleRuntime(movie)}</span>}
                {isShow && movie.seasons ? <span>{movie.seasons} season{movie.seasons === 1 ? '' : 's'}</span> : null}
                {isShow && movie.network && <span>{movie.network}</span>}
                {movie.contentRating && <span className="rounded border border-white/20 px-1.5 py-0.5 text-[10.5px] font-bold">{movie.contentRating}</span>}
                {movie.voteAverage > 0 && <span className="inline-flex items-center gap-1"><Star size={13} className="text-amber" fill="currentColor" /> {movie.voteAverage.toFixed(1)} <span className="font-normal text-cream/70">TMDB · {Math.round(movie.voteCount).toLocaleString()} votes</span></span>}
                {movie.audienceScore ? <span className="inline-flex items-center gap-1 text-cream/70"><Users size={13} /> IMDb {movie.audienceScore.toFixed(1)}</span> : null}
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {movie.genres.map((g) => <Link key={g} to={isShow ? '/discover?kind=show' : '/discover'} className="inline-flex min-h-8 items-center rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-[11.5px] font-bold text-cream/85 backdrop-blur-sm transition-colors hover:border-brand/40 hover:text-cream">{g}</Link>)}
              </div>
              <p className="mt-5 max-w-[680px] text-[0.95rem] leading-relaxed text-cream/82">{movie.overview}</p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button type="button" onClick={() => setTrailerOpen(true)} className="btn btn-primary"><Play size={16} fill="currentColor" /> Watch trailer</button>
                <button type="button" onClick={() => void runAction('share', shareMovie)} className="btn btn-secondary"><Share2 size={15} /> Share</button>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <div className="page-wrap relative z-10 -mt-2">
        {error && <div className="mb-5"><ErrorBanner message={error} /></div>}
        {actionError && <div className="mb-5"><ErrorBanner message={actionError} /></div>}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
          <div className="min-w-0 space-y-5">
            {/* Actions + rating */}
            <section className="panel p-5 sm:p-6">
              {incomingShareRequest && partner && (
                <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-plum/30 bg-plum/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[13px] font-bold text-cream">{partner.displayName.split(' ')[0]} wants to add this to your shared watchlist.</p>
                    <p className="mt-0.5 text-[12px] text-muted">Accept to save it for both of you, or deny it.</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void runAction('accept-request', async () => { await respondToSharedRequest(movie.id, true); notify('Added to your shared watchlist.', 'success'); })}
                      disabled={busy !== null}
                      className="btn btn-primary btn-sm"
                    >
                      {busy === 'accept-request' ? <Spinner className="h-3.5 w-3.5" /> : <Check size={13} />} Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void runAction('deny-request', async () => { await respondToSharedRequest(movie.id, false); notify('Share request denied.', 'info'); })}
                      disabled={busy !== null}
                      className="btn btn-secondary btn-sm"
                    >
                      {busy === 'deny-request' ? <Spinner className="h-3.5 w-3.5" /> : <X size={13} />} Deny
                    </button>
                  </div>
                </div>
              )}
              {outgoingShareRequest && partner && !inShared && (
                <div className="mb-5 rounded-2xl border border-plum/20 bg-plum/[0.06] px-4 py-3 text-[12.5px] font-semibold text-plum">
                  Waiting for {partner.displayName.split(' ')[0]} to accept or deny your share request.
                </div>
              )}
              <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                <div>
                  <p className="eyebrow mb-2">Make it yours</p>
                  <h2 className="font-display text-[1.55rem] font-medium leading-tight tracking-[-0.02em] text-cream">Save it, rate it, or rule it out.</h2>
                  <p className="mt-1.5 max-w-[480px] text-[12.5px] leading-relaxed text-muted">These actions update your long-term taste profile. A rating of 1–2 also marks a {noun} as disliked; 4–5 marks it as a favorite.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void runAction('watchlist', async () => { await toggleWatchlist(movie.id, false); notify(inWatchlist ? 'Removed from your watchlist.' : 'Added to your watchlist.', 'success'); })}
                      disabled={busy !== null}
                      className={`btn btn-sm ${inWatchlist ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'btn-secondary'}`}
                    >
                      {busy === 'watchlist' ? <Spinner className="h-3.5 w-3.5" /> : <Bookmark size={14} fill={inWatchlist ? 'currentColor' : 'none'} />} {inWatchlist ? 'In your watchlist' : 'Watchlist'}
                    </button>
                    {upcomingTitle && (
                      <button
                        type="button"
                        onClick={() => void runAction('upcoming', async () => { await toggleUpcomingWatchlist(movie.id); notify(inUpcoming ? 'Removed from your upcoming watchlist.' : 'Added to your upcoming watchlist.', 'success'); })}
                        disabled={busy !== null}
                        className={`btn btn-sm ${inUpcoming ? 'border-plum/45 bg-plum/15 text-plum' : 'btn-secondary'}`}
                        aria-pressed={inUpcoming}
                      >
                        {busy === 'upcoming' ? <Spinner className="h-3.5 w-3.5" /> : <Clock size={14} />} {inUpcoming ? 'In upcoming watchlist' : 'Upcoming watchlist'}
                      </button>
                    )}
                    {couple && partner && (
                      <button
                        type="button"
                        onClick={() => void runAction('shared', async () => {
                          if (inShared) {
                            await toggleWatchlist(movie.id, true);
                            notify('Removed from your shared watchlist.', 'success');
                            return;
                          }
                          await requestSharedMovie(movie.id);
                          notify(`Share request sent to ${partner?.displayName.split(' ')[0] || 'your partner'}.`, 'success');
                        })}
                        disabled={busy !== null}
                        className={`btn btn-sm ${inShared ? 'border-plum/45 bg-plum/15 text-plum' : 'btn-secondary'}`}
                      >
                        {busy === 'shared' ? <Spinner className="h-3.5 w-3.5" /> : <Heart size={14} fill={inShared ? 'currentColor' : 'none'} />} {inShared ? 'Saved for both' : shareRequest && shareRequest.by === profile?.id ? 'Request sent' : 'Shared watchlist'}
                      </button>
                    )}
                    {isShow && (
                      <button
                        type="button"
                        onClick={() => void runAction('inProgress', async () => { await setInProgress(movie.id, !isInProgress); notify(isInProgress ? 'Removed from in progress.' : 'Marked as in progress.', 'success'); })}
                        disabled={busy !== null}
                        className={`btn btn-sm ${isInProgress ? 'border-mint/35 bg-mint/10 text-mint' : 'btn-secondary'}`}
                        aria-pressed={isInProgress}
                      >
                        {busy === 'inProgress' ? <Spinner className="h-3.5 w-3.5" /> : isInProgress ? <Check size={14} /> : <Play size={14} />} {isInProgress ? 'In progress' : 'Mark as in progress'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void runAction('watched', async () => { await setWatched(movie.id, !isWatched); notify(isWatched ? 'Removed from watched titles.' : 'Marked as watched.', 'success'); })}
                      disabled={busy !== null}
                      className={`btn btn-sm ${isWatched ? 'border-mint/35 bg-mint/10 text-mint' : 'btn-secondary'}`}
                    >
                      {busy === 'watched' ? <Spinner className="h-3.5 w-3.5" /> : isWatched ? <Check size={14} /> : <Eye size={14} />} {isWatched ? 'Watched' : 'I’ve seen it'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void runAction('favorite', async () => { await toggleFavorite(movie.id); notify(isFavorite ? 'Removed from favorites.' : 'Added to favorites.', 'success'); })}
                      disabled={busy !== null}
                      className={`btn btn-sm ${isFavorite ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'btn-secondary'}`}
                    >
                      {busy === 'favorite' ? <Spinner className="h-3.5 w-3.5" /> : <Heart size={14} fill={isFavorite ? 'currentColor' : 'none'} />} {isFavorite ? 'Favorite' : 'Favorite'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void runAction('dislike', async () => { await toggleDislike(movie.id); notify(isDisliked ? 'Removed from disliked titles.' : `We will avoid ${kindLabel(kind, true)} like this.`, 'success'); })}
                      disabled={busy !== null}
                      className={`btn btn-sm ${isDisliked ? 'border-danger/40 bg-danger/15 text-red-200' : 'btn-secondary'}`}
                    >
                      {busy === 'dislike' ? <Spinner className="h-3.5 w-3.5" /> : <Ban size={14} />} {isDisliked ? 'Disliked' : 'Not for me'}
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 sm:min-w-[220px]">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-faint">Your rating</p>
                  <div className="mt-2 flex items-center gap-2.5">
                    <RatingStars value={myRating} onChange={(v) => void handleRate(v)} size={26} />
                    {ratingBusy && <Spinner className="h-4 w-4 text-brand" />}
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-faint">{myRating ? myRating >= 4 ? 'One of your favorites.' : myRating >= 3 ? 'A solid like.' : 'Not your thing — noted.' : 'Tap a star to rate, or tap its left half for a half star.'}</p>
                  {partner && (
                    <div className="mt-3 border-t border-white/[0.07] pt-3">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">{partner.displayName.split(' ')[0]}’s rating</p>
                      {partnerRating ? <div className="mt-1.5"><RatingStars value={partnerRating} size={18} readOnly /></div> : <p className="mt-1 text-[11.5px] text-faint">Not rated yet.</p>}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Reviews */}
            <section className="panel p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow mb-1.5">Reviews</p>
                  <h2 className="font-display text-[1.6rem] font-medium leading-tight tracking-[-0.02em] text-cream">What did you think?</h2>
                  <p className="mt-1.5 max-w-[540px] text-[12.5px] leading-relaxed text-muted">Write a review of {movie.title}. Posting also marks it as watched. Your partner can read it on your profile and on this page.</p>
                </div>
                {myReview && !editingReview && (
                  <button
                    type="button"
                    onClick={() => { setReviewDraft(myReview.text); setReviewError(''); setEditingReview(true); }}
                    className="btn btn-secondary btn-sm"
                  >
                    <Pencil size={13} /> Edit review
                  </button>
                )}
              </div>
              {reviewError && <div className="mt-4"><ErrorBanner message={reviewError} /></div>}

              {myReview && !editingReview ? (
                <article className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {myRating > 0 && <RatingStars value={myRating} size={16} readOnly />}
                      <span className="text-[11px] font-semibold text-faint">Reviewed {formatShortDate(myReview.updatedAt)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteReview()}
                      disabled={reviewBusy !== ''}
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-red-300 transition-colors hover:bg-danger/10 hover:text-red-200 disabled:opacity-60"
                    >
                      {reviewBusy === 'delete' ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 size={12} />} Delete review
                    </button>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-[13.5px] leading-relaxed text-cream/90">{myReview.text}</p>
                </article>
              ) : (
                <form onSubmit={handleSaveReview} className="mt-4">
                  <label htmlFor="movie-review" className="sr-only">Your review</label>
                  <textarea
                    id="movie-review"
                    className="field min-h-[132px] resize-y leading-relaxed"
                    value={reviewDraft}
                    onChange={(e) => setReviewDraft(e.target.value)}
                    maxLength={MAX_REVIEW_LENGTH}
                    placeholder="Share your thoughts. What worked, what did not, and who should watch it?"
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-faint">{reviewDraft.length} / {MAX_REVIEW_LENGTH}</span>
                    <div className="flex items-center gap-2">
                      {myReview && (
                        <button type="button" onClick={() => { setEditingReview(false); setReviewDraft(''); setReviewError(''); }} disabled={reviewBusy !== ''} className="btn btn-ghost btn-sm">Cancel</button>
                      )}
                      <button type="submit" disabled={reviewBusy !== '' || !reviewDraft.trim()} className="btn btn-primary btn-sm">
                        {reviewBusy === 'save' ? <Spinner className="h-3.5 w-3.5" /> : <MessageSquare size={13} />} {myReview ? 'Update review' : 'Post review'}
                      </button>
                    </div>
                  </div>
                  {!isWatched && <p className="mt-2 text-[11px] leading-relaxed text-faint">Posting a review will also mark this {noun} as watched.</p>}
                </form>
              )}

              {partner && (
                <div className="mt-5 border-t border-white/[0.07] pt-4">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">{partner.displayName.split(' ')[0]}’s review</p>
                  {partnerReview ? (
                    <div className="mt-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {partnerRating ? <RatingStars value={partnerRating} size={15} readOnly /> : null}
                        <span className="text-[11px] font-semibold text-faint">{formatShortDate(partnerReview.updatedAt)}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-cream/85">{partnerReview.text}</p>
                    </div>
                  ) : <p className="mt-1.5 text-[12px] text-faint">No review yet.</p>}
                </div>
              )}
            </section>

            {/* Cast & crew */}
            <section className="panel p-5 sm:p-6">
              <p className="eyebrow mb-1.5">Cast & crew</p>
              <h2 className="font-display text-[1.6rem] font-medium leading-tight tracking-[-0.02em] text-cream">The people behind it</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">Tap a name to see their films and shows. Tap the heart to follow a director or actor. Favorites boost titles with people you follow and count toward couple compatibility.</p>
              <div className="mt-4 grid gap-5 sm:grid-cols-[220px_1fr]">
                <dl className="space-y-3 text-[12.5px]">
                  {movie.directors && movie.directors.length > 0 ? (
                    <div>
                      <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">{isShow ? (movie.directors.length > 1 ? 'Creators' : 'Creator') : `Director${movie.directors.length > 1 ? 's' : ''}`}</dt>
                      <dd className="mt-1.5 flex flex-wrap gap-1.5">
                        {movie.directors.map((name) => {
                          const favorite = isFavoritePerson(name, 'director');
                          const personId = personIdForCrew(name, isShow ? ['Creator', 'Director'] : ['Director']);
                          return (
                            <span
                              key={name}
                              className={`inline-flex items-center gap-1 rounded-full border py-1 pl-2.5 pr-1 text-[12px] font-semibold transition-colors ${favorite ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'border-white/[0.09] bg-white/[0.03] text-cream'}`}
                            >
                              {personId ? (
                                <Link to={`/person/${personId}`} className="transition-colors hover:underline">{name}</Link>
                              ) : <span>{name}</span>}
                              <button
                                type="button"
                                onClick={() => void runAction(`person-director-${name}`, async () => {
                                  await toggleFavoritePerson(name, 'director');
                                  notify(favorite ? `Removed ${name} from favorite directors.` : `Added ${name} to favorite directors.`, 'success');
                                })}
                                disabled={busy !== null}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:opacity-50"
                                aria-pressed={favorite}
                                aria-label={`${favorite ? 'Remove' : 'Favorite'} director ${name}`}
                              >
                                {busy === `person-director-${name}` ? <Spinner className="h-3.5 w-3.5" /> : <Heart size={12} fill={favorite ? 'currentColor' : 'none'} />}
                              </button>
                            </span>
                          );
                        })}
                      </dd>
                    </div>
                  ) : movie.director ? (
                    <div>
                      <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">{isShow ? 'Creator' : 'Director'}</dt>
                      <dd className="mt-1.5">
                        {(() => {
                          const name = movie.director!;
                          const favorite = isFavoritePerson(name, 'director');
                          const personId = personIdForCrew(name, isShow ? ['Creator', 'Director'] : ['Director']);
                          return (
                            <span className={`inline-flex items-center gap-1 rounded-full border py-1 pl-2.5 pr-1 text-[12px] font-semibold transition-colors ${favorite ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'border-white/[0.09] bg-white/[0.03] text-cream'}`}>
                              {personId ? <Link to={`/person/${personId}`} className="transition-colors hover:underline">{name}</Link> : <span>{name}</span>}
                              <button
                                type="button"
                                onClick={() => void runAction(`person-director-${name}`, async () => {
                                  await toggleFavoritePerson(name, 'director');
                                  notify(favorite ? `Removed ${name} from favorite directors.` : `Added ${name} to favorite directors.`, 'success');
                                })}
                                disabled={busy !== null}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:opacity-50"
                                aria-pressed={favorite}
                                aria-label={`${favorite ? 'Remove' : 'Favorite'} director ${name}`}
                              >
                                <Heart size={12} fill={favorite ? 'currentColor' : 'none'} />
                              </button>
                            </span>
                          );
                        })()}
                      </dd>
                    </div>
                  ) : null}
                  {movie.writers && movie.writers.length > 0 && !isShow && (
                    <div>
                      <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Writers</dt>
                      <dd className="mt-1 leading-relaxed text-cream/80">
                        {movie.writers.map((name, index) => {
                          const personId = personIdForCrew(name, ['Writer', 'Screenplay', 'Story', 'Creator']);
                          return (
                            <span key={name}>
                              {index > 0 ? ', ' : ''}
                              {personId ? <Link to={`/person/${personId}`} className="text-brand-soft transition-colors hover:text-brand hover:underline">{name}</Link> : name}
                            </span>
                          );
                        })}
                      </dd>
                    </div>
                  )}
                  <div><dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Original language</dt><dd className="mt-1 leading-relaxed text-cream/80">{LANGUAGE_LABELS[movie.originalLanguage] || movie.originalLanguage.toUpperCase()}</dd></div>
                  {movie.releaseDate && <div><dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">{isShow ? 'First aired' : 'Release date'}</dt><dd className="mt-1 leading-relaxed text-cream/80">{formatLongDate(movie.releaseDate)}</dd></div>}
                  {isShow && movie.seasons ? <div><dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Seasons</dt><dd className="mt-1 leading-relaxed text-cream/80">{movie.seasons}</dd></div> : null}
                </dl>
                <div>
                  <p className="mb-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Top billed cast</p>
                  {movie.cast && movie.cast.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {movie.cast.slice(0, 10).map((name) => {
                        const favorite = isFavoritePerson(name, 'actor');
                        const personId = personIdForCast(name);
                        const personContent = (
                          <>
                            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ${favorite ? 'bg-brand/25 text-brand-soft' : 'bg-plum/25 text-plum'}`}>{initials(name)}</span>
                            {name}
                          </>
                        );
                        return (
                          <span
                            key={name}
                            className={`inline-flex items-center gap-1 rounded-full border py-1 pl-1 pr-1 text-[12px] font-semibold transition-colors ${favorite ? 'border-brand/45 bg-brand/15 text-brand-soft' : 'border-white/[0.07] bg-white/[0.03] text-cream/85'}`}
                          >
                            {personId ? (
                              <Link to={`/person/${personId}`} className="inline-flex items-center gap-1.5 rounded-full pl-0.5 transition-colors hover:text-cream hover:underline">{personContent}</Link>
                            ) : <span className="inline-flex items-center gap-1.5 pl-0.5">{personContent}</span>}
                            <button
                              type="button"
                              onClick={() => void runAction(`person-actor-${name}`, async () => {
                                await toggleFavoritePerson(name, 'actor');
                                notify(favorite ? `Removed ${name} from favorite actors.` : `Added ${name} to favorite actors.`, 'success');
                              })}
                              disabled={busy !== null}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:opacity-50"
                              aria-pressed={favorite}
                              aria-label={`${favorite ? 'Remove' : 'Favorite'} actor ${name}`}
                            >
                              {busy === `person-actor-${name}` ? <Spinner className="h-3.5 w-3.5" /> : <Heart size={12} fill={favorite ? 'currentColor' : 'none'} />}
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  ) : <p className="text-[12.5px] text-faint">Cast information is not available for this title.</p>}
                </div>
              </div>
            </section>

            {/* Similar */}
            {similar.length > 0 && (
              <div>
                <MovieRow title="More like this" subtitle="Matched by themes, tone, pacing, story style and people — not just genre.">
                  {similar.map((m) => <RowItem key={m.id}><MovieCard movie={m} /></RowItem>)}
                </MovieRow>
              </div>
            )}
          </div>

          {/* Side column */}
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-6">
            <section className="panel p-5">
              <p className="eyebrow mb-1.5">Where to watch</p>
              <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">Streaming in {region}</h2>
              {watchUrl && (
                <a href={watchUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-block mt-3.5">
                  <ExternalLink size={15} /> Watch now
                </a>
              )}
              <div className="mt-3">
                <ProviderChips
                  providers={providers}
                  max={8}
                  link={watchUrl}
                  filmTitle={movie.title}
                  emptyLabel={movieSource === 'live' ? `Not available in ${region} right now.` : 'No streaming provider is listed for this region.'}
                />
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-faint">
                {movieSource === 'live' ? 'Watch now and provider chips open the TMDB / JustWatch watch page for your region in a new tab. Watch provider data from TMDB / JustWatch; availability can change.' : 'Demo mode uses representative sample providers by region, not live licensing data. Connect TMDB for exact availability.'}
              </p>
              {movieSource === 'live' && movie.providersUpdatedAt && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-faint">
                  <Clock size={11} /> Provider data updated {formatShortDate(movie.providersUpdatedAt)}. Checked again when older than 12 hours.
                </p>
              )}
            </section>

            {fits && (
              <section className="panel p-5">
                <p className="eyebrow mb-1.5">Predicted fit</p>
                <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">How you might feel about it</h2>
                <div className="mt-4 space-y-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={profile?.displayName || 'You'} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between text-[12px]"><span className="truncate font-bold text-cream">{profile?.displayName}</span><span className="font-bold text-brand">{percentage(fits.a)}</span></div>
                        <div className="meter mt-1.5 !h-1.5"><span style={{ width: `${fits.a * 100}%` }} /></div>
                      </div>
                    </div>
                  </div>
                  {fits.b !== null && partner && (
                    <div className="flex items-center gap-2.5">
                      <Avatar name={partner.displayName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between text-[12px]"><span className="truncate font-bold text-cream">{partner.displayName}</span><span className="font-bold text-brand">{percentage(fits.b)}</span></div>
                        <div className="meter mt-1.5 !h-1.5"><span style={{ width: `${fits.b * 100}%` }} /></div>
                      </div>
                    </div>
                  )}
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-faint">{partner ? 'A quick estimate from long-term profiles only. Start a night to include tonight’s swipes and mood.' : 'A quick estimate from your long-term profile. Swipes and mood refine it during a night.'}</p>
                <Link to={isShow ? `/night/new?show=${encodeURIComponent(movie.id)}${movie.runtime ? `&runtime=${movie.runtime}` : ''}` : '/night/new'} className="btn btn-primary btn-sm mt-4 w-full"><Sparkles size={14} /> Make it a {kind} night</Link>
              </section>
            )}

            <section className="panel p-5">
              <p className="eyebrow mb-1.5">Details</p>
              <dl className="mt-3 space-y-2.5 text-[12px]">
                <div className="flex justify-between gap-3"><dt className="text-faint">Status</dt><dd className="text-right font-semibold text-cream/85">{isShow ? (movie.showStatus || 'Released') : movieSource === 'demo' ? 'Released' : movie.releaseDate && new Date(movie.releaseDate).getTime() > Date.now() ? 'Upcoming' : 'Released'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-faint">{isShow ? 'Episode length' : 'Runtime'}</dt><dd className="font-semibold text-cream/85">{movie.runtime ? formatRuntime(movie.runtime) : 'Unknown'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-faint">Genres</dt><dd className="text-right font-semibold text-cream/85">{movie.genres.join(', ') || '—'}</dd></div>
                {movie.spokenLanguages && movie.spokenLanguages.length > 0 && <div className="flex justify-between gap-3"><dt className="shrink-0 text-faint">Languages</dt><dd className="text-right font-semibold text-cream/85">{movie.spokenLanguages.slice(0, 3).join(', ')}</dd></div>}
                <div className="flex justify-between gap-3"><dt className="text-faint">{isShow && movie.source === 'tvmaze' ? 'TVMaze ID' : 'TMDB ID'}</dt><dd className="font-mono text-[11px] text-cream/70">{movie.tmdbId || movie.id.replace(/^tmdb-tv-|^tmdb-|^tvmaze-/, '')}</dd></div>
              </dl>
              {movie.keywords && movie.keywords.length > 0 && (
                <div className="mt-4 border-t border-white/[0.07] pt-3.5">
                  <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Themes & keywords</p>
                  <div className="flex flex-wrap gap-1.5">
                    {movie.keywords.slice(0, 10).map((k) => <span key={k} className="rounded-full bg-white/[0.055] px-2 py-1 text-[10.5px] text-muted">{k}</span>)}
                  </div>
                </div>
              )}
            </section>
          </aside>
        </div>

        <footer className="mt-9 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-faint">
          {movieSource === 'live'
            ? (isShow ? 'Show metadata, artwork, cast and watch providers from TMDB.' : 'Movie metadata, artwork, cast and watch providers from TMDB.')
            : (isShow ? 'Demo mode: show metadata and images from TVMaze; sample regional providers.' : 'Demo mode: real movie metadata and artwork from TMDB; sample regional providers.')} This product uses the TMDB API but is not endorsed or certified by TMDB.
        </footer>
      </div>

      <TrailerModal movie={movie} open={trailerOpen} onClose={() => setTrailerOpen(false)} />
    </div>
  );
}

