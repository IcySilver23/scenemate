import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, Bookmark, CalendarDays, ChevronRight, Clock, HeartHandshake, Play, Radio, Sparkles, Star, UserPlus, Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MovieCard, MovieRow, RowItem } from '../components/MovieCard';
import { MoviePoster, Backdrop } from '../components/MoviePoster';
import { Avatar, EmptyState, SectionHeader } from '../components/Ui';
import { defaultFilters, featureLabel } from '../lib/constants';
import { rankMovies } from '../lib/recommendation';
import { formatRuntime, joinWithAnd, timeAgo } from '../lib/format';
import { formatScheduledDate, nextScheduledSession, resolveTimeZone } from '../lib/schedule';
import { priorityFirst } from '../lib/watchlist';
import { reportError } from '../lib/errorReporting';
import type { MovieSession } from '../types';

const ACTIVE_STATUSES: MovieSession['status'][] = ['lobby', 'swiping', 'ready', 'revealed', 'needs_choice'];

function sessionPath(s: MovieSession): string {
  if (s.status === 'lobby') return `/night/${s.id}/lobby`;
  if (s.status === 'swiping') return `/night/${s.id}/swipe`;
  return `/night/${s.id}/reveal`;
}

function sessionStatusLabel(s: MovieSession): string {
  if (s.status === 'lobby') return 'Waiting in the lobby';
  if (s.status === 'swiping') return 'Swiping in progress';
  if (s.status === 'ready') return 'Your pick is ready';
  if (s.status === 'needs_choice') return 'Shortlist ready';
  if (s.status === 'revealed') return 'Waiting for both to confirm';
  return s.result?.closedByPriority ? 'Closed by priority pick' : 'Confirmed';
}

function sessionModeLabel(s: MovieSession): string {
  if (s.mode === 'solo') return 'Solo night';
  if (s.mode === 'same_device') return 'Same device';
  return 'Two devices';
}

export function HomePage() {
  const { profile, partner, couple, user, engineCatalog, sessions, movieSource } = useApp();

  const recommendations = useMemo(() => {
    if (!profile || !user) return [];
    const partnerProfile = partner || profile;
    const memberIds = partner ? [user.id, partner.id] : [user.id];
    const virtual: MovieSession = {
      id: `home-${profile.id}`, code: 'HOME', hostId: user.id, memberIds,
      coupleId: partner ? couple?.id || null : null,
      mode: partner ? 'couple' : 'solo', status: 'swiping',
      filters: { ...defaultFilters(), allowRewatches: false, exploration: 0.2 },
      participants: {}, swipes: [], confirmations: [],
      createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
    };
    const movies = Object.values(engineCatalog).filter((m) => m.posterPath && m.backdropPath && m.runtime > 0 && m.genres.length > 0 && m.overview);
    try {
      return rankMovies({ movies, session: virtual, profileA: profile, profileB: partnerProfile, couple, catalog: engineCatalog }).ranked.slice(0, 14);
    } catch (error) {
      console.error('Home ranking failed', error);
      reportError(error, { source: 'ranking' });
      return [];
    }
  }, [profile, partner, couple, user, engineCatalog]);

  const activeSessions = useMemo(
    () => sessions.filter((s) => ACTIVE_STATUSES.includes(s.status)).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 3),
    [sessions],
  );

  const nextScheduled = useMemo(() => nextScheduledSession(sessions), [sessions]);
  const scheduledPartnerId = nextScheduled && user ? nextScheduled.memberIds.find((id) => id !== user.id) : undefined;
  const scheduledMyZone = nextScheduled && user && nextScheduled.scheduledFor
    ? resolveTimeZone(nextScheduled.scheduledTimeZones?.[user.id], profile?.timezone)
    : '';
  const scheduledPartnerZone = nextScheduled && nextScheduled.scheduledFor
    ? resolveTimeZone(nextScheduled.scheduledTimeZones?.[scheduledPartnerId || ''], partner?.timezone, scheduledMyZone)
    : '';
  const scheduledPartnerLabel = partner ? `${partner.displayName.split(' ')[0]}'s time` : 'Partner time';

  const top = recommendations[0];
  const topMovie = top ? engineCatalog[top.movieId] : null;
  const more = recommendations.slice(1, 9).map((c) => ({ score: c, movie: engineCatalog[c.movieId] })).filter((x) => x.movie);
  const prioritySet = new Set(couple?.priorityWatchlist ?? []);
  const sharedMovies = priorityFirst(couple?.sharedWatchlist || [], couple?.priorityWatchlist).map((id) => engineCatalog[id]).filter(Boolean).slice(0, 10);
  const partnerReady = Boolean(partner?.onboardingComplete);
  const myReady = Boolean(profile?.onboardingComplete);
  const heroReason = top && topMovie
    ? top.topSharedFeatures.length
      ? partner
        ? `Because you both respond to ${joinWithAnd(top.topSharedFeatures.slice(0, 2))}.`
        : `Because you respond to ${joinWithAnd(top.topSharedFeatures.slice(0, 2))}.`
      : topMovie.voteAverage >= 7.3
        ? `A highly rated ${topMovie.genres[0]?.toLowerCase() || 'title'} pick that fits tonight.`
        : 'A strong fit from the titles available to you.'
    : '';

  return (
    <div className="page-wrap pb-8 pt-5 md:pt-8">
      {(!myReady || (partner && !partnerReady)) && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-brand/25 bg-brand/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/20 text-brand"><Sparkles size={16} /></span>
            <div>
              <p className="text-sm font-bold text-cream">
                {!myReady ? `Finish your taste profile, ${profile?.displayName?.split(' ')[0] || 'you'}` : `${partner?.displayName} has not finished their taste profile yet`}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                {!myReady ? 'Rate a few movies and shows so the engine can make picks that truly feel like you.' : 'Your picks will get sharper as soon as your partner rates a few favorites.'}
              </p>
            </div>
          </div>
          {!myReady && <Link to="/onboarding" className="btn btn-primary btn-sm shrink-0">Build my taste profile <ArrowRight size={14} /></Link>}
        </div>
      )}

      {nextScheduled && nextScheduled.scheduledFor && (
        <section className="mb-6 rounded-[1.5rem] border border-brand/25 bg-brand/[0.07] p-5 sm:p-6" aria-label="Next scheduled night">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/20 text-brand"><CalendarDays size={19} /></span>
              <div className="min-w-0">
                <p className="eyebrow mb-1 text-brand-soft">Next night</p>
                <h2 className="font-display text-[1.55rem] font-medium leading-tight tracking-[-0.02em] text-cream">{formatScheduledDate(nextScheduled.scheduledFor, scheduledMyZone)}</h2>
                <p className="mt-1 text-[12px] text-muted">Your time · {scheduledMyZone}</p>
                {scheduledPartnerId && (
                  <p className="mt-0.5 text-[12px] text-muted"><span className="font-semibold text-cream/85">{scheduledPartnerLabel}:</span> {formatScheduledDate(nextScheduled.scheduledFor, scheduledPartnerZone)} · {scheduledPartnerZone}</p>
                )}
                <p className="mt-1 text-[11px] text-faint">Room {nextScheduled.code}</p>
              </div>
            </div>
            <Link to={sessionPath(nextScheduled)} className="btn btn-primary btn-sm shrink-0">Open room <ArrowRight size={14} /></Link>
          </div>
        </section>
      )}

      {activeSessions.length > 0 && (
        <section className="mb-6">
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {activeSessions.map((s) => (
              <Link
                key={s.id}
                to={sessionPath(s)}
                className="group flex min-w-[280px] max-w-[420px] flex-1 items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3.5 transition-colors hover:border-brand/40 hover:bg-brand/[0.06]"
              >
                <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand">
                  {s.status === 'lobby' ? <Radio size={19} /> : s.status === 'swiping' ? <Play size={19} /> : <Sparkles size={19} />}
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#121218] bg-mint" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-bold text-cream">{sessionStatusLabel(s)}</span>
                    <span className="badge !bg-white/[0.07] !text-[10px] text-muted">{sessionModeLabel(s)}</span>
                  </span>
                  <span className="mt-1 flex items-center gap-2 text-[11px] text-faint">
                    <span>Room {s.code}</span><span>·</span><span>{s.swipes.length} swipe{s.swipes.length === 1 ? '' : 's'}</span><span>·</span><span>{timeAgo(s.updatedAt)}</span>
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {topMovie && top ? (
        <section className="relative mb-10 overflow-hidden rounded-[1.75rem] border border-white/[0.08] bg-surface shadow-card">
          <div className="relative min-h-[500px] sm:min-h-[460px]">
            <Backdrop movie={topMovie} className="absolute inset-0 h-full w-full object-cover animate-slow-zoom" size="w1280" eager />
            <div className="absolute inset-0 hidden md:block" style={{ background: 'linear-gradient(90deg, rgba(7,7,10,.97) 0%, rgba(7,7,10,.86) 32%, rgba(7,7,10,.32) 68%, rgba(7,7,10,.18) 100%)' }} />
            <div className="absolute inset-0 md:hidden" style={{ background: 'linear-gradient(180deg, rgba(7,7,10,.2) 0%, rgba(7,7,10,.55) 38%, rgba(7,7,10,.97) 78%)' }} />

            <div className="relative z-10 flex h-full flex-col justify-end px-5 pb-6 pt-8 sm:px-8 md:min-h-[460px] md:justify-center md:px-10 md:py-10 lg:px-12">
              <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }} className="max-w-[560px]">
                <p className="eyebrow mb-3 flex items-center gap-2">
                  <Sparkles size={13} /> {partner ? `A pick for ${[profile?.displayName, partner.displayName].filter(Boolean).map((n) => n!.split(' ')[0]).join(' & ')}` : 'Your next watch'}
                </p>
                <div className="flex items-end gap-4 sm:gap-5">
                  <div className="hidden w-[124px] shrink-0 overflow-hidden rounded-2xl border border-white/15 shadow-2xl sm:block md:w-[148px]">
                    <MoviePoster movie={topMovie} eager sizes="(min-width: 768px) 148px, 124px" className="!rounded-2xl" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-balance text-[2.35rem] font-medium leading-[0.98] tracking-[-0.035em] text-cream sm:text-[3.1rem] lg:text-[3.5rem]">{topMovie.title}</h1>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] font-semibold text-cream/75">
                      <span>{topMovie.year}</span>
                      <span className="inline-flex items-center gap-1"><Clock size={13} className="text-cream/70" /> {formatRuntime(topMovie.runtime)}</span>
                      <span className="inline-flex items-center gap-1"><Star size={13} className="text-amber" fill="currentColor" /> {topMovie.voteAverage.toFixed(1)}</span>
                      <span className="text-cream/60" aria-hidden="true">·</span>
                      <span>{topMovie.genres.slice(0, 3).join(' / ')}</span>
                    </div>
                    <p className="mt-3 line-clamp-2 max-w-[480px] text-[13.5px] leading-relaxed text-cream/70">{topMovie.overview}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="badge badge-brand"><HeartHandshake size={11} /> {heroReason}</span>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center gap-2.5">
                      <Link to="/night/new" className="btn btn-primary btn-lg"><Sparkles size={17} /> Start a night</Link>
                      <Link to={`/movie/${topMovie.id}`} className="btn btn-secondary btn-lg">View details</Link>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>
      ) : (
        <section className="mb-10">
          <EmptyState
            icon={Sparkles}
            title="Your next great watch starts here"
            text="Finish your taste profile and SceneMate will find movies and shows that fit you and your partner."
            action={<Link to="/onboarding" className="btn btn-primary">Build my taste profile</Link>}
          />
        </section>
      )}

      <div className="mb-10 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <section className="panel flex flex-col justify-between gap-4 p-5 sm:p-6">
          {partner ? (
            <>
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex shrink-0 -space-x-3">
                  <Avatar name={profile?.displayName || 'You'} size="lg" className="ring-2 ring-[#121218]" />
                  <Avatar name={partner.displayName} size="lg" className="ring-2 ring-[#121218]" />
                </div>
                <div className="min-w-0">
                  <p className="eyebrow mb-1">Partner status</p>
                  <h2 className="font-display text-balance text-[1.55rem] font-medium leading-tight tracking-[-0.02em] text-cream">{profile?.displayName} &amp; {partner.displayName}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
                    <span className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${partnerReady ? 'bg-mint' : 'bg-amber'}`} /> {partnerReady ? 'Taste profile ready' : 'Taste profile in progress'}</span>
                    <span className="text-faint">·</span>
                    <span>{couple?.jointWatched.length || 0} titles watched together</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to="/couple" className="btn btn-secondary btn-sm"><Users size={14} /> Couple profile</Link>
                <Link to="/night/new" className="btn btn-primary btn-sm"><Play size={14} /> New night</Link>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-4">
                <div className="flex -space-x-2">
                  <Avatar name={profile?.displayName || 'You'} size="lg" className="ring-2 ring-[#121218]" />
                  <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-white/20 bg-white/[0.03] text-faint"><UserPlus size={20} /></span>
                </div>
                <div>
                  <p className="eyebrow mb-1">Partner status</p>
                  <h2 className="font-display text-[1.6rem] font-medium leading-tight tracking-[-0.02em] text-cream">Bring your other half in</h2>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">Connect accounts to share a watchlist and swipe together in real time.</p>
                </div>
              </div>
              <Link to="/couple" className="btn btn-primary btn-sm shrink-0"><HeartHandshake size={14} /> Connect partner</Link>
            </>
          )}
        </section>

        <section className="panel flex flex-col justify-between gap-3 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-plum/15 text-plum"><Bookmark size={18} /></span>
            <div>
              <p className="eyebrow !text-plum">Shared watchlist</p>
              <h2 className="font-display text-[1.5rem] font-medium leading-tight tracking-[-0.02em] text-cream">{sharedMovies.length > 0 ? `${sharedMovies.length} title${sharedMovies.length === 1 ? '' : 's'} saved for both of you` : 'A shelf for your maybes'}</h2>
            </div>
          </div>
          {sharedMovies.length > 0 ? (
            <div className="flex items-center gap-1.5">
              {sharedMovies.slice(0, 5).map((m) => (
                <div key={m.id} className="w-10 overflow-hidden rounded-lg border border-white/10"><MoviePoster movie={m} size="w342" /></div>
              ))}
              <Link to="/watchlist?tab=shared" className="ml-auto inline-flex min-h-9 items-center gap-1 px-1 text-[12px] font-bold text-brand hover:underline">Open list <ArrowRight size={13} /></Link>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] leading-relaxed text-muted">Save movies and shows both of you want to see. They shape your couple taste.</p>
              <Link to="/discover" className="btn btn-secondary btn-sm shrink-0">Discover titles</Link>
            </div>
          )}
        </section>
      </div>

      {more.length > 0 && (
        <div className="mb-11">
          <MovieRow
            title={partner ? `More ideas for ${profile?.displayName?.split(' ')[0]} & ${partner.displayName.split(' ')[0]}` : 'More ideas for you'}
            subtitle="Ranked by both taste profiles, tonight’s fit and a little discovery."
            action={<Link to="/discover" className="inline-flex min-h-9 items-center gap-1 px-1 text-[12px] font-bold text-muted transition-colors hover:text-cream">See all <ChevronRight size={15} /></Link>}
          >
            {more.map(({ movie, score }, idx) => (
              <RowItem key={movie.id}>
                <MovieCard movie={movie} badge={idx === 0 ? <span className="badge badge-brand !px-2 !py-1 !text-[10px]">Next best</span> : undefined} />
              </RowItem>
            ))}
          </MovieRow>
        </div>
      )}

      {sharedMovies.length > 0 && (
        <div className="mb-6">
          <MovieRow
            title="Saved for a future night"
            subtitle={couple ? `Your shared watchlist with ${partner?.displayName || 'your partner'}.` : 'Your shared watchlist.'}
            action={<Link to="/watchlist?tab=shared" className="inline-flex min-h-9 items-center gap-1 px-1 text-[12px] font-bold text-muted transition-colors hover:text-cream">Open watchlist <ChevronRight size={15} /></Link>}
          >
            {sharedMovies.map((movie) => (
              <RowItem key={movie.id}>
                <MovieCard
                  movie={movie}
                  priority={prioritySet.has(movie.id)}
                  badge={prioritySet.has(movie.id) ? <span className="badge !bg-amber/20 !px-2 !py-1 !text-[10px] text-amber"><Star size={10} fill="currentColor" /> Priority</span> : undefined}
                />
              </RowItem>
            ))}
          </MovieRow>
        </div>
      )}

      <footer className="mt-10 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-faint">
        {movieSource === 'live' ? 'Live movie and show data and watch providers from TMDB.' : 'Demo catalog: real movie metadata from TMDB, show data from TVMaze, and sample streaming availability.'} SceneMate is not endorsed or certified by TMDB or TVMaze.
      </footer>
    </div>
  );
}
