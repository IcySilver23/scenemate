import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight, CalendarDays, CheckCircle2, ChevronRight, Clock, Eye, History as HistoryIcon, MapPin, Star, ThumbsUp, Trash2, Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MoviePoster } from '../components/MoviePoster';
import { RatingStars } from '../components/RatingStars';
import { MovieCard } from '../components/MovieCard';
import { Avatar, EmptyState, ErrorBanner, PageSkeleton, Spinner } from '../components/Ui';
import { DeleteRoomDialog } from '../components/DeleteRoomDialog';
import { canDeleteSession } from '../lib/roomCleanup';
import { useResolveMovies } from '../hooks/useResolveMovies';
import type { MovieSession } from '../types';
import { formatLongDate, formatRuntime, formatShortDate, percentage } from '../lib/format';

type Tab = 'watched' | 'sessions' | 'ratings';

const STATUS_LABELS: Record<MovieSession['status'], string> = {
  lobby: 'Waiting room',
  swiping: 'Swiping',
  ready: 'Ready',
  revealed: 'Pick revealed',
  confirmed: 'Confirmed',
  needs_choice: 'Needs a decision',
};

const MODE_LABELS: Record<MovieSession['mode'], string> = {
  couple: 'Couple night',
  solo: 'Solo night',
  same_device: 'Same-device night',
};

export function HistoryPage() {
  const { profile, partner, couple, user, sessions, rateMovie, notify, engineCatalog: _unused } = useApp();
  void _unused;
  const [tab, setTab] = useState<Tab>('watched');
  const [ratingFilter, setRatingFilter] = useState<'all' | 'loved' | 'ok' | 'meh'>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MovieSession | null>(null);
  const [error, setError] = useState('');

  const joint = useMemo(() => [...(couple?.jointWatched || [])].sort((a, b) => new Date(b.watchedAt).getTime() - new Date(a.watchedAt).getTime()), [couple?.jointWatched]);
  const jointIds = useMemo(() => joint.map((j) => j.movieId), [joint]);
  const ratedIds = useMemo(() => Object.keys(profile?.taste.rated || {}), [profile?.taste.rated]);
  const personalWatched = useMemo(() => [...(profile?.taste.watched || [])].reverse(), [profile?.taste.watched]);
  const ownOnlyWatched = useMemo(() => personalWatched.filter((id) => !jointIds.includes(id)), [personalWatched, jointIds]);
  const pastSessions = useMemo(
    () => [...sessions].filter((s) => s.status !== 'lobby').sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [sessions],
  );
  const selectedSessionIds = useMemo(() => pastSessions.map((s) => s.selectedMovieId || '').filter(Boolean), [pastSessions]);

  const allIds = useMemo(() => [...new Set([...jointIds, ...ratedIds, ...personalWatched, ...selectedSessionIds])], [jointIds, ratedIds, personalWatched, selectedSessionIds]);
  const { engineCatalog, busy: resolving, failed, retry } = useResolveMovies(allIds);

  const myId = user?.id || '';
  const isFirstMember = couple ? couple.memberIds[0] === myId : true;
  const myRatingOf = (entry: { ratingA?: number; ratingB?: number }) => (isFirstMember ? entry.ratingA : entry.ratingB) || 0;
  const partnerRatingOf = (entry: { ratingA?: number; ratingB?: number }) => (isFirstMember ? entry.ratingB : entry.ratingA) || 0;

  const ratedList = useMemo(() => {
    const rated = profile?.taste.rated || {};
    return Object.entries(rated)
      .map(([movieId, rating]) => ({ movieId, rating, movie: engineCatalog[movieId] }))
      .sort((a, b) => b.rating - a.rating || (a.movie?.title || '').localeCompare(b.movie?.title || ''));
  }, [profile?.taste.rated, engineCatalog]);
  const filteredRatings = ratedList.filter(({ rating }) => ratingFilter === 'all' ? true : ratingFilter === 'loved' ? rating >= 4 : ratingFilter === 'ok' ? rating >= 3 && rating < 4 : rating < 3);

  const avgRating = ratedList.length ? ratedList.reduce((sum, r) => sum + r.rating, 0) / ratedList.length : null;
  const finishedNights = sessions.filter((s) => ['revealed', 'confirmed', 'needs_choice'].includes(s.status)).length;

  const stats = [
    { label: couple ? 'Watched together' : 'Titles watched', value: String(couple ? joint.length : personalWatched.length), icon: Eye },
    { label: 'Nights', value: String(finishedNights), icon: CalendarDays },
    { label: 'Your average rating', value: avgRating !== null ? `${avgRating.toFixed(1)} ★` : '—', icon: Star },
    { label: couple ? 'Both loved' : 'Favorites', value: String(couple ? couple.successful.length : profile?.taste.favoriteMovies.length || 0), icon: ThumbsUp },
  ];

  async function handleRate(movieId: string, value: number, key: string) {
    if (!value || busyKey) return;
    setBusyKey(key);
    setError('');
    try {
      await rateMovie(movieId, value);
      notify(partner && jointIds.includes(movieId) ? 'Feedback saved. Both profiles and shared history are updated.' : 'Rating saved. Future picks will use it.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your rating.');
    } finally {
      setBusyKey(null);
    }
  }

  const loadingAll = resolving && allIds.length > 0 && !joint.length && !ratedList.length && !pastSessions.length && !personalWatched.length;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'watched', label: couple ? 'Watched together' : 'Watched', count: couple ? joint.length : personalWatched.length },
    { id: 'sessions', label: 'Nights', count: pastSessions.length },
    { id: 'ratings', label: 'Ratings', count: ratedIds.length },
  ];

  return (
    <div className="page-wrap pb-10 pt-6 md:pt-10">
      <div className="max-w-[680px]">
        <p className="eyebrow mb-2">History</p>
        <h1 className="font-display text-balance text-[2.3rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[3rem]">Every movie and show you have shared.</h1>
        <p className="mt-2.5 text-[0.93rem] leading-relaxed text-muted">A record of what you watched, the nights that led there, and how you felt afterward. Ratings here directly tune your next recommendations.</p>
      </div>

      {/* Stats strip */}
      <div className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.07] sm:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-[#111118] px-4 py-4">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint"><Icon size={12} className="text-brand" /> {label}</p>
            <p className="mt-1.5 font-display text-[2rem] font-medium leading-none tracking-[-0.03em] text-cream">{value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="no-scrollbar mt-7 flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`chip shrink-0 ${tab === t.id ? 'chip-active' : ''}`} aria-pressed={tab === t.id}>
            {t.label} {t.count !== undefined && <span className="ml-0.5">{t.count}</span>}
          </button>
        ))}
      </div>

      {error && <div className="mt-5"><ErrorBanner message={error} /></div>}
      {failed.length > 0 && <div className="mt-5"><ErrorBanner message={`${failed.length} film${failed.length === 1 ? '' : 's'} could not be loaded from the movie service.`} onRetry={retry} /></div>}
      {resolving && !loadingAll && <p className="mt-4 flex items-center gap-2 text-[12px] text-faint"><Spinner className="h-3.5 w-3.5 text-brand" /> Refreshing saved film details…</p>}

      <div className="mt-6">
        {loadingAll ? <PageSkeleton cards={4} /> : tab === 'watched' ? (
          <div className="space-y-9">
            {/* Joint watched */}
            {couple && joint.length > 0 && (
              <section>
                <h2 className="sr-only">Watched together</h2>
                <div className="space-y-3">
                  {joint.map((entry) => {
                    const movie = engineCatalog[entry.movieId];
                    const mine = myRatingOf(entry);
                    const theirs = partnerRatingOf(entry);
                    const myReview = profile?.taste.reviews?.[entry.movieId];
                    const key = `joint-${entry.movieId}`;
                    return (
                      <article key={`${entry.movieId}-${entry.watchedAt}`} className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-5">
                        {movie ? (
                          <Link to={`/movie/${movie.id}`} className="group flex min-w-0 flex-1 items-center gap-4">
                            <div className="w-[58px] shrink-0 overflow-hidden rounded-xl border border-white/10 shadow-lg transition-transform group-hover:scale-[1.03]"><MoviePoster movie={movie} size="w342" /></div>
                            <div className="min-w-0">
                              <h3 className="font-display line-clamp-1 text-[1.25rem] font-medium leading-tight tracking-[-0.015em] text-cream group-hover:text-brand-soft">{movie.title}</h3>
                              <p className="mt-1 text-[11.5px] font-semibold text-faint">{movie.year} · {formatRuntime(movie.runtime) || 'Feature'} · {movie.genres.slice(0, 2).join(' / ')}</p>
                              <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-muted"><CalendarDays size={11} className="text-brand" /> Watched {formatShortDate(entry.watchedAt)}{entry.sessionId ? ' · movie night pick' : ''}</p>
                              {myReview && <p className="mt-2 line-clamp-2 border-l-2 border-brand/40 pl-2.5 text-[11.5px] italic leading-relaxed text-cream/75">{myReview.text}</p>}
                            </div>
                          </Link>
                        ) : (
                          <div className="flex min-w-0 flex-1 items-center gap-4">
                            <div className="skeleton h-[87px] w-[58px] shrink-0 !rounded-xl" />
                            <div className="flex-1"><div className="skeleton h-5 w-2/3" /><div className="skeleton mt-2 h-3 w-1/2" /></div>
                          </div>
                        )}
                        <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 sm:justify-end">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">You</p>
                            <div className="mt-1 flex items-center gap-1.5">
                              <RatingStars value={mine} onChange={(v) => void handleRate(entry.movieId, v, key)} size={19} />
                              {busyKey === key && <Spinner className="h-3.5 w-3.5 text-brand" />}
                            </div>
                            {!mine && <p className="mt-0.5 text-[10.5px] text-brand-soft/80">Tap to rate</p>}
                          </div>
                          {partner && (
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">{partner.displayName.split(' ')[0]}</p>
                              {theirs ? <div className="mt-1.5"><RatingStars value={theirs} size={15} readOnly /></div> : <p className="mt-1.5 text-[11px] text-faint">Not yet</p>}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {couple && joint.length === 0 && (
              <div className="panel py-2">
                <EmptyState
                  icon={Users}
                  title="No shared watch history yet"
                  text="Confirm a pick at the end of a night and mark it watched. It will land here for both of you to rate afterward."
                  action={<Link to="/night/new" className="btn btn-primary">Start a night</Link>}
                />
              </div>
            )}
            {!couple && personalWatched.length === 0 && (
              <div className="panel py-2">
                <EmptyState
                  icon={Eye}
                  title="Nothing watched yet"
                  text="Mark movies and shows as watched from any title page or during a night. Connect a partner to build a shared history together."
                  action={<div className="flex flex-wrap justify-center gap-2.5"><Link to="/discover" className="btn btn-primary">Find something to watch</Link><Link to="/night/new" className="btn btn-secondary">Start a solo night</Link></div>}
                />
              </div>
            )}

            {/* Personal watched not in joint */}
            {ownOnlyWatched.length > 0 && (
              <section>
                <div className="mb-4">
                  <p className="eyebrow mb-1.5">{couple ? 'Watched on your own' : 'Your watched titles'}</p>
                  <h2 className="font-display text-[1.55rem] font-medium leading-tight tracking-[-0.02em] text-cream">{couple ? 'Titles you have seen separately' : 'Titles you have seen'}</h2>
                  <p className="mt-1 text-[0.84rem] text-muted">These count as seen for you. Use rewatch settings in Night Setup if you want them in couple picks.</p>
                </div>
                <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-6">
                  {ownOnlyWatched.slice(0, 30).map((id) => {
                    const movie = engineCatalog[id];
                    if (!movie) return failed.includes(id) ? null : <div key={id}><div className="skeleton aspect-[2/3] !rounded-2xl" /></div>;
                    const r = profile?.taste.rated[id];
                    return <MovieCard key={id} movie={movie} badge={r && r >= 4 ? <span className="badge badge-brand !px-2 !py-1 !text-[10px]">★ {r}</span> : undefined} />;
                  })}
                </div>
              </section>
            )}
          </div>
        ) : tab === 'sessions' ? (
          pastSessions.length === 0 ? (
            <div className="panel py-2">
              <EmptyState
                icon={HistoryIcon}
                title="No nights yet"
                text="Every session you start, pause or finish is saved here. Completed nights show the pick you agreed on and the signal behind it."
                action={<Link to="/night/new" className="btn btn-primary">Set up a night</Link>}
              />
            </div>
          ) : (
            <div className="space-y-3">
              <h2 className="sr-only">Nights</h2>
              {pastSessions.map((session) => {
                const picked = session.selectedMovieId || session.result?.movieId;
                const movie = picked ? engineCatalog[picked] : null;
                const isActive = session.status === 'swiping' || session.status === 'ready' || session.status === 'lobby';
                const closedByPriority = Boolean(session.result?.closedByPriority);
                const statusLabel = closedByPriority ? 'Closed by priority pick' : STATUS_LABELS[session.status];
                const href = session.status === 'swiping' ? `/night/${session.id}/swipe` : session.status === 'ready' ? `/night/${session.id}/lobby` : `/night/${session.id}/reveal`;
                const badgeTone = closedByPriority ? 'badge-amber' : session.status === 'confirmed' ? 'badge-mint' : session.status === 'revealed' ? 'badge-brand' : session.status === 'needs_choice' ? 'badge-amber' : '';
                return (
                  <article key={session.id} className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-5">
                    {picked ? (
                      movie ? (
                        <Link to={`/movie/${movie.id}`} className="group flex min-w-0 flex-1 items-center gap-4">
                          <div className="w-[58px] shrink-0 overflow-hidden rounded-xl border border-white/10 shadow-lg transition-transform group-hover:scale-[1.03]"><MoviePoster movie={movie} size="w342" /></div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`badge ${badgeTone} !px-2.5 !py-1 !text-[10px]`}>{statusLabel}</span>
                              {session.result?.confidence && <span className="badge !bg-white/[0.06] !px-2.5 !py-1 !text-[10px] text-muted">Signal {percentage(session.result.confidence.overall)}</span>}
                            </div>
                            <h3 className="font-display mt-2 line-clamp-1 text-[1.25rem] font-medium leading-tight tracking-[-0.015em] text-cream group-hover:text-brand-soft">{movie.title}</h3>
                            <p className="mt-1 text-[11.5px] font-semibold text-faint">{MODE_LABELS[session.mode]} · {formatShortDate(session.updatedAt)} · {session.swipes.length} swipes</p>
                          </div>
                        </Link>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-4">
                          <div className="skeleton h-[87px] w-[58px] shrink-0 !rounded-xl" />
                          <div className="min-w-0 flex-1">
                            <span className={`badge ${badgeTone} !px-2.5 !py-1 !text-[10px]`}>{statusLabel}</span>
                            <div className="skeleton mt-2.5 h-5 w-1/2" />
                            <p className="mt-1.5 text-[11.5px] text-faint">{MODE_LABELS[session.mode]} · {formatShortDate(session.updatedAt)}</p>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <span className="flex h-[80px] w-[58px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.035] text-brand">{session.status === 'swiping' ? <Clock size={20} /> : <MapPin size={20} />}</span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`badge ${badgeTone} !px-2.5 !py-1 !text-[10px]`}>{statusLabel}</span>
                            {session.result?.confidence && <span className="badge !bg-white/[0.06] !px-2.5 !py-1 !text-[10px] text-muted">Signal {percentage(session.result.confidence.overall)}</span>}
                          </div>
                          <h3 className="font-display mt-2 line-clamp-1 text-[1.2rem] font-medium leading-tight tracking-[-0.015em] text-cream">{isActive ? 'Night still in progress' : 'No title chosen'}</h3>
                          <p className="mt-1 text-[11.5px] font-semibold text-faint">{MODE_LABELS[session.mode]} · {formatShortDate(session.updatedAt)} · {session.swipes.length} swipes</p>
                        </div>
                      </div>
                    )}
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {session.status === 'swiping' && session.hostId === user?.id && (
                        <span className="text-[11px] font-semibold text-faint">Code {session.code}</span>
                      )}
                      {canDeleteSession(session, user?.id) && (
                        <button type="button" onClick={() => setDeleteTarget(session)} className="btn btn-danger btn-sm" aria-label={`Delete room ${session.code}`}>
                          <Trash2 size={14} /> Delete
                        </button>
                      )}
                      <Link to={href} className="btn btn-secondary btn-sm">
                        {session.status === 'swiping' ? 'Resume swiping' : session.status === 'ready' ? 'Open lobby' : session.status === 'confirmed' ? (closedByPriority ? 'View priority' : 'View pick') : session.status === 'revealed' ? 'View reveal' : isActive ? 'Open room' : 'See shortlist'}
                        {isActive ? <ChevronRight size={14} /> : <ArrowUpRight size={14} />}
                      </Link>
                    </div>
                  </article>
                );
              })}
              <p className="pt-1 text-[11px] leading-relaxed text-faint">Unfinished rooms expire after 7 days without activity. The host can delete a room earlier. Completed nights stay in your history. Signal is the engine’s computed confidence from profile depth, swipes, mutual fit, fairness and candidate margin — not a random percentage. It is not shown during swiping so it cannot sway decisions.</p>
            </div>
          )
        ) : (
          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {([['all', 'All ratings'], ['loved', 'Loved · 4–5'], ['ok', 'Okay · 3–3.5'], ['meh', 'Not for me · 0.5–2.5']] as const).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setRatingFilter(id)} className={`chip chip-sm ${ratingFilter === id ? 'chip-active' : ''}`} aria-pressed={ratingFilter === id}>{label}</button>
                ))}
              </div>
              <Link to="/discover" className="btn btn-secondary btn-sm">Rate more titles <ArrowUpRight size={13} /></Link>
            </div>
            {filteredRatings.length === 0 ? (
              <div className="panel py-2">
                <EmptyState
                  icon={Star}
                  title={ratedIds.length === 0 ? 'No ratings yet' : 'No ratings in this range'}
                  text={ratedIds.length === 0 ? 'Rate movies and shows from their detail pages, during onboarding, or after a night. Ratings teach the engine faster than anything else.' : 'Try a different filter, or rate more titles to fill this range.'}
                  action={ratedIds.length === 0 ? <Link to="/discover" className="btn btn-primary">Find titles to rate</Link> : <button type="button" onClick={() => setRatingFilter('all')} className="btn btn-secondary btn-sm">Show all ratings</button>}
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRatings.map(({ movieId, rating, movie }) => {
                  const partnerRating = partner?.taste.rated[movieId];
                  const myReview = profile?.taste.reviews?.[movieId];
                  const key = `rate-${movieId}`;
                  if (!movie) {
                    return failed.includes(movieId) ? (
                      <div key={movieId} className="panel flex items-center justify-between p-4"><span className="text-[12px] text-muted">Title details unavailable offline</span><span className="text-[12px] font-bold text-amber">{rating} ★</span></div>
                    ) : (
                      <div key={movieId} className="panel flex items-center gap-4 p-4"><div className="skeleton h-[74px] w-[50px] shrink-0 !rounded-lg" /><div className="flex-1"><div className="skeleton h-4 w-1/2" /><div className="skeleton mt-2 h-3 w-1/3" /></div></div>
                    );
                  }
                  return (
                    <article key={movieId} className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-5">
                      <Link to={`/movie/${movie.id}`} className="group flex min-w-0 flex-1 items-center gap-4">
                        <div className="w-[50px] shrink-0 overflow-hidden rounded-lg border border-white/10 shadow-lg transition-transform group-hover:scale-[1.03]"><MoviePoster movie={movie} size="w342" /></div>
                        <div className="min-w-0">
                          <h3 className="font-display line-clamp-1 text-[1.15rem] font-medium leading-tight tracking-[-0.015em] text-cream group-hover:text-brand-soft">{movie.title}</h3>
                          <p className="mt-1 text-[11.5px] font-semibold text-faint">{movie.year} · {movie.genres.slice(0, 2).join(' / ')}{rating <= 2 && profile?.taste.dislikedMovies.includes(movieId) ? ' · excluded from picks' : ''}{rating >= 4 && profile?.taste.favoriteMovies.includes(movieId) ? ' · favorite' : ''}</p>
                          {myReview && <p className="mt-2 line-clamp-2 border-l-2 border-brand/40 pl-2.5 text-[11.5px] italic leading-relaxed text-cream/75">{myReview.text}</p>}
                        </div>
                      </Link>
                      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">You</p>
                          <div className="mt-1 flex items-center gap-1.5">
                            <RatingStars value={rating} onChange={(v) => void handleRate(movieId, v, key)} size={19} />
                            {busyKey === key && <Spinner className="h-3.5 w-3.5 text-brand" />}
                          </div>
                        </div>
                        {partner && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-faint">{partner.displayName.split(' ')[0]}</p>
                            {partnerRating ? <div className="mt-1.5"><RatingStars value={partnerRating} size={15} readOnly /></div> : <p className="mt-1.5 text-[11px] text-faint">Not rated</p>}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <p className="mt-5 flex items-start gap-1.5 text-[11px] leading-relaxed text-faint"><CheckCircle2 size={13} className="mt-0.5 shrink-0 text-mint" /> Ratings of 4–5 add a title to favorites and train positive taste. Ratings of 1–2 add it to disliked titles and teach the engine what to avoid. Changing a rating updates both.</p>
          </div>
        )}
      </div>
      <DeleteRoomDialog
        session={deleteTarget}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
